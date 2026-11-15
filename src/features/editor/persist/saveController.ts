import type { Doc } from "@shared/doc";
import { validateDoc } from "@shared/validation";
import type { DraftKey, DraftRepository } from "./draftRepository";
export type SaveStatus = {
  remote: "idle" | "saving" | "saved" | "retrying" | "error" | "conflict";
  local: "pending" | "saved" | "error";
  version: number;
  conflictVersion: number | null;
};
export interface SaveController {
  changed(doc: Doc): void;
  flush(): Promise<void>;
  retry(): void;
  pause(): void;
  settle(): Promise<void>;
  resume(): void;
  resetBase(doc: Doc, version: number): void;
  overwrite(doc: Doc, expectedVersion: number): Promise<void>;
  dispose(): Promise<void>;
  isDirty(): boolean;
}
export function createSaveController(d: {
  repository: DraftRepository;
  key: DraftKey;
  initialVersion: number;
  save: (doc: Doc, baseVersion: number) => Promise<{ version: number }>;
  onState: (s: SaveStatus) => void;
}): SaveController {
  let status: SaveStatus = {
    remote: "idle",
    local: "saved",
    version: d.initialVersion,
    conflictVersion: null,
  };
  let retryAt: number | undefined;
  let revision = 0,
    acked = 0,
    doc: Doc | undefined,
    first: number | undefined,
    paused = false,
    disposed = false,
    blocked = false,
    attempt = 0;
  let remoteTimer: ReturnType<typeof setTimeout> | undefined,
    localTimer: ReturnType<typeof setTimeout> | undefined;
  let flight: Promise<void> | undefined,
    localQueue = Promise.resolve();
  const emit = () => {
    if (!disposed) d.onState({ ...status });
  };
  const clearRemote = () => {
    clearTimeout(remoteTimer);
    remoteTimer = undefined;
  };
  const persist = () => {
    clearTimeout(localTimer);
    if (!doc || revision === acked) return localQueue;
    const sent = revision,
      draft = {
        ...d.key,
        revision: sent,
        baseVersion: status.version,
        doc,
        updatedAt: Date.now(),
      };
    localQueue = localQueue
      .then(() => d.repository.put(draft))
      .then(
        () => {
          if (sent === revision) {
            status.local = "saved";
            emit();
          }
        },
        () => {
          status.local = "error";
          emit();
        },
      );
    return localQueue;
  };
  const schedule = () => {
    if (paused || disposed || blocked || revision === acked) return;
    first ??= Date.now();
    clearRemote();
    remoteTimer = setTimeout(
      () => void flush(),
      retryAt === undefined
        ? Math.max(0, Math.min(800, 5000 - (Date.now() - first)))
        : Math.max(0, retryAt - Date.now()),
    );
  };
  async function flush() {
    clearRemote();
    await persist();
    if (paused || disposed || blocked || !doc || revision === acked) return;
    if (flight) return flight;
    const sent = revision,
      snapshot = doc,
      base = status.version;
    first = undefined;
    retryAt = undefined;
    // Assign the flight before validation can throw and cleanup can run.
    flight = Promise.resolve().then(async () => {
      status.remote = "saving";
      emit();
      try {
        if (!validateDoc(snapshot).ok) throw { status: 400 };
        const result = await d.save(snapshot, base);
        status.version = result.version;
        acked = sent;
        attempt = 0;
        // Serialize acknowledgements behind all queued local edits, never delete a newer draft.
        await localQueue;
        try {
          await d.repository.acknowledge(d.key, sent, result.version);
        } catch {
          status.local = "error";
        }
        status.remote = revision === sent ? "saved" : "idle";
        status.conflictVersion = null;
        emit();
      } catch (error) {
        const e = error as {
          status?: number;
          version?: number;
          details?: { version?: number };
        };
        blocked = e.status !== undefined && e.status < 500;
        status.remote =
          e.status === 409 ? "conflict" : blocked ? "error" : "retrying";
        status.conflictVersion = e.version ?? e.details?.version ?? null;
        emit();
        if (!blocked && !paused && !disposed) {
          const delays = [1000, 2000, 4000, 8000, 16000, 30000];
          clearRemote();
          const delay = delays[Math.min(attempt++, 5)]!;
          retryAt = Date.now() + delay;
          remoteTimer = setTimeout(() => void flush(), delay);
        }
      } finally {
        flight = undefined;
        if (status.remote === "idle") schedule();
      }
    });
    return flight;
  }
  const c: SaveController = {
    changed(next) {
      if (disposed) return;
      doc = next;
      revision++;
      status.local = "pending";
      if (!blocked && status.remote !== "retrying")
        status.remote = flight ? "saving" : "idle";
      emit();
      clearTimeout(localTimer);
      localTimer = setTimeout(() => void persist(), 250);
      schedule();
    },
    flush,
    retry() {
      if (!blocked && !paused && !disposed) {
        clearRemote();
        retryAt = Date.now();
        remoteTimer = setTimeout(() => void flush(), 0);
      }
    },
    pause() {
      paused = true;
      clearRemote();
    },
    async settle() {
      await flight;
      await persist();
    },
    resume() {
      if (disposed) return;
      paused = false;
      schedule();
    },
    resetBase(next, version) {
      if (!paused || flight)
        throw new Error("Pause and settle before resetting the base");
      clearTimeout(localTimer);
      doc = next;
      acked = revision;
      status = {
        ...status,
        local: "saved",
        version,
        remote: "saved",
        conflictVersion: null,
      };
      blocked = false;
      retryAt = undefined;
      first = undefined;
      emit();
    },
    async overwrite(next, version) {
      c.pause();
      await c.settle();
      status.version = version;
      retryAt = undefined;
      blocked = false;
      status.conflictVersion = null;
      c.changed(next);
      paused = false;
      await flush();
    },
    async dispose() {
      c.pause();
      disposed = true;
      clearTimeout(localTimer);
      await persist();
      await flight;
    },
    isDirty: () => revision !== acked,
  };
  return c;
}
