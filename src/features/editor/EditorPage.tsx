import { TopicMoveControls } from "./mobile/TopicMoveControls";
import { isModalOverlayActive } from "@/components/ui/overlay";
import { useResponsiveLayout } from "@/lib/useResponsiveLayout";
import { MobileEditorToolbar } from "./mobile/MobileEditorToolbar";
import { RecoveryDialog } from "./recovery/RecoveryDialog";
import { AiPanel } from "./panels/AiPanel";
import { HistoryPanel } from "./panels/HistoryPanel";
import { validateDoc } from "@shared/validation";
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { findParent } from "@shared/tree";
import { getTheme } from "@shared/themes";
import { LoadingScreen } from "@/components/LoadingScreen";
import { ShortcutsDialog } from "@/components/ShortcutsDialog";
import { useToast } from "@/components/ToastProvider";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { ApiError, api, type MapDetail } from "@/lib/api";
import { useMap, useUpdateMap } from "@/lib/queries";
import { ShareDialog } from "@/features/share/ShareDialog";
import {
  addChild,
  addSibling,
  deleteSelection,
  dropTopic,
  addBoundary,
  addRelationship,
  addSheet,
  addSummary,
  removeBoundary,
  removeRelationship,
  removeSummary,
  setTopicImage,
  toggleCollapsed,
  updateBoundaryLabel,
  updateRelationshipLabel,
  updateSummaryText,
} from "./actions";
import { BottomBar } from "./bottom/BottomBar";
import { MindMapCanvas, type MindMapHandle } from "./canvas/MindMapCanvas";
import {
  EditorStoreProvider,
  useEditorStore,
  useEditorStoreApi,
} from "./EditorStoreProvider";
import {
  exportJson,
  exportMarkdown,
  exportPng,
  exportSvg,
  printSheet,
  type ExportFormat,
} from "./export/exporters";
import { EditorHeader, type EditorPanel } from "./header/EditorHeader";
import { MarkerPanel } from "./panels/MarkerPanel";
import { NotePanel } from "./panels/NotePanel";
import { OutlinerPanel } from "./panels/OutlinerPanel";
import { StylePanel } from "./panels/StylePanel";
import { useAutosave } from "./persist/autosave";
import { useThumbnailSync } from "./persist/thumbnail";
import { createEditorStore } from "./store";

type AnnotationKind = "relationship" | "summary" | "boundary";

interface AnnotationTarget {
  kind: AnnotationKind;
  id: string;
}

