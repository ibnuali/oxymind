// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { createElement as h } from "react";
import { render, cleanup, screen, fireEvent } from "@testing-library/react";
import { MobileEditorToolbar } from "@/features/editor/mobile/MobileEditorToolbar";
afterEach(cleanup);
it("requires one selection and guards root sibling", () => {
  const add = vi.fn();
  const props = {
    selectedIds: [],
    isRoot: false,
    onAddChild: add,
    onAddSibling: vi.fn(),
    onEdit: vi.fn(),
    onMore: vi.fn(),
  };
  const { rerender } = render(h(MobileEditorToolbar, props));
  expect(screen.queryByRole("button", { name: "Add child" })).toBeNull();
  rerender(
    h(MobileEditorToolbar, { ...props, selectedIds: ["root"], isRoot: true }),
  );
  expect(
    (screen.getByRole("button", { name: "Add sibling" }) as HTMLButtonElement)
      .disabled,
  ).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Add child" }));
  expect(add).toHaveBeenCalledTimes(1);
});

import { EditorHeader } from "@/features/editor/header/EditorHeader";
import { MemoryRouter } from "react-router-dom";
it("More exposes every export and advanced action; Undo/Redo honor history availability", () => {
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  const undo = vi.fn(),
    redo = vi.fn(),
    exp = vi.fn();
  render(
    h(
      MemoryRouter,
      null,
      h(EditorHeader, {
        title: "Long".repeat(50),
        canUndo: false,
        canRedo: true,
        onUndo: undo,
        onRedo: redo,
        onExport: exp,
      }),
    ),
  );
  expect(
    (screen.getByRole("button", { name: "Undo" }) as HTMLButtonElement)
      .disabled,
  ).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Redo" }));
  expect(redo).toHaveBeenCalledTimes(1);
  expect(undo).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "More editor actions" }));
  for (const name of [
    "Share",
    "History",
    "AI",
    "Image",
    "Outliner",
    "Export PNG",
    "Export SVG",
    "Export MARKDOWN",
    "Export JSON",
    "Export PRINT",
  ])
    expect(screen.getByRole("button", { name })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Export SVG" }));
  expect(exp).toHaveBeenCalledExactlyOnceWith("svg");
  vi.unstubAllGlobals();
});
