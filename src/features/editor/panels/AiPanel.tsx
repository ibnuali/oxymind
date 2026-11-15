import { useState } from "react";
import { topicContext, AI_LIMITS } from "@shared/ai";
import { findTopic } from "@shared/tree";
import { jsonByteLength } from "@shared/validation";
import { AiProposalForm } from "@/features/ai/AiProposalForm";
import { useEditorStore, useEditorStoreApi } from "../EditorStoreProvider";
import { applyExpansion, captureExpansionTarget } from "../ai/applyProposal";
import { PanelShell } from "./PanelShell";
export function AiPanel({
  mapId,
  onClose,
}: {
  mapId: string;
  onClose: () => void;
}) {
  const store = useEditorStoreApi();
  const doc = useEditorStore((s) => s.doc),
    sheetId = useEditorStore((s) => s.activeSheetId),
    ids = useEditorStore((s) => s.selectedIds);
  const [message, setMessage] = useState("");
  const [epoch, setEpoch] = useState(0);
  const sheet = doc.sheets.find((s) => s.id === sheetId),
    topic =
      sheet && ids.length === 1 ? findTopic(sheet.root, ids[0]!) : undefined;
  const target = topic ? captureExpansionTarget(store, mapId, topic.id) : null;
  const context = topic ? topicContext(topic) : null;
  const bytes = context ? jsonByteLength(context) : 0,
    tooLarge = bytes > AI_LIMITS.contextBytes;
  const scope = JSON.stringify([
    mapId,
    sheetId,
    target?.topicId,
    target?.fingerprint,
    epoch,
  ]);
  return (
    <PanelShell
      title="Expand with AI"
      subtitle={topic?.text || "Select one topic"}
      onClose={onClose}
    >
      <div className="space-y-3 p-3">
        {!topic ? <p>Select one topic to expand.</p> : null}
        {tooLarge ? (
          <p role="alert">
            Selected text exceeds 20,000 UTF-8 bytes. Select a smaller branch.
          </p>
        ) : null}
        {context ? (
          <details>
            <summary>Text context to send ({bytes} / 20,000 bytes)</summary>
            <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words text-xs">
              {JSON.stringify(context, null, 2)}
            </pre>
          </details>
        ) : null}
        <AiProposalForm
          key={mapId}
          scope={scope}
          input={
            target && context && !tooLarge
              ? {
                  mode: "expand",
                  mapId,
                  sheetId,
                  topicId: target.topicId,
                  context,
                }
              : null
          }
          context="Only your prompt and the selected branch's text and children are sent to Workers AI. Notes, links, images and other branches are excluded. Apply appends children and can be undone once."
          acceptLabel="Apply"
          onAccept={(p) => {
            if (!target || p.mode !== "expand") return;
            const result = applyExpansion(store, target, p);
            setMessage(
              result.ok
                ? "Suggestion applied. Undo restores the previous document."
                : result.reason === "STALE_TARGET"
                  ? "The target changed. Generate again."
                  : "This suggestion exceeds document limits. Select a smaller branch.",
            );
            if (result.ok) setEpoch((n) => n + 1);
          }}
        />
        {message ? <p role="status">{message}</p> : null}
      </div>
    </PanelShell>
  );
}
