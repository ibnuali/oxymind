import { useRef } from "react";
import { findTopic } from "@shared/tree";
import { Button } from "@/components/ui/button";
import type { EditorStoreApi } from "../store";
import { dropTopic } from "../actions";
export function TopicMoveControls({
  store,
  sourceId,
  targetId,
  onCancel,
  onDone,
}: {
  store: EditorStoreApi;
  sourceId: string;
  targetId: string | null;
  onCancel: () => void;
  onDone: () => void;
}) {
  const done = useRef(false);
  const state = store.getState(),
    sheet = state.doc.sheets.find((s) => s.id === state.activeSheetId);
  const source = sheet && findTopic(sheet.root, sourceId);
  const valid = !!(
    sheet &&
    source &&
    targetId &&
    sourceId !== sheet.root.id &&
    targetId !== sourceId &&
    !findTopic(source, targetId) &&
    findTopic(sheet.root, targetId)
  );
  return (
    <div
      role="region"
      aria-label="Move topic"
      className="flex shrink-0 flex-wrap items-center justify-center gap-2 bg-white p-2 text-chrome-text"
    >
      <span>{targetId ? "Confirm destination" : "Tap the new parent"}</span>
      <Button
        disabled={!valid}
        onClick={() => {
          if (done.current || !targetId) return;
          if (dropTopic(store, sourceId, targetId, "inside")) {
            done.current = true;
            onDone();
          }
        }}
      >
        Move here
      </Button>
      <Button variant="outline" onClick={onCancel}>
        Cancel move
      </Button>
    </div>
  );
}
