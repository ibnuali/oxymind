import { isModalOverlayActive } from "@/components/ui/overlay";
import {
  addChild,
  addSibling,
  copySelection,
  cutSelection,
  deleteSelection,
  navigate,
  outdent,
  pasteClipboard,
  selectAllSiblings,
  type NavigationDirection,
} from "./actions";
import type { EditorStoreApi } from "./store";

function isInteractiveTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    target.closest(
      "input, textarea, select, button, a, summary, [contenteditable='true'], [role='button']",
    ) !== null
  );
}

export function attachEditorKeymap(store: EditorStoreApi): () => void {
  const handleKeyDown = (event: KeyboardEvent) => {
    if (isModalOverlayActive() || event.isComposing || isInteractiveTarget(event.target)) return;

    const state = store.getState();
    const selectedId = state.selectedIds[0];
    const modifier = event.metaKey || event.ctrlKey;
    const key = event.key;

    if (modifier) {
      switch (key.toLowerCase()) {
        case "z":
          event.preventDefault();
          if (event.shiftKey) state.redo();
          else state.undo();
          return;
        case "y":
          event.preventDefault();
          state.redo();
          return;
        case "a":
          event.preventDefault();
          selectAllSiblings(store);
          return;
        case "c":
          event.preventDefault();
          copySelection(store);
          return;
        case "x":
          event.preventDefault();
          cutSelection(store);
          return;
        case "v":
          event.preventDefault();
          pasteClipboard(store);
          return;
        case "s":
          event.preventDefault();
          return;
        default:
          return;
      }
    }

    if (event.altKey) return;

    switch (key) {
      case "Tab": {
        event.preventDefault();
        if (!selectedId) return;
        if (event.shiftKey) {
          outdent(store, selectedId);
          return;
        }
        const childId = addChild(store, selectedId);
        if (childId) state.beginEdit(childId);
        return;
      }
      case "Enter": {
        event.preventDefault();
        if (!selectedId) return;
        const newId = addSibling(store, selectedId) ?? addChild(store, selectedId);
        if (newId) state.beginEdit(newId);
        return;
      }
      case "F2": {
        event.preventDefault();
        if (selectedId) state.beginEdit(selectedId);
        return;
      }
      case "Escape": {
        state.select([]);
        return;
      }
      case "Delete":
      case "Backspace": {
        event.preventDefault();
        deleteSelection(store);
        return;
      }
      case "ArrowLeft":
      case "ArrowRight":
      case "ArrowUp":
      case "ArrowDown": {
        event.preventDefault();
        const direction = key
          .replace("Arrow", "")
          .toLowerCase() as NavigationDirection;
        navigate(store, direction);
        return;
      }
      default:
        return;
    }
  };

  window.addEventListener("keydown", handleKeyDown);
  return () => window.removeEventListener("keydown", handleKeyDown);
}