function EditorSession({ map }: { map: MapDetail }) {
  const store = useEditorStoreApi();
  const { compact, coarsePointer } = useResponsiveLayout();
  const canUndo = useEditorStore((s) => s.past.length > 0),
    canRedo = useEditorStore((s) => s.future.length > 0);
  const editingId = useEditorStore((s) => s.editingId);
  const [topicMore, setTopicMore] = useState(false);
  const [move, setMove] = useState<{
    sourceId: string;
    targetId: string | null;
  } | null>(null);
  const [multi, setMulti] = useState<string[] | null>(null);
  const doc = useEditorStore((state) => state.doc);
  const activeSheetId = useEditorStore((state) => state.activeSheetId);
  const selectedIds = useEditorStore((state) => state.selectedIds);
  const sheet =
    doc.sheets.find((candidate) => candidate.id === activeSheetId) ??
    doc.sheets[0]!;
  useEffect(() => {
    setMove(null);
    setMulti(null);
    setRelationshipMode(false);
  }, [activeSheetId, map.id]);
  const theme = useMemo(() => getTheme(doc.themeId), [doc.themeId]);
  const canvasRef = useRef<MindMapHandle>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [zoom, setZoom] = useState(0.75);
  const [resolveError, setResolveError] = useState<string | null>(null);
  const [panel, setPanel] = useState<EditorPanel | null>(null);
  const [imageUploading, setImageUploading] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [relationshipMode, setRelationshipMode] = useState(false);
  const [annotationTarget, setAnnotationTarget] =
    useState<AnnotationTarget | null>(null);
  const [annotationValue, setAnnotationValue] = useState("");
  const [shareOpen, setShareOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [thumbnailEpoch, setThumbnailEpoch] = useState(0);
  const { show: showToast } = useToast();

  const autosave = useAutosave({
    store,
    mapId: map.id,
    initialVersion: map.version,
    onError: (message) => showToast(message, "error"),
  });
  useThumbnailSync(store, map.id, autosave.state, thumbnailEpoch);
  const updateMap = useUpdateMap();

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing || isModalOverlayActive() || event.key !== "?")
        return;

      const target = event.target as HTMLElement | null;
      if (
        target?.closest("input, textarea, select, [contenteditable='true']")
      ) {
        return;
      }

      event.preventDefault();
      setShortcutsOpen(true);
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const togglePanel = (next: EditorPanel) => {
    setPanel((current) => (current === next ? null : next));
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    const targetId = selectedIds[0];

    if (!file || !targetId) {
      if (!targetId) showToast("Select a topic before adding an image");
      return;
    }

    setImageUploading(true);

    try {
      const result = await api.maps.uploadImage(map.id, file);
      let width = 240;
      let height = 160;

      try {
        const bitmap = await createImageBitmap(file);
        width = bitmap.width;
        height = bitmap.height;
        bitmap.close();
      } catch {
        // Fall back to a sane default when the browser cannot decode it.
      }

      setTopicImage(store, targetId, {
        key: result.image.key,
        width,
        height,
        displayWidth: Math.min(220, Math.max(120, width)),
      });
    } catch (error) {
      showToast(
        error instanceof ApiError ? error.message : "Image upload failed",
        "error",
      );
    } finally {
      setImageUploading(false);
    }
  };

  const handleReload = async () => {
    if (
      !window.confirm(
        "Load latest and discard this tab’s edits? Download JSON or save a new map first if you need them.",
      )
    )
      return;
    setResolveError(null);
    try {
      await autosave.reloadLatest();
    } catch (error) {
      setResolveError(
        error instanceof ApiError
          ? error.message
          : "Could not load the latest version.",
      );
    }
  };

  const handleOverwrite = async () => {
    setResolveError(null);
    try {
      await autosave.overwrite();
    } catch (error) {
      setResolveError(
        error instanceof ApiError
          ? error.message
          : "Could not save your version.",
      );
    }
  };

  const annotationRelationship =
    annotationTarget?.kind === "relationship"
      ? sheet.relationships.find(
          (relationship) => relationship.id === annotationTarget.id,
        )
      : undefined;
  const annotationSummary =
    annotationTarget?.kind === "summary"
      ? sheet.summaries.find((summary) => summary.id === annotationTarget.id)
      : undefined;
  const annotationBoundary =
    annotationTarget?.kind === "boundary"
      ? sheet.boundaries.find((boundary) => boundary.id === annotationTarget.id)
      : undefined;
  const annotationInitial =
    annotationRelationship?.label ??
    annotationSummary?.text ??
    annotationBoundary?.label ??
    "";

  useEffect(() => {
    if (!annotationTarget) return;
    setAnnotationValue(annotationInitial);
  }, [annotationTarget?.kind, annotationTarget?.id, annotationInitial]);

  useEffect(() => {
    if (!relationshipMode) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setRelationshipMode(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [relationshipMode]);

  const handleRelationshipPick = (fromId: string, toId: string) => {
    const id = addRelationship(store, fromId, toId);
    setRelationshipMode(false);

    if (id) {
      setAnnotationTarget({ kind: "relationship", id });
    } else {
      showToast("Could not create that relationship", "error");
    }
  };

  const createSummary = () => {
    if (selectedIds.length === 0) {
      showToast("Select sibling topics to summarize");
      return;
    }

    const parent = findParent(sheet.root, selectedIds[0]!);
    if (!parent) {
      showToast("Select subtopics, not the central topic");
      return;
    }

    const children = selectedIds.filter(
      (id) => findParent(sheet.root, id)?.id === parent.id,
    );
    const id = addSummary(store, parent.id, children, "Summary");

    if (id) {
      setAnnotationTarget({ kind: "summary", id });
      setPanel(null);
    } else {
      showToast("Select at least one subtopic to summarize");
    }
  };

  const createBoundary = () => {
    const topicId = selectedIds[0];
    if (!topicId) {
      showToast("Select a topic to add a boundary");
      return;
    }

    const id = addBoundary(store, topicId, "Boundary");
    if (id) {
      setAnnotationTarget({ kind: "boundary", id });
      setPanel(null);
    }
  };

  const saveAnnotation = () => {
    if (!annotationTarget) return;

    if (annotationTarget.kind === "relationship") {
      updateRelationshipLabel(store, annotationTarget.id, annotationValue);
    } else if (annotationTarget.kind === "summary") {
      updateSummaryText(store, annotationTarget.id, annotationValue);
    } else {
      updateBoundaryLabel(store, annotationTarget.id, annotationValue);
    }

    setAnnotationTarget(null);
  };

  const deleteAnnotation = () => {
    if (!annotationTarget) return;

    if (annotationTarget.kind === "relationship") {
      removeRelationship(store, annotationTarget.id);
    } else if (annotationTarget.kind === "summary") {
      removeSummary(store, annotationTarget.id);
    } else {
      removeBoundary(store, annotationTarget.id);
    }

    setAnnotationTarget(null);
  };

  const handleExport = async (format: ExportFormat) => {
    try {
      switch (format) {
        case "png":
          await exportPng(doc, sheet, theme);
          break;
        case "svg":
          await exportSvg(doc, sheet, theme);
          break;
        case "markdown":
          exportMarkdown(doc, sheet);
          break;
        case "json":
          exportJson(doc);
          break;
        case "print":
          await printSheet(doc, sheet, theme);
          break;
        default:
          break;
      }
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : "Export failed",
        "error",
      );
    }
  };

  return (
    <div className="relative flex h-screen flex-col overflow-hidden">
      <EditorHeader
        onUndo={() => store.getState().undo()}
        onRedo={() => store.getState().redo()}
        canUndo={canUndo}
        canRedo={canRedo}
        editing={editingId !== null}
        title={doc.title}
        onHistory={() => setHistoryOpen(true)}
        onRename={() => {
          const title = window.prompt("Map title", doc.title);
          if (title === null) return;
          if (!title.trim() || title.trim().length > 200) {
            showToast("Use a title between 1 and 200 characters.", "error");
            return;
          }
          store.getState().apply((draft) => {
            draft.title = title.trim();
            draft.sheets[0]!.title = title.trim();
          });
        }}
        starred={map.starred}
        onToggleStar={() =>
          updateMap.mutate({ id: map.id, starred: !map.starred })
        }
        saveState={autosave.state}
        onOpenPanel={togglePanel}
        activePanel={panel}
        onInsertImage={() => {
          if (selectedIds.length === 0) {
            showToast("Select a topic before adding an image");
            return;
          }
          fileInputRef.current?.click();
        }}
        imageUploading={imageUploading}
        onRelationship={() => {
          setMove(null);
          setMulti(null);
          setRelationshipMode((value) => !value);
          setAnnotationTarget(null);
        }}
        relationshipMode={relationshipMode}
        onSummary={createSummary}
        onBoundary={createBoundary}
        onShare={() => setShareOpen(true)}
        onExport={(format) => void handleExport(format)}
        onShortcuts={() => setShortcutsOpen(true)}
      />

      {!autosave.ready && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-white/95">
          Checking local drafts…
        </div>
      )}
      <RecoveryDialog
        drafts={autosave.drafts}
        resolve={autosave.resolveRecovery}
      />
      <Modal
        open={!!autosave.recoveryError}
        title="Local recovery unavailable"
        onClose={() => {}}
        footer={
          <Button onClick={autosave.continueWithoutRecovery}>
            Continue without recovery
          </Button>
        }
      >
        <p>{autosave.recoveryError}</p>
      </Modal>
      {historyOpen && (
        <HistoryPanel
          mapId={map.id}
          onClose={() => setHistoryOpen(false)}
          onRestore={async (id, decide) => {
            const restored = await autosave.restoreCheckpoint(id, decide);
            if (restored) setThumbnailEpoch((n) => n + 1);
            return restored;
          }}
        />
      )}
      <div
        role="status"
        className="flex flex-wrap items-center justify-center gap-3 bg-chrome-bg px-2 text-xs text-chrome-muted"
      >
        <span>
          {autosave.status.local === "saved"
            ? "Local: up to date"
            : autosave.status.local === "error"
              ? "Local storage failed — download JSON"
              : "Local draft pending"}
        </span>
        <span>
          Server: {autosave.state} · version {autosave.status.version}
        </span>
        {autosave.state === "error" && <Link to="/login">Sign in again</Link>}
        {autosave.status.local === "error" && (
          <button
            type="button"
            className="underline"
            onClick={() => exportJson(doc)}
          >
            Download JSON
          </button>
        )}
      </div>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="hidden"
        onChange={(event) => void handleFileChange(event)}
      />

      {autosave.state === "error" ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-center gap-3 bg-amber-100 px-3 py-2 text-sm text-amber-950"
        >
          <button
            type="button"
            className="underline"
            onClick={() => void autosave.retrySave()}
          >
            Retry save
          </button>
          <span>
            This map could not be saved. Download JSON to preserve your changes
            before repairing or retrying.
          </span>
          <button
            type="button"
            className="underline"
            onClick={() => exportJson(doc)}
          >
            Download JSON
          </button>
        </div>
      ) : null}
      {relationshipMode ? (
        <div className="absolute top-14 left-1/2 z-30 -translate-x-1/2 rounded-full border border-chrome-border bg-white/95 px-3 py-1.5 text-[11px] text-chrome-text shadow-[0_8px_20px_rgba(16,16,20,0.12)]">
          Tap source, then target{" "}
          <Button onClick={() => setRelationshipMode(false)}>
            Cancel relationship
          </Button>
        </div>
      ) : null}

      <div className="relative flex min-h-0 flex-1">
        <div className="relative min-w-0 flex-1">
          <MindMapCanvas
            ref={canvasRef}
            sheet={sheet}
            theme={theme}
            onZoomChange={setZoom}
            onTopicTap={
              move
                ? (id) => setMove({ ...move, targetId: id })
                : multi
                  ? (id) => store.getState().toggleSelected(id)
                  : undefined
            }
            relationshipMode={relationshipMode}
            onRelationshipPick={handleRelationshipPick}
            onRelationshipClick={(id) =>
              setAnnotationTarget({ kind: "relationship", id })
            }
            onSummaryClick={(id) =>
              setAnnotationTarget({ kind: "summary", id })
            }
            onBoundaryClick={(id) =>
              setAnnotationTarget({ kind: "boundary", id })
            }
          />
        </div>

        {panel ? (
          <div className="flex min-h-0">
            {panel === "ai" ? (
              <AiPanel mapId={map.id} onClose={() => setPanel(null)} />
            ) : panel === "markers" ? (
              <MarkerPanel
                sheet={sheet}
                selectedIds={selectedIds}
                onClose={() => setPanel(null)}
              />
            ) : panel === "style" ? (
              <StylePanel
                sheet={sheet}
                themeId={doc.themeId}
                selectedIds={selectedIds}
                onClose={() => setPanel(null)}
              />
            ) : panel === "note" ? (
              <NotePanel
                sheet={sheet}
                selectedIds={selectedIds}
                onClose={() => setPanel(null)}
              />
            ) : (
              <OutlinerPanel
                sheet={sheet}
                selectedIds={selectedIds}
                onFocus={(id) => {
                  store.getState().selectOnly(id);
                  canvasRef.current?.centerOn(id);
                  if (compact) setPanel(null);
                }}
                onToggle={(id) => toggleCollapsed(store, id)}
                onClose={() => setPanel(null)}
              />
            )}
          </div>
        ) : null}
      </div>

      {move && (
        <TopicMoveControls
          key={move.sourceId}
          store={store}
          sourceId={move.sourceId}
          targetId={move.targetId}
          onCancel={() => setMove(null)}
          onDone={() => setMove(null)}
        />
      )}
      {multi && (
        <div className="flex shrink-0 flex-wrap justify-center gap-2 bg-white p-2 text-chrome-text">
          <span>{selectedIds.length} selected</span>
          <Button onClick={() => setMulti(null)}>Done selecting</Button>
          <Button
            onClick={() => {
              store.getState().select(multi);
              setMulti(null);
            }}
          >
            Cancel selection
          </Button>
          <Button onClick={createSummary}>Summary</Button>
        </div>
      )}
      {(compact || coarsePointer) && !move && !multi && !editingId && (
        <MobileEditorToolbar
          selectedIds={selectedIds}
          isRoot={selectedIds[0] === sheet.root.id}
          onAddChild={() => {
            const id = selectedIds[0] && addChild(store, selectedIds[0]);
            if (id) store.getState().beginEdit(id);
          }}
          onAddSibling={() => {
            const id = selectedIds[0] && addSibling(store, selectedIds[0]);
            if (id) store.getState().beginEdit(id);
          }}
          onEdit={() => {
            if (selectedIds[0]) store.getState().beginEdit(selectedIds[0]);
          }}
          onMore={() => setTopicMore(true)}
        />
      )}
      <Modal
        open={topicMore}
        title="Topic actions"
        onClose={() => setTopicMore(false)}
      >
        <div className="grid grid-cols-2 gap-2">
          <Button
            onClick={() => {
              setRelationshipMode(false);
              setMove(null);
              setMulti([...selectedIds]);
              setTopicMore(false);
            }}
          >
            Select multiple
          </Button>
          <Button
            disabled={
              selectedIds.length !== 1 || selectedIds[0] === sheet.root.id
            }
            onClick={() => {
              setRelationshipMode(false);
              setMulti(null);
              setMove({ sourceId: selectedIds[0]!, targetId: null });
              setTopicMore(false);
            }}
          >
            Move
          </Button>
          {(["up", "down"] as const).map((direction) => {
            const id = selectedIds[0],
              parent = id ? findParent(sheet.root, id) : null,
              index = parent?.children.findIndex((t) => t.id === id) ?? -1;
            const sibling =
              parent?.children[index + (direction === "up" ? -1 : 1)];
            return (
              <Button
                key={direction}
                disabled={selectedIds.length !== 1 || !sibling}
                onClick={() => {
                  if (id && sibling)
                    dropTopic(
                      store,
                      id,
                      sibling.id,
                      direction === "up" ? "before" : "after",
                    );
                  setTopicMore(false);
                }}
              >
                Move {direction}
              </Button>
            );
          })}
          <Button
            disabled={selectedIds.includes(sheet.root.id)}
            onClick={() => {
              deleteSelection(store);
              setTopicMore(false);
            }}
          >
            Delete
          </Button>
          <Button
            onClick={() => {
              if (selectedIds[0]) toggleCollapsed(store, selectedIds[0]);
              setTopicMore(false);
            }}
          >
            Collapse / Expand
          </Button>
          {(["note", "style", "markers"] as const).map((p) => (
            <Button
              key={p}
              onClick={() => {
                setPanel(p);
                setTopicMore(false);
              }}
            >
              {p}
            </Button>
          ))}
        </div>
      </Modal>
      <BottomBar
        editing={editingId !== null}
        sheets={doc.sheets.map((item) => ({
          id: item.id,
          title: item.title,
        }))}
        activeSheetId={activeSheetId}
        zoom={zoom}
        outlinerOpen={panel === "outliner"}
        onSelectSheet={(id) => {
          if (!store.getState().editingId) store.getState().setActiveSheet(id);
        }}
        onAddSheet={() => {
          if (store.getState().editingId) return;
          addSheet(store);
          setPanel(null);
        }}
        onToggleOutliner={() => togglePanel("outliner")}
        onZoomChange={(value) => canvasRef.current?.setZoom(value)}
        onFit={() => canvasRef.current?.fit()}
      />

      <ShareDialog
        open={shareOpen}
        mapId={map.id}
        title={doc.title}
        initialToken={map.shareToken}
        onClose={() => setShareOpen(false)}
      />

      <ShortcutsDialog
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />

      <Modal
        open={annotationTarget !== null}
        title={
          annotationTarget?.kind === "relationship"
            ? "Edit relationship"
            : annotationTarget?.kind === "summary"
              ? "Edit summary"
              : "Edit boundary"
        }
        description={
          annotationTarget?.kind === "relationship"
            ? "Give this connection a short label."
            : annotationTarget?.kind === "summary"
              ? "Rename the summary pill."
              : "Label this boundary."
        }
        onClose={() => setAnnotationTarget(null)}
        footer={
          <>
            <Button
              variant="outline"
              size="sm"
              className="mr-auto text-red-300 hover:text-red-200"
              onClick={deleteAnnotation}
            >
              Delete
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setAnnotationTarget(null)}
            >
              Cancel
            </Button>
            <Button size="sm" onClick={saveAnnotation}>
              Save
            </Button>
          </>
        }
      >
        <label className="block">
          <span className="mb-1.5 block text-[12px] font-medium text-dash-muted">
            Label
          </span>
          <input
            autoFocus
            value={annotationValue}
            maxLength={120}
            placeholder={
              annotationTarget?.kind === "relationship"
                ? "Relationship"
                : annotationTarget?.kind === "summary"
                  ? "Summary"
                  : "Boundary"
            }
            onChange={(event) => setAnnotationValue(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                saveAnnotation();
              }
            }}
            className="h-10 w-full rounded-lg border border-dash-border bg-dash-bg/60 px-3 text-[13px] text-dash-text outline-none focus:border-brand/60 focus:ring-2 focus:ring-brand/20"
          />
        </label>
      </Modal>

      <Modal
        open={autosave.conflictVersion !== null}
        title="This map changed elsewhere"
        description="Another tab or device saved a newer version. Choose which version to keep."
        onClose={() => {}}
        footer={
          <>
            <Button onClick={() => exportJson(doc)}>Download JSON</Button>
            <Button
              onClick={() => {
                if (
                  window.confirm(
                    "Save as a new map? Image references will be removed.",
                  )
                )
                  void autosave.saveCopy().then(
                    () => showToast("Copy created in your workspace."),
                    (e) => setResolveError(e.message),
                  );
              }}
            >
              Save as new map
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void handleOverwrite()}
            >
              Overwrite with mine
            </Button>
            <Button size="sm" onClick={() => void handleReload()}>
              Load latest
            </Button>
          </>
        }
      >
        <p className="text-[12px] leading-relaxed text-dash-muted">
          “Load latest” replaces the canvas with the version saved elsewhere.
          “Overwrite with mine” keeps the canvas in this tab and saves it over
          the other version.
        </p>
        {resolveError ? (
          <p className="mt-3 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-[12px] text-red-300">
            {resolveError}
          </p>
        ) : null}
      </Modal>
    </div>
  );
}

