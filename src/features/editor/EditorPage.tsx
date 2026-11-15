import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { findParent } from "@shared/tree";
import { getTheme } from "@shared/themes";
import { LoadingScreen } from "@/components/LoadingScreen";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { ApiError, api, type MapDetail } from "@/lib/api";
import { useMap, useUpdateMap } from "@/lib/queries";
import { ShareDialog } from "@/features/share/ShareDialog";
import {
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
  const doc = useEditorStore((state) => state.doc);
  const activeSheetId = useEditorStore((state) => state.activeSheetId);
  const selectedIds = useEditorStore((state) => state.selectedIds);
  const sheet =
    doc.sheets.find((candidate) => candidate.id === activeSheetId) ??
    doc.sheets[0]!;
  const theme = useMemo(() => getTheme(doc.themeId), [doc.themeId]);
  const canvasRef = useRef<MindMapHandle>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [zoom, setZoom] = useState(0.75);
  const [resolveError, setResolveError] = useState<string | null>(null);
  const [panel, setPanel] = useState<EditorPanel | null>(null);
  const [imageUploading, setImageUploading] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [relationshipMode, setRelationshipMode] = useState(false);
  const [annotationTarget, setAnnotationTarget] =
    useState<AnnotationTarget | null>(null);
  const [annotationValue, setAnnotationValue] = useState("");
  const [shareOpen, setShareOpen] = useState(false);
  const didMountRef = useRef(false);

  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true;
      return;
    }

    const frame = requestAnimationFrame(() => canvasRef.current?.fit());
    return () => cancelAnimationFrame(frame);
  }, [panel]);

  const autosave = useAutosave({
    store,
    mapId: map.id,
    initialVersion: map.version,
  });
  useThumbnailSync(store, map.id, autosave.state);
  const updateMap = useUpdateMap();

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const togglePanel = (next: EditorPanel) => {
    setPanel((current) => (current === next ? null : next));
  };

  const handleFileChange = async (
    event: ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    const targetId = selectedIds[0];

    if (!file || !targetId) {
      if (!targetId) setToast("Select a topic before adding an image");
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
      setToast(
        error instanceof ApiError ? error.message : "Image upload failed",
      );
    } finally {
      setImageUploading(false);
    }
  };

  const handleReload = async () => {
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
      ? sheet.summaries.find(
          (summary) => summary.id === annotationTarget.id,
        )
      : undefined;
  const annotationBoundary =
    annotationTarget?.kind === "boundary"
      ? sheet.boundaries.find(
          (boundary) => boundary.id === annotationTarget.id,
        )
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
      setToast("Could not create that relationship");
    }
  };

  const createSummary = () => {
    if (selectedIds.length === 0) {
      setToast("Select sibling topics to summarize");
      return;
    }

    const parent = findParent(sheet.root, selectedIds[0]!);
    if (!parent) {
      setToast("Select subtopics, not the central topic");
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
      setToast("Select at least one subtopic to summarize");
    }
  };

  const createBoundary = () => {
    const topicId = selectedIds[0];
    if (!topicId) {
      setToast("Select a topic to add a boundary");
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
      setToast(
        error instanceof Error ? error.message : "Export failed",
      );
    }
  };

  return (
    <div className="relative flex h-screen flex-col overflow-hidden">
      <EditorHeader
        title={doc.title}
        starred={map.starred}
        onToggleStar={() =>
          updateMap.mutate({ id: map.id, starred: !map.starred })
        }
        saveState={autosave.state}
        onOpenPanel={togglePanel}
        activePanel={panel}
        onInsertImage={() => {
          if (selectedIds.length === 0) {
            setToast("Select a topic before adding an image");
            return;
          }
          fileInputRef.current?.click();
        }}
        imageUploading={imageUploading}
        onRelationship={() => {
          setRelationshipMode((value) => !value);
          setAnnotationTarget(null);
        }}
        relationshipMode={relationshipMode}
        onSummary={createSummary}
        onBoundary={createBoundary}
        onShare={() => setShareOpen(true)}
        onExport={(format) => void handleExport(format)}
      />

      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="hidden"
        onChange={(event) => void handleFileChange(event)}
      />

      {relationshipMode ? (
        <div className="pointer-events-none absolute top-14 left-1/2 z-30 -translate-x-1/2 rounded-full border border-chrome-border bg-white/95 px-3 py-1.5 text-[11px] text-chrome-text shadow-[0_8px_20px_rgba(16,16,20,0.12)]">
          Click the source topic, then the target · Esc to cancel
        </div>
      ) : null}

      <div className="flex min-h-0 flex-1">
        <div className="relative min-w-0 flex-1">
          <MindMapCanvas
            ref={canvasRef}
            sheet={sheet}
            theme={theme}
            onZoomChange={setZoom}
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

        {panel === "markers" ? (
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
        ) : panel === "outliner" ? (
          <OutlinerPanel
            sheet={sheet}
            selectedIds={selectedIds}
            onFocus={(id) => {
              store.getState().selectOnly(id);
              canvasRef.current?.centerOn(id);
            }}
            onToggle={(id) => toggleCollapsed(store, id)}
            onClose={() => setPanel(null)}
          />
        ) : null}
      </div>

      <BottomBar
        sheets={doc.sheets.map((item) => ({
          id: item.id,
          title: item.title,
        }))}
        activeSheetId={activeSheetId}
        zoom={zoom}
        outlinerOpen={panel === "outliner"}
        onSelectSheet={(id) => store.getState().setActiveSheet(id)}
        onAddSheet={() => {
          addSheet(store);
          setPanel(null);
        }}
        onToggleOutliner={() => togglePanel("outliner")}
        onZoomChange={(value) => canvasRef.current?.setZoom(value)}
        onFit={() => canvasRef.current?.fit()}
      />

      {toast ? (
        <div
          role="status"
          className="absolute right-4 bottom-12 z-40 rounded-lg border border-dash-border bg-dash-card px-3 py-2 text-[12px] text-dash-text shadow-[0_12px_30px_rgba(0,0,0,0.45)]"
        >
          {toast}
        </div>
      ) : null}

      <ShareDialog
        open={shareOpen}
        mapId={map.id}
        title={doc.title}
        initialToken={map.shareToken}
        onClose={() => setShareOpen(false)}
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

  return <LoadedEditor key={mapQuery.data.id} map={mapQuery.data} />;
}
