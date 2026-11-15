import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { Doc, Topic } from "@shared/doc";
import { api, fileUrl, type VersionSummary } from "@/lib/api";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { exportJson } from "../export/exporters";
import type { DirtyDecision } from "../recovery/recoveryFlow";
function Outline({ topic }: { topic: Topic }) {
  return (
    <li className="ml-4 my-1">
      {topic.text}
      {topic.image && (
        <img
          className="max-h-40 max-w-full"
          src={fileUrl(topic.image.key)}
          alt="Topic attachment"
        />
      )}
      {topic.children.length > 0 && (
        <ul>
          {topic.children.map((t) => (
            <Outline key={t.id} topic={t} />
          ))}
        </ul>
      )}
    </li>
  );
}
export function HistoryPreview({ doc }: { doc: Doc }) {
  return (
    <>
      {doc.sheets.map((s) => (
        <section key={s.id} className="history-preview break-words">
          <h3>{s.title}</h3>
          <ul>
            <Outline topic={s.root} />
          </ul>
        </section>
      ))}
    </>
  );
}
export function HistoryPanel({
  mapId,
  onClose,
  onRestore,
}: {
  mapId: string;
  onClose: () => void;
  onRestore: (
    id: string,
    decide: () => Promise<DirtyDecision>,
  ) => Promise<boolean>;
}) {
  const versions = useQuery({
    queryKey: ["versions", mapId],
    queryFn: () => api.maps.versions(mapId),
    retry: false,
  });
  const [selected, setSelected] = useState<VersionSummary | null>(null);
  const [preview, setPreview] = useState<Doc | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [decision, setDecision] = useState<{
    resolve: (value: DirtyDecision) => void;
  } | null>(null);
  useEffect(() => {
    let active = true;
    setPreview(null);
    if (selected)
      void api.maps.version(mapId, selected.id).then(
        (r) => {
          if (active) setPreview(r.version.doc);
        },
        (e) => {
          if (active) setError(e.message);
        },
      );
    return () => {
      active = false;
    };
  }, [mapId, selected]);
  const decide = () =>
    new Promise<DirtyDecision>((resolve) => setDecision({ resolve }));
  const choose = (value: DirtyDecision) => {
    decision?.resolve(value);
    setDecision(null);
  };
  async function restore() {
    if (!selected || busy) return;
    setBusy(true);
    setError(null);
    try {
      if (await onRestore(selected.id, decide)) onClose();
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Restore failed. Your current document has been retained.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Modal
        open
        title="Version history"
        description="Checkpoints are sampled before changes, at most once every five minutes. Restore always checkpoints the current version. Up to 20 checkpoints are retained for 30 days."
        onClose={() => {
          if (!busy) onClose();
        }}
        className="max-w-3xl"
      >
        {versions.isPending && <p>Loading history…</p>}
        {versions.error && <p role="alert">Could not load history.</p>}
        <div className="grid max-h-[60vh] gap-4 overflow-auto sm:grid-cols-2">
          <div>
            {versions.data?.versions.length === 0 && <p>No checkpoints yet.</p>}
            {versions.data?.versions.map((v) => (
              <button
                className="block w-full rounded border p-2 text-left"
                disabled={busy}
                key={v.id}
                onClick={() => {
                  setError(null);
                  setSelected(v);
                }}
              >
                Version {v.sourceVersion} · {v.title}
                <br />
                {new Date(v.createdAt).toLocaleString()} · {v.reason}
              </button>
            ))}
          </div>
          <div>
            {preview && (
              <>
                <p>Read-only preview</p>
                <HistoryPreview doc={preview} />
                <Button disabled={busy} onClick={() => void restore()}>
                  Restore checkpoint
                </Button>
                <Button onClick={() => exportJson(preview)}>
                  Download JSON
                </Button>
              </>
            )}
          </div>
        </div>
        {error && (
          <p role="alert" className="mt-3 text-red-400">
            {error}
          </p>
        )}
      </Modal>
      <Modal
        open={!!decision}
        title="Preserve current changes"
        description="Choose what to do with unsaved edits before restoring. Saving a copy removes image references."
        onClose={() => choose("cancel")}
      >
        <div className="flex flex-wrap gap-2">
          {(["save", "keep-copy", "discard", "cancel"] as const).map(
            (value) => (
              <Button key={value} onClick={() => choose(value)}>
                {
                  {
                    save: "Save first",
                    "keep-copy": "Save as new map",
                    discard: "Discard edits",
                    cancel: "Cancel",
                  }[value]
                }
              </Button>
            ),
          )}
        </div>
      </Modal>
    </>
  );
}
