import { produce, type Draft } from "immer";
import { createStore, type StoreApi } from "zustand/vanilla";
import type { Doc } from "@shared/doc";
import { walk } from "@shared/tree";

export interface ApplyOptions {
  coalesce?: string;
}

export interface EditorState {
  doc: Doc;
  activeSheetId: string;
  selectedIds: string[];
  editingId: string | null;
  past: Doc[];
  future: Doc[];
  apply(
    mutator: (draft: Draft<Doc>) => void,
    options?: ApplyOptions,
  ): void;
  undo(): void;
  redo(): void;
  select(ids: string[]): void;
  selectOnly(id: string): void;
  toggleSelected(id: string): void;
  beginEdit(id: string): void;
  endEdit(): void;
  setActiveSheet(id: string): void;
  replaceDoc(doc: Doc): void;
}

export type EditorStoreApi = StoreApi<EditorState>;

const HISTORY_LIMIT = 100;
const COALESCE_WINDOW = 700;

function pruneSelection(
  doc: Doc,
  activeSheetId: string,
  selectedIds: string[],
  editingId: string | null,
): { selectedIds: string[]; editingId: string | null } {
  const sheet =
    doc.sheets.find((candidate) => candidate.id === activeSheetId) ??
    doc.sheets[0];

  if (!sheet) return { selectedIds: [], editingId: null };

  const ids = new Set<string>();
  walk(sheet.root, (topic) => ids.add(topic.id));

  return {
    selectedIds: selectedIds.filter((id) => ids.has(id)),
    editingId: editingId && ids.has(editingId) ? editingId : null,
  };
}

export function createEditorStore(doc: Doc): EditorStoreApi {
  let lastCoalesce: { key: string; at: number } | null = null;

  return createStore<EditorState>((set, get) => ({
    doc,
    activeSheetId: doc.sheets[0]?.id ?? "",
    selectedIds: [],
    editingId: null,
    past: [],
    future: [],

    apply: (mutator, options) => {
      const state = get();
      const next = produce(state.doc, mutator);
      if (next === state.doc) return;

      const coalesce = options?.coalesce;
      const now = Date.now();
      const isCoalesced =
        coalesce !== undefined &&
        lastCoalesce?.key === coalesce &&
        now - lastCoalesce.at < COALESCE_WINDOW;

      lastCoalesce = coalesce ? { key: coalesce, at: now } : null;

      const pruned = pruneSelection(
        next,
        state.activeSheetId,
        state.selectedIds,
        state.editingId,
      );

      set({
        doc: next,
        past: isCoalesced
          ? state.past
          : [...state.past, state.doc].slice(-HISTORY_LIMIT),
        future: [],
        ...pruned,
      });
    },

    undo: () => {
      const state = get();
      const previous = state.past[state.past.length - 1];
      if (!previous) return;

      lastCoalesce = null;
      const pruned = pruneSelection(
        previous,
        state.activeSheetId,
        state.selectedIds,
        state.editingId,
      );

      set({
        doc: previous,
        past: state.past.slice(0, -1),
        future: [state.doc, ...state.future].slice(0, HISTORY_LIMIT),
        ...pruned,
      });
    },

    redo: () => {
      const state = get();
      const next = state.future[0];
      if (!next) return;

      lastCoalesce = null;
      const pruned = pruneSelection(
        next,
        state.activeSheetId,
        state.selectedIds,
        state.editingId,
      );

      set({
        doc: next,
        past: [...state.past, state.doc].slice(-HISTORY_LIMIT),
        future: state.future.slice(1),
        ...pruned,
      });
    },

    select: (ids) => {
      set({ selectedIds: [...new Set(ids)], editingId: null });
    },

    selectOnly: (id) => {
      set({ selectedIds: [id], editingId: null });
    },

    toggleSelected: (id) => {
      set((state) => ({
        selectedIds: state.selectedIds.includes(id)
          ? state.selectedIds.filter((selected) => selected !== id)
          : [...state.selectedIds, id],
        editingId: null,
      }));
    },

    beginEdit: (id) => {
      set({ selectedIds: [id], editingId: id });
    },

    endEdit: () => {
      set({ editingId: null });
    },

    setActiveSheet: (id) => {
      set({ activeSheetId: id, selectedIds: [], editingId: null });
    },

    replaceDoc: (nextDoc) => {
      lastCoalesce = null;
      set({
        doc: nextDoc,
        activeSheetId: nextDoc.sheets[0]?.id ?? "",
        selectedIds: [],
        editingId: null,
        past: [],
        future: [],
      });
    },
  }));
}
