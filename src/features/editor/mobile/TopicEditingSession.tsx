import { useState } from "react";
import type { LayoutNode } from "@shared/layout";
import type { Theme } from "@shared/themes";
import { findTopic } from "@shared/tree";
import { useResponsiveLayout } from "@/lib/useResponsiveLayout";
import type { EditorStoreApi } from "../store";
import { addChild, commitEdit } from "../actions";
import { InlineEditor } from "../canvas/InlineEditor";
import { MobileTopicEditor } from "./MobileTopicEditor";
/** Mounted once per edit target. Geometry updates never select another editing surface. */
export function TopicEditingSession({
  store,
  node,
  theme,
  sheetId,
}: {
  store: EditorStoreApi;
  node: LayoutNode;
  theme: Theme;
  sheetId: string;
}) {
  const { compact, tablet, coarsePointer } = useResponsiveLayout();
  const [session] = useState(() => ({
    mobile: compact || tablet || coarsePointer,
    mapId: store.getState().doc.id,
    sheetId,
    topicId: node.id,
    text: node.topic.text,
  }));
  const valid = () => {
    const s = store.getState(),
      sheet = s.doc.sheets.find((sheet) => sheet.id === session.sheetId);
    return (
      s.doc.id === session.mapId &&
      s.activeSheetId === session.sheetId &&
      s.editingId === session.topicId &&
      !!sheet &&
      !!findTopic(sheet.root, session.topicId)
    );
  };
  const cancel = () => {
    if (valid()) store.getState().endEdit();
  };
  const save = (text: string) => {
    if (valid()) commitEdit(store, session.topicId, text);
  };
  if (session.mobile)
    return (
      <MobileTopicEditor
        initialText={session.text}
        onSave={save}
        onCancel={cancel}
      />
    );
  return (
    <InlineEditor
      node={node}
      theme={theme}
      onCommit={save}
      onCancel={cancel}
      onCommitAndAddChild={(text) => {
        if (!valid()) return;
        save(text);
        const id = addChild(store, session.topicId);
        if (id) store.getState().beginEdit(id);
      }}
    />
  );
}
