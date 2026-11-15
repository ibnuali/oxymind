import { useEffect, useRef } from "react";
import { getTheme } from "@shared/themes";
import { api } from "@/lib/api";
import { queryClient } from "@/lib/queryClient";
import { buildThumbnailPng } from "../export/exporters";
import type { SaveState } from "./autosave";
import type { EditorStoreApi } from "../store";

const THROTTLE_MS = 30_000;

export function useThumbnailSync(
  store: EditorStoreApi,
  mapId: string,
  saveState: SaveState,
): void {
  const lastUploadRef = useRef(0);
  const runningRef = useRef(false);

  useEffect(() => {
    if (saveState !== "saved" || runningRef.current) return;

    const now = Date.now();
    if (now - lastUploadRef.current < THROTTLE_MS) return;

    const state = store.getState();
    const sheet =
      state.doc.sheets.find(
        (candidate) => candidate.id === state.activeSheetId,
      ) ?? state.doc.sheets[0];
    if (!sheet) return;

    runningRef.current = true;

    void (async () => {
      try {
        const png = await buildThumbnailPng(
          state.doc,
          sheet,
          getTheme(state.doc.themeId),
        );
        await api.maps.uploadThumbnail(mapId, png);
        lastUploadRef.current = Date.now();
        void queryClient.invalidateQueries({ queryKey: ["maps"] });
      } catch (error) {
        console.error("Thumbnail upload failed", error);
      } finally {
        runningRef.current = false;
      }
    })();
  }, [mapId, saveState, store]);
}
