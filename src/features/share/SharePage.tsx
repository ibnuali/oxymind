import { useMemo, useState, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { getTheme } from "@shared/themes";
import { BrandMark } from "@/components/BrandMark";
import { LoadingScreen } from "@/components/LoadingScreen";
import { api, ApiError, type SharedMap } from "@/lib/api";
import { MindMapCanvas } from "../editor/canvas/MindMapCanvas";
import { EditorStoreProvider } from "../editor/EditorStoreProvider";
import { createEditorStore } from "../editor/store";
import { BottomBar } from "../editor/bottom/BottomBar";
import type { MindMapHandle } from "../editor/canvas/MindMapCanvas";

function SharedViewer({ map, token }: { map: SharedMap; token: string }) {
  const canvas = useRef<MindMapHandle>(null);
  const [zoom, setZoom] = useState(0.75);
  const [store] = useState(() => createEditorStore(map.doc));
  const [activeSheetId, setActiveSheetId] = useState(
    () => map.doc.sheets[0]?.id ?? "",
  );
  const sheet =
    map.doc.sheets.find((candidate) => candidate.id === activeSheetId) ??
    map.doc.sheets[0]!;
  const theme = useMemo(() => getTheme(map.doc.themeId), [map.doc.themeId]);

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-canvas">
      <header className="flex min-h-12 shrink-0 items-center justify-between gap-4 border-b border-chrome-border bg-white px-4 text-chrome-text">
        <div className="flex min-w-0 items-center gap-2">
          <BrandMark className="size-5 shrink-0 text-brand" />
          <span className="truncate text-[13px] font-semibold">
            {map.title}
          </span>
          <span className="shrink-0 rounded-full bg-chrome-hover px-2 py-0.5 text-[10px] text-chrome-muted">
            Read only
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <span className="hidden text-[11px] text-chrome-muted sm:block">
            Shared with Oxymind
          </span>
          <Link
            to="/"
            className="inline-flex h-8 items-center rounded-lg bg-brand px-3 text-[12px] font-medium text-white hover:bg-brand-strong"
          >
            Open workspace
          </Link>
        </div>
      </header>

      <div className="relative min-h-0 flex-1">
        <EditorStoreProvider store={store}>
          <MindMapCanvas
            ref={canvas}
            onZoomChange={setZoom}
            sheet={sheet}
            theme={theme}
            readOnly
            imageBasePath={`/api/share/${token}/files/`}
          />
        </EditorStoreProvider>
      </div>

      <BottomBar
        readOnly
        sheets={map.doc.sheets}
        activeSheetId={sheet.id}
        zoom={zoom}
        outlinerOpen={false}
        onSelectSheet={setActiveSheetId}
        onAddSheet={() => {}}
        onToggleOutliner={() => {}}
        onZoomChange={(z) => canvas.current?.setZoom(z)}
        onFit={() => canvas.current?.fit()}
      />
    </div>
  );
}

export default function SharePage() {
  const { token } = useParams();
  const query = useQuery({
    queryKey: ["share", token],
    queryFn: async () => {
      if (!token) throw new Error("Missing token");
      return (await api.share.get(token)).map;
    },
    enabled: Boolean(token),
    retry: false,
  });

  if (query.isLoading) return <LoadingScreen />;

  if (!token || query.error) {
    const unavailable =
      query.error instanceof ApiError && query.error.status === 404;

    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-dash-bg px-6 text-center">
        <span className="flex size-14 items-center justify-center rounded-2xl border border-dash-border bg-dash-card text-brand">
          <BrandMark className="size-7" />
        </span>
        <h1 className="text-lg font-semibold text-dash-text">
          {unavailable
            ? "This link is no longer available"
            : "Could not open this map"}
        </h1>
        <p className="max-w-sm text-[13px] text-dash-muted">
          {unavailable
            ? "The owner may have stopped sharing, or the map was moved to trash."
            : "Check the link and try again."}
        </p>
        <Link
          to="/"
          className="inline-flex h-9 items-center rounded-lg bg-brand px-4 text-sm font-medium text-white hover:bg-brand-strong"
        >
          Go to Oxymind
        </Link>
      </div>
    );
  }

  if (!query.data) return <LoadingScreen />;

  return <SharedViewer key={query.data.id} map={query.data} token={token} />;
}
