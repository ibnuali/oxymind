// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { afterEach, expect, it, vi } from "vitest";
import { createElement as h } from "react";
import { render, cleanup, screen, fireEvent } from "@testing-library/react";
import { TopicEditingSession } from "@/features/editor/mobile/TopicEditingSession";
import { createEditorStore } from "@/features/editor/store";
import { createDoc, createTopic } from "@shared/doc";
import { getTheme } from "@shared/themes";
import { computeLayout } from "@shared/layout";
const doc = () => createDoc("Map", createTopic("Root"));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it.each([
  [390, false, true],
  [844, false, true],
  [768, false, true],
  [1440, true, true],
  [1440, false, false],
])(
  "chooses and freezes edit surface at width %s coarse %s",
  (width, coarse, mobile) => {
    vi.stubGlobal("matchMedia", (q: string) => ({
      matches: q.includes("767")
        ? Number(width) < 768
        : q.includes("1023")
          ? Number(width) < 1024
          : coarse,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    const d = doc(),
      store = createEditorStore(d),
      id = d.sheets[0]!.root.id;
    store.getState().beginEdit(id);
    const props = {
      store,
      node: computeLayout(d.sheets[0]!, new Map(), "unbalanced").nodes.get(id)!,
      theme: getTheme(d.themeId),
      sheetId: d.sheets[0]!.id,
    };
    const { rerender } = render(h(TopicEditingSession, props));
    expect(!!screen.queryByRole("dialog")).toBe(mobile);
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "Keep draft" },
    });
    vi.stubGlobal("matchMedia", () => ({
      matches: !mobile,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    rerender(h(TopicEditingSession, props));
    expect(!!screen.queryByRole("dialog")).toBe(mobile);
    expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe(
      "Keep draft",
    );
  },
);
it("stale sheet target cannot receive saved draft", () => {
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  const d = doc(),
    store = createEditorStore(d),
    sheet = d.sheets[0]!,
    id = sheet.root.id;
  store.getState().beginEdit(id);
  render(
    h(TopicEditingSession, {
      store,
      node: computeLayout(sheet, new Map(), "unbalanced").nodes.get(id)!,
      theme: getTheme(d.themeId),
      sheetId: "stale",
    }),
  );
  fireEvent.change(screen.getByRole("textbox"), {
    target: { value: "Wrong target" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(store.getState().doc).toEqual(d);
});

it("only saved text enters the real local draft and reconnect save controller", async () => {
  const { createSaveController } =
    await import("@/features/editor/persist/saveController");
  const { createDraftRepository } =
    await import("@/features/editor/persist/draftRepository");
  const repository = createDraftRepository(
      `mobile-flow-${crypto.randomUUID()}`,
    ),
    d = doc(),
    store = createEditorStore(d),
    sheet = d.sheets[0]!,
    key = { userId: "mobile", mapId: d.id, tabId: "tab" };
  let online = false;
  const states: import("@/features/editor/persist/saveController").SaveStatus[] =
    [];
  const save = vi.fn(async () => {
    if (!online) throw new TypeError("Offline");
    return { version: 2 };
  });
  const controller = createSaveController({
    repository,
    key,
    initialVersion: 1,
    save,
    onState: (s) => states.push(s),
  });
  const unsubscribe = store.subscribe((next, previous) => {
    if (next.doc !== previous.doc) controller.changed(next.doc);
  });
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  store.getState().beginEdit(sheet.root.id);
  render(
    h(TopicEditingSession, {
      store,
      node: computeLayout(sheet, new Map(), "unbalanced").nodes.get(
        sheet.root.id,
      )!,
      theme: getTheme(d.themeId),
      sheetId: sheet.id,
    }),
  );
  fireEvent.change(screen.getByRole("textbox"), {
    target: { value: "Saved mobile edit" },
  });
  expect(controller.isDirty()).toBe(false);
  expect(await repository.list(key.userId, key.mapId)).toEqual([]);
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await controller.flush();
  expect(
    (await repository.list(key.userId, key.mapId))[0]?.doc.sheets[0]?.root.text,
  ).toBe("Saved mobile edit");
  expect(states.at(-1)?.local).toBe("saved");
  expect(states.at(-1)?.remote).not.toBe("saved");
  online = true;
  controller.retry();
  await controller.flush();
  expect(states.at(-1)?.remote).toBe("saved");
  expect(await repository.list(key.userId, key.mapId)).toEqual([]);
  expect(save).toHaveBeenCalledTimes(2);
  unsubscribe();
  await controller.dispose();
});

import { mobileDoc } from "../fixtures/mobile";
import { validateDoc } from "@shared/validation";
it.each([
  [50, 50, 1],
  [50, 1, 1],
  [800, 1, 1],
  [5000, 1, 1],
  [64, 1, 64],
])(
  "validates deterministic stress fixture %s topics, %s sheets, depth %s",
  (count, sheets, depth) => {
    const d = mobileDoc(count, sheets, depth);
    expect(validateDoc(d)).toMatchObject({ ok: true });
  },
);

import { StrictMode } from "react";
import { addChild } from "@/features/editor/actions";
it("desktop IME Enter/Tab/Escape and StrictMode/unmount never commit draft", () => {
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  const d = doc(),
    store = createEditorStore(d),
    sheet = d.sheets[0]!;
  store.getState().beginEdit(sheet.root.id);
  const { unmount } = render(
    h(
      StrictMode,
      null,
      h(TopicEditingSession, {
        store,
        node: computeLayout(sheet, new Map(), "unbalanced").nodes.get(
          sheet.root.id,
        )!,
        theme: getTheme(d.themeId),
        sheetId: sheet.id,
      }),
    ),
  );
  const input = screen.getByRole("textbox");
  fireEvent.change(input, { target: { value: "Composition draft" } });
  fireEvent.compositionStart(input);
  for (const key of ["Enter", "Escape", "Tab"])
    fireEvent.keyDown(input, { key, isComposing: true });
  expect(store.getState().doc).toEqual(d);
  expect(store.getState().editingId).toBe(sheet.root.id);
  unmount();
  expect(store.getState().doc).toEqual(d);
});
it("cancelling a newly added blank topic keeps add as one undoable action", () => {
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  const d = doc(),
    store = createEditorStore(d),
    id = addChild(store, d.sheets[0]!.root.id)!;
  store.getState().beginEdit(id);
  const sheet = store.getState().doc.sheets[0]!;
  render(
    h(TopicEditingSession, {
      store,
      node: computeLayout(sheet, new Map(), "unbalanced").nodes.get(id)!,
      theme: getTheme(d.themeId),
      sheetId: sheet.id,
    }),
  );
  fireEvent.change(screen.getByRole("textbox"), {
    target: { value: "Discard" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(store.getState().doc.sheets[0]!.root.children[0]!.text).toBe("");
  expect(store.getState().past).toHaveLength(1);
  store.getState().undo();
  expect(store.getState().doc).toEqual(d);
});
