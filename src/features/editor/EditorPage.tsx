import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from "react";
import { Link, useParams } from "react-router-dom";
import { getTheme } from "@shared/themes";
import { LoadingScreen } from "@/components/LoadingScreen";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { ApiError, api, type MapDetail } from "@/lib/api";
import { useMap, useUpdateMap } from "@/lib/queries";
import { addSheet, setTopicImage, toggleCollapsed } from "./actions";
import { BottomBar } from "./bottom/BottomBar";
import { MindMapCanvas, type MindMapHandle } from "./canvas/MindMapCanvas";
import {
  EditorStoreProvider,
  useEditorStore,
  useEditorStoreApi,
} from "./EditorStoreProvider";
import { EditorHeader, type EditorPanel } from "./header/EditorHeader";
import { MarkerPanel } from "./panels/MarkerPanel";
import { NotePanel } from "./panels/NotePanel";
import { OutlinerPanel } from "./panels/OutlinerPanel";
import { StylePanel } from "./panels/StylePanel";
import { useAutosave } from "./persist/autosave";
import { createEditorStore } from "./store";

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
      />

      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="hidden"
        onChange={(event) => void handleFileChange(event)}
      />

      <div className="flex min-h-0 flex-1">
        <div className="relative min-w-0 flex-1">
          <MindMapCanvas
            ref={canvasRef}
            sheet={sheet}
            theme={theme}
            onZoomChange={setZoom}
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
