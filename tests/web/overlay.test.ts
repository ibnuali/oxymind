// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { createElement as h } from "react";
import { render, cleanup, fireEvent, screen } from "@testing-library/react";
import { Overlay, isModalOverlayActive } from "@/components/ui/overlay";
afterEach(cleanup);
it("only top overlay closes and restores background state", () => {
  const a = vi.fn(),
    b = vi.fn();
  document.body.style.overflow = "auto";
  const { unmount } = render(
    h(
      "div",
      null,
      h(
        Overlay,
        { open: true, title: "One", onClose: a },
        h("button", null, "First"),
      ),
      h(
        Overlay,
        { open: true, title: "Two", onClose: b },
        h("button", null, "Last"),
      ),
    ),
  );
  expect(isModalOverlayActive()).toBe(true);
  fireEvent.keyDown(screen.getByRole("dialog", { name: "Two" }), {
    key: "Escape",
  });
  expect(b).toHaveBeenCalledTimes(1);
  expect(a).not.toHaveBeenCalled();
  unmount();
  expect(document.body.style.overflow).toBe("auto");
  expect(isModalOverlayActive()).toBe(false);
});
it("child pointer down does not dismiss", () => {
  const close = vi.fn();
  render(
    h(
      Overlay,
      { open: true, title: "Test", onClose: close },
      h("input", { "aria-label": "Draft" }),
    ),
  );
  fireEvent.pointerDown(screen.getByLabelText("Draft"));
  expect(close).not.toHaveBeenCalled();
});

import { useState } from "react";
import { waitFor } from "@testing-library/react";
import { createEditorStore } from "@/features/editor/store";
import { attachEditorKeymap } from "@/features/editor/keymap";
import { createDoc, createTopic } from "@shared/doc";
it("restores focus to its trigger, then falls back if the trigger disappeared", async () => {
  function Example() {
    const [open, setOpen] = useState(false);
    return h(
      "main",
      null,
      h("button", { onClick: () => setOpen(true) }, "Open"),
      h(
        Overlay,
        { open, title: "Focus", onClose: () => setOpen(false) },
        h("button", null, "Inside"),
      ),
    );
  }
  render(h(Example));
  const trigger = screen.getByRole("button", { name: "Open" });
  trigger.focus();
  fireEvent.click(trigger);
  await waitFor(() => expect(document.activeElement?.textContent).toBe("✕"));
  fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  expect(document.activeElement).toBe(trigger);
});
it("keeps mounted panel draft when placement crosses desktop breakpoint", () => {
  const change = vi.fn();
  const view = render(
    h(
      Overlay,
      { open: true, title: "Stable", onClose: change, docked: true },
      h("input", { defaultValue: "Original", "aria-label": "Panel draft" }),
    ),
  );
  const input = screen.getByLabelText("Panel draft");
  fireEvent.change(input, { target: { value: "Keep me" } });
  view.rerender(
    h(
      Overlay,
      {
        open: true,
        title: "Stable",
        onClose: change,
        docked: false,
        placement: "fullscreen",
      },
      h("input", { defaultValue: "Original", "aria-label": "Panel draft" }),
    ),
  );
  expect(screen.getByLabelText("Panel draft")).toBe(input);
  expect((input as HTMLInputElement).value).toBe("Keep me");
});
it("guards background Delete/Undo while a modal is open", () => {
  const doc = createDoc("T", createTopic("Root", {}, [createTopic("A")])),
    store = createEditorStore(doc);
  store.getState().selectOnly(doc.sheets[0]!.root.children[0]!.id);
  const detach = attachEditorKeymap(store);
  render(h(Overlay, { open: true, title: "Guard", onClose: () => {} }));
  fireEvent.keyDown(window, { key: "Delete" });
  fireEvent.keyDown(window, { key: "z", ctrlKey: true });
  expect(store.getState().doc).toBe(doc);
  expect(store.getState().past).toHaveLength(0);
  detach();
});
it("traps Tab using only visible descendants and handles focus on the panel", () => {
  render(
    h(
      Overlay,
      { open: true, title: "Visible trap", onClose: () => {} },
      h("button", null, "Last visible"),
      h(
        "div",
        { style: { display: "none" } },
        h("input", { "aria-label": "Hidden input" }),
      ),
    ),
  );
  const last = screen.getByRole("button", { name: "Last visible" }),
    dialog = screen.getByRole("dialog");
  last.focus();
  expect(fireEvent.keyDown(last, { key: "Tab" })).toBe(false);
  expect(document.activeElement).toBe(
    screen.getByRole("button", { name: "Close Visible trap" }),
  );
  dialog.focus();
  expect(fireEvent.keyDown(dialog, { key: "Tab", shiftKey: true })).toBe(false);
  expect(document.activeElement).toBe(last);
});
