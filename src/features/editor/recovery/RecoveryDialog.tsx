import { useState } from "react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { exportJson } from "../export/exporters";
import type { LocalDraft } from "../persist/draftRepository";
export function RecoveryDialog({
  drafts,
  resolve,
}: {
  drafts: LocalDraft[];
  resolve: (
    action: "restore-local" | "save-copy" | "discard",
    draft: LocalDraft,
  ) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const draft = drafts[0];
  async function run(action: "restore-local" | "save-copy" | "discard") {
    if (!draft || busy) return;
    setBusy(true);
    setError(null);
    try {
      await resolve(action, draft);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Could not resolve this draft.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      open={!!draft}
      title="Recover local draft"
      description="A draft from this browser differs from the server. Recovery does not overwrite a newer server version automatically."
      onClose={() => {}}
    >
      {draft && (
        <>
          <p>
            {draft.doc.title || "Untitled"} ·{" "}
            {new Date(draft.updatedAt).toLocaleString()} · base version{" "}
            {draft.baseVersion}
          </p>
          <p className="my-3 text-sm">
            {drafts.length} draft(s) available. A copy creates a new map and
            removes image references; download JSON to preserve the original
            references.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy} onClick={() => void run("restore-local")}>
              Recover in editor
            </Button>
            <Button disabled={busy} onClick={() => exportJson(draft.doc)}>
              Download JSON
            </Button>
            <Button disabled={busy} onClick={() => void run("save-copy")}>
              Save as new map
            </Button>
            <Button
              disabled={busy}
              onClick={() => {
                if (
                  window.confirm(
                    "Delete this local draft? Download JSON first if you need it.",
                  )
                )
                  void run("discard");
              }}
            >
              Discard draft
            </Button>
          </div>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </Modal>
  );
}
