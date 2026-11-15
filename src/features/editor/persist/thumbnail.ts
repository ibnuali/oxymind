import { useEffect, useRef } from "react";
import type { Doc } from "@shared/doc";
import { getTheme } from "@shared/themes";
import { api } from "@/lib/api";
import { queryClient } from "@/lib/queryClient";
import { buildThumbnailPng } from "../export/exporters";
import type { SaveState } from "./autosave";
import type { EditorStoreApi } from "../store";
const THROTTLE_MS = 30_000;
// Serial writes ensure an upload started before restore cannot finish after its replacement.
export function createThumbnailWriter(write: (doc: Doc) => Promise<void>) {
  let pending: { doc: Doc; force: boolean } | undefined,
    flight: Promise<void> | undefined,
    timer: ReturnType<typeof setTimeout> | undefined,
    lastUpload = -Infinity,
    disposed = false;
  function run() {
    if (disposed || flight || !pending) return;
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
    const delay = THROTTLE_MS - (Date.now() - lastUpload);
    if (!pending.force && delay > 0) {
      timer = setTimeout(() => {
        timer = undefined;
        run();
      }, delay);
      return;
    }
    const next = pending;
    pending = undefined;
    flight = (async () => {
      try {
        await write(next.doc);
        lastUpload = Date.now();
      } catch (error) {
        console.error("Thumbnail upload failed", error);
      }
    })().finally(() => {
      flight = undefined;
      run();
    });
  }
  return {
    request(doc: Doc, force = false) {
      if (disposed) return;
      pending = { doc, force: force || !!pending?.force };
      run();
    },
    // Drain active/forced writes, without waiting for the trailing throttle timer.
    async settle() {
      while (flight) await flight;
    },
    dispose() {
      disposed = true;
      pending = undefined;
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
    },
  };
}
export function useThumbnailSync(
  store: EditorStoreApi,
  mapId: string,
  saveState: SaveState,
  epoch = 0,
): void {
  const writer = useRef<ReturnType<typeof createThumbnailWriter> | null>(null);
  const epochRef = useRef(epoch);
  useEffect(() => {
    const w = createThumbnailWriter(async (doc) => {
      const state = store.getState();
      const sheet =
        doc.sheets.find((s) => s.id === state.activeSheetId) ?? doc.sheets[0];
      if (!sheet) return;
      const png = await buildThumbnailPng(doc, sheet, getTheme(doc.themeId));
      await api.maps.uploadThumbnail(mapId, png);
      void queryClient.invalidateQueries({ queryKey: ["maps"] });
    });
    writer.current = w;
    return () => {
      w.dispose();
      writer.current = null;
    };
  }, [store, mapId]);
  useEffect(() => {
    const force = epochRef.current !== epoch;
    if (saveState === "saved") {
      writer.current?.request(store.getState().doc, force);
      epochRef.current = epoch;
    }
  }, [mapId, saveState, store, epoch]);
}