function EditorError({ error }: { error: unknown }) {
  const notFound = error instanceof ApiError && error.status === 404;
  const unauthorized = error instanceof ApiError && error.status === 401;
  const destination = unauthorized ? "/login" : "/";

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-dash-bg px-6 text-center">
      <h1 className="text-lg font-semibold text-dash-text">
        {notFound
          ? "Map not found"
          : unauthorized
            ? "Your session expired"
            : "Could not open this map"}
      </h1>
      <p className="max-w-sm text-[13px] text-dash-muted">
        {notFound
          ? "This map may have been deleted or you do not have access to it."
          : unauthorized
            ? "Sign in again to continue working on your maps."
            : error instanceof Error
              ? error.message
              : "Try again in a moment."}
      </p>
      <Link
        to={destination}
        className="inline-flex h-9 items-center justify-center rounded-lg bg-brand px-4 text-sm font-medium text-white transition-colors hover:bg-brand-strong"
      >
        {unauthorized ? "Sign in" : "Back to files"}
      </Link>
    </div>
  );
}

function LoadedEditor({ map }: { map: MapDetail }) {
  const [store] = useState(() => createEditorStore(map.doc));

  return (
    <EditorStoreProvider store={store}>
      <EditorSession map={map} />
    </EditorStoreProvider>
  );
}

export default function EditorPage() {
  const { mapId } = useParams();
  const mapQuery = useMap(mapId);

  if (mapQuery.isLoading) {
    return <LoadingScreen />;
  }

  if (mapQuery.error) {
    return <EditorError error={mapQuery.error} />;
  }

  if (!mapQuery.data) {
    return <EditorError error={null} />;
  }

  const validation = validateDoc(mapQuery.data.doc);
  if (!validation.ok)
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-dash-bg p-6 text-dash-text">
        <h1 className="text-lg font-semibold">This map needs repair</h1>
        <p className="max-w-lg text-sm">
          This legacy document cannot safely open in the editor. Download the
          original JSON to preserve all content; no topics have been removed.
        </p>
        <ul className="max-h-64 overflow-auto text-sm">
          {validation.issues.map((issue, index) => (
            <li key={index}>
              {issue.path.join(".") || "document"}: {issue.message}
            </li>
          ))}
        </ul>
        <Button onClick={() => exportJson(mapQuery.data!.doc)}>
          Download JSON
        </Button>
        <Link to="/">Back to files</Link>
      </div>
    );
  return <LoadedEditor key={mapQuery.data.id} map={mapQuery.data} />;
}
