import { useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { getTheme } from "@shared/themes";
import { LoadingScreen } from "@/components/LoadingScreen";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { ApiError, type MapDetail } from "@/lib/api";
import { useMap, useUpdateMap } from "@/lib/queries";
import { BottomBar } from "./bottom/BottomBar";
import { MindMapCanvas, type MindMapHandle } from "./canvas/MindMapCanvas";
import {
  EditorStoreProvider,
  useEditorStore,
  useEditorStoreApi,
} from "./EditorStoreProvider";
import { EditorHeader } from "./header/EditorHeader";
import { useAutosave } from "./persist/autosave";
import { createEditorStore } from "./store";

function EditorSession({ map }: { map: MapDetail }) {
  const store = useEditorStoreApi();
  const doc = useEditorStore((state) => state.doc);
  const activeSheetId = useEditorStore((state) => state.activeSheetId);
  const sheet =
    doc.sheets.find((candidate) => candidate.id === activeSheetId) ??
    doc.sheets[0]!;
  const theme = useMemo(() => getTheme(doc.themeId), [doc.themeId]);
  const canvasRef = useRef<MindMapHandle>(null);
  const [zoom, setZoom] = useState(0.75);
  const [resolveError, setResolveError] = useState<string | null>(null);

  const autosave = useAutosave({
    store,
    mapId: map.id,
    initialVersion: map.version,
  });
  const updateMap = useUpdateMap();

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
    <div className="flex h-screen flex-col overflow-hidden">
      <EditorHeader
        title={doc.title}
        starred={map.starred}
        onToggleStar={() =>
          updateMap.mutate({ id: map.id, starred: !map.starred })
        }
        saveState={autosave.state}
      />

      <div className="relative min-h-0 flex-1">
        <MindMapCanvas
          ref={canvasRef}
          sheet={sheet}
          theme={theme}
          onZoomChange={setZoom}
        />
      </div>

      <BottomBar
        sheetTitle={sheet.title}
        zoom={zoom}
        onZoomChange={(value) => canvasRef.current?.setZoom(value)}
        onFit={() => canvasRef.current?.fit()}
      />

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
      <div className="flex items-center gap-2">
        <Link
          to={notFound || unauthorized ? (unauthorized ? "/login" : "/") : "/"}
          className="inline-flex h-9 items-center justify-center rounded-lg bg-brand px-4 text-sm font-medium text-white transition-colors hover:bg-brand-strong"
        >
          {unauthorized ? "Sign in" : "Back to files"}
        </Link>
      </div>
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
