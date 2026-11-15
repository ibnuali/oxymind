import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { useMe, queryKeys } from "@/lib/queries";
import { queryClient } from "@/lib/queryClient";
import type { EditorStoreApi } from "../store";
import { buildAutosavePayload } from "./autosavePayload";
import { draftRepository, type LocalDraft } from "./draftRepository";
import {
  createSaveController,
  type SaveController,
  type SaveStatus,
} from "./saveController";
import {
  createRecoveryFlow,
  type DirtyDecision,
} from "../recovery/recoveryFlow";
import { registerWriter } from "./accountWriters";
export type SaveState = SaveStatus["remote"];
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
  const me = useMe();
  const [tabId] = useState(() => crypto.randomUUID());
  const [status, setStatus] = useState<SaveStatus>({
    remote: "idle",
    local: "saved",
    version: initialVersion,
    conflictVersion: null,
  });
  const [drafts, setDrafts] = useState<LocalDraft[]>([]);
  const [ready, setReady] = useState(false);
  const [recoveryError, setRecoveryError] = useState<string | null>(null);
  const controller = useRef<SaveController | null>(null);
  const flow = useRef<ReturnType<typeof createRecoveryFlow> | null>(null);
  const statusRef = useRef(status);
  const error = useRef(onError);
  error.current = onError;
  const initial = useRef({
    version: initialVersion,
    doc: store.getState().doc,
  });
  useEffect(() => {
    if (!me.data) return;
    let active = true;
    const key = { userId: me.data.id, mapId, tabId };
    const c = createSaveController({
      repository: draftRepository,
      key,
      initialVersion: initial.current.version,
      save: async (doc, version) => {
        const result = await api.maps.update(
          mapId,
          buildAutosavePayload(doc, version),
        );
        void queryClient.invalidateQueries({ queryKey: ["maps"] });
        void queryClient.invalidateQueries({ queryKey: ["versions", mapId] });
        return result;
      },
      onState: (s) => {
        statusRef.current = s;
        if (active) {
          setStatus(s);
          if (s.remote === "error")
            error.current?.(
              "Server save failed. Download JSON to preserve your changes.",
            );
        }
      },
    });
    c.pause();
    controller.current = c;
    const unregister = registerWriter(key.userId, c);
    const recovery = createRecoveryFlow({
      controller: c,
      repository: draftRepository,
      key,
      server: initial.current,
      replace: (doc) => store.getState().replaceDoc(doc),
      getVersion: () => statusRef.current.version,
      getDoc: () => store.getState().doc,
      copy: (doc) => api.maps.import({ doc }),
      restore: async (id, baseVersion) => {
        const { map } = await api.maps.restoreVersion(mapId, id, {
          baseVersion,
        });
        queryClient.setQueryData(queryKeys.map(mapId), map);
        void queryClient.invalidateQueries({ queryKey: ["maps"] });
        void queryClient.invalidateQueries({ queryKey: ["versions", mapId] });
        return map;
      },
    });
    flow.current = recovery;
    void recovery.start().then(
      (items) => {
        if (active) {
          setDrafts(items);
          setReady(true);
        }
      },
      () => {
        if (active) {
          setRecoveryError(
            "Local drafts could not be read. Storage may be blocked or unavailable. You can continue, but recovery is unavailable.",
          );
          setReady(true);
        }
      },
    );
    const unsubscribe = store.subscribe((s, p) => {
      if (s.doc !== p.doc) c.changed(s.doc);
    });
    const flush = () => {
      void c.flush();
    };
    const online = () => c.retry();
    const visibility = () => {
      if (document.visibilityState === "hidden") flush();
    };
    const channel =
      typeof BroadcastChannel === "undefined"
        ? null
        : new BroadcastChannel("oxymind-account");
    if (channel)
      channel.onmessage = (e) => {
        if (e.data?.logout === key.userId) {
          c.pause();
          void c.dispose();
          window.location.assign("/login");
        }
      };
    window.addEventListener("online", online);
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      active = false;
      unregister();
      unsubscribe();
      channel?.close();
      window.removeEventListener("online", online);
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", visibility);
      void c.dispose();
      controller.current = null;
      flow.current = null;
    };
  }, [store, mapId, me.data?.id, tabId]);
  return {
    state: status.remote,
    conflictVersion: status.conflictVersion,
    status,
    controller,
    drafts,
    ready,
    recoveryError,
    continueWithoutRecovery() {
      setRecoveryError(null);
      controller.current?.resume();
    },
    async resolveRecovery(
      action: "restore-local" | "save-copy" | "discard",
      draft: LocalDraft,
    ) {
      await flow.current?.resolveRecovery(action, draft);
      if (action === "restore-local") setDrafts([]);
      else
        setDrafts((items) => {
          const rest = items.filter((x) => x.tabId !== draft.tabId);
          if (!rest.length) controller.current?.resume();
          return rest;
        });
    },
    restoreCheckpoint: (id: string, decide: () => Promise<DirtyDecision>) =>
      flow.current!.restoreCheckpoint(id, decide),
    async reloadLatest() {
      const c = controller.current;
      if (!c) return;
      c.pause();
      await c.settle();
      try {
        const { map } = await api.maps.get(mapId);
        store.getState().replaceDoc(map.doc);
        c.resetBase(map.doc, map.version);
        await draftRepository.remove({ userId: me.data!.id, mapId, tabId });
        queryClient.setQueryData(queryKeys.map(mapId), map);
        c.resume();
      } catch (e) {
        c.resume();
        throw e;
      }
    },
    async overwrite() {
      if (status.conflictVersion !== null)
        await controller.current?.overwrite(
          store.getState().doc,
          status.conflictVersion,
        );
    },
    async retrySave() {
      await controller.current?.overwrite(
        store.getState().doc,
        statusRef.current.version,
      );
    },
    async saveCopy() {
      await api.maps.import({ doc: store.getState().doc });
      void queryClient.invalidateQueries({ queryKey: ["maps"] });
    },
    saveNow: () => controller.current?.flush(),
  };
}
