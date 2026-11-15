// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { createElement as h } from "react";
import { render, cleanup, screen, fireEvent } from "@testing-library/react";
import { MobileTopicEditor } from "@/features/editor/mobile/MobileTopicEditor";
afterEach(cleanup);
it("Save submits exactly once and Enter/composition/viewport changes never submit", () => {
  const save = vi.fn();
  render(
    h(MobileTopicEditor, {
      initialText: "Original",
      onSave: save,
      onCancel: vi.fn(),
    }),
  );
  const input = screen.getByRole("textbox");
  fireEvent.change(input, { target: { value: "Draft\n日本語" } });
  fireEvent.keyDown(input, { key: "Enter", isComposing: true });
  fireEvent(window, new Event("resize"));
  expect(save).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(save).toHaveBeenCalledExactlyOnceWith("Draft\n日本語");
});
it.each(["button", "escape", "backdrop"])(
  "Cancel through %s never commits",
  (method) => {
    const save = vi.fn(),
      cancel = vi.fn();
    render(
      h(MobileTopicEditor, {
        initialText: "A",
        onSave: save,
        onCancel: cancel,
      }),
    );
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "B" } });
    if (method === "button")
      fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    else if (method === "escape")
      fireEvent.keyDown(screen.getByRole("textbox"), { key: "Escape" });
    else fireEvent.pointerDown(screen.getByRole("dialog").parentElement!);
    expect(save).not.toHaveBeenCalled();
    expect(cancel).toHaveBeenCalledTimes(1);
  },
);
