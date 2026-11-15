import { validateDoc } from "@shared/validation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, api } from "@/lib/api";
import type { EditorStoreApi } from "../store";
import { buildAutosavePayload } from "./autosavePayload";

export type SaveState = "idle" | "saving" | "saved" | "error" | "conflict";

const DEBOUNCE_MS = 800;
const MAX_WAIT_MS = 5000;

export function useAutosave({
  store,
  mapId,
  initialVersion,
  onError,
}: {
  store: EditorStoreApi;
  mapId: string;
  initialVersion: number;
  onError?: (message: string) => void;
}) {
  const [state, setState] = useState<SaveState>("idle");
  const [conflictVersion, setConflictVersion] = useState<number | null>(null);
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  const versionRef = useRef(initialVersion);
  const dirtyRef = useRef(false);
  const savingRef = useRef(false);
  const blockedRef = useRef(false);
  const conflictRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const firstDirtyRef = useRef<number | null>(null);
  const mountedRef = useRef(true);
  const scheduleRef = useRef<() => void>(() => {});
  const saveRef = useRef<(init?: { keepalive?: boolean }) => Promise<void>>(
    async () => {},
  );

  const setSaveState = useCallback((next: SaveState) => {
    if (mountedRef.current) setState(next);
  }, []);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const save = useCallback(
    async (init?: { keepalive?: boolean }) => {
      clearTimer();

      if (!dirtyRef.current || savingRef.current || blockedRef.current) {
        return;
      }

      savingRef.current = true;
      dirtyRef.current = false;
      firstDirtyRef.current = null;
      setSaveState("saving");

      const doc = store.getState().doc;
      const validation = validateDoc(doc);

      if (!validation.ok) {
        savingRef.current = false;
        dirtyRef.current = true;
        setSaveState("error");
        onErrorRef.current?.(
          "This map needs repair before saving. Download JSON to preserve your work.",
        );
        return;
      }

      try {
        const result = await api.maps.update(
          mapId,
          buildAutosavePayload(doc, versionRef.current),
          init,
        );

        versionRef.current = result.version;

        if (mountedRef.current) {
          setSaveState(dirtyRef.current ? "idle" : "saved");
        }

        if (dirtyRef.current) {
          scheduleRef.current();
        }
      } catch (error) {
        dirtyRef.current = true;

        if (error instanceof ApiError && error.status === 409) {
          blockedRef.current = true;
          conflictRef.current = error.version ?? null;
          if (mountedRef.current) {
            setConflictVersion(error.version ?? null);
            setState("conflict");
          }
        } else {
          setSaveState("error");
          onErrorRef.current?.(
            error instanceof Error ? error.message : "Could not save this map.",
          );
        }
      } finally {
        savingRef.current = false;
      }
    },
    [clearTimer, mapId, setSaveState, store],
  );

  saveRef.current = save;

  const schedule = useCallback(() => {
    if (blockedRef.current) return;

    const now = Date.now();
    if (firstDirtyRef.current === null) {
      firstDirtyRef.current = now;
    }

    const elapsed = now - firstDirtyRef.current;
    const delay = Math.max(0, Math.min(DEBOUNCE_MS, MAX_WAIT_MS - elapsed));

    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }

    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      void saveRef.current();
    }, delay);
  }, []);

  useEffect(() => {
    scheduleRef.current = schedule;
  }, [schedule]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const unsubscribe = store.subscribe((current, previous) => {
      if (current.doc === previous.doc) return;

      dirtyRef.current = true;
      if (mountedRef.current) {
        setState((value) =>
          value === "saved" || value === "error" ? "idle" : value,
        );
      }
      scheduleRef.current();
    });

    return () => unsubscribe();
  }, [store]);

  useEffect(() => {
    const flush = () => {
      void saveRef.current({ keepalive: true });
    };

    const handleVisibility = () => {
      if (document.visibilityState === "hidden") flush();
    };

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("pagehide", flush);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("pagehide", flush);
      clearTimer();
      flush();
    };
  }, [clearTimer]);

  const reloadLatest = useCallback(async () => {
    const result = await api.maps.get(mapId);
    store.getState().replaceDoc(result.map.doc);

    versionRef.current = result.map.version;
    dirtyRef.current = false;
    blockedRef.current = false;
    conflictRef.current = null;
    firstDirtyRef.current = null;

    setConflictVersion(null);
    setSaveState("saved");
  }, [mapId, setSaveState, store]);

  const overwrite = useCallback(async () => {
    const version = conflictRef.current;
    if (version === null) return;

    blockedRef.current = false;
    conflictRef.current = null;
    versionRef.current = version;
    dirtyRef.current = true;

    setConflictVersion(null);
    setSaveState("idle");
    await saveRef.current();
  }, [setSaveState]);

  return {
    state,
    conflictVersion,
    reloadLatest,
    overwrite,
    saveNow: () => saveRef.current(),
  };
}
