// @vitest-environment jsdom
import { expect, it } from "vitest";
import { createEditorStore } from "@/features/editor/store";
import { dropTopic } from "@/features/editor/actions";
import { createTopic, type Doc } from "@shared/doc";
import { TopicMoveControls } from "@/features/editor/mobile/TopicMoveControls";
import { createElement as h } from "react";
import {
  render,
  fireEvent,
  screen,
  cleanup,
  act,
} from "@testing-library/react";
it("explicit move confirms once, rejects root/self/descendant, one Undo restores exact doc", () => {
  const doc: Doc = {
    schemaVersion: 1,
    id: "d",
    title: "T",
    themeId: "violet",
    sheets: [
      {
        id: "s",
        title: "S",
        layout: "unbalanced",
        root: createTopic("Root", { id: "r" }, [
          createTopic("A", { id: "a" }, [createTopic("Child", { id: "c" })]),
          createTopic("B", { id: "b" }),
        ]),
        relationships: [],
        summaries: [],
        boundaries: [],
      },
    ],
  };
  const store = createEditorStore(doc);
  expect(dropTopic(store, "r", "b", "inside")).toBe(false);
  expect(dropTopic(store, "a", "a", "inside")).toBe(false);
  expect(dropTopic(store, "a", "c", "inside")).toBe(false);
  render(
    h(TopicMoveControls, {
      store,
      sourceId: "a",
      targetId: "b",
      onCancel: () => {},
      onDone: () => {},
    }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Move here" }));
  expect(store.getState().past).toHaveLength(1);
  store.getState().undo();
  expect(store.getState().doc).toEqual(doc);
  cleanup();
});

import { afterEach, beforeEach, vi } from "vitest";
import { MindMapCanvas } from "@/features/editor/canvas/MindMapCanvas";
import { EditorStoreProvider } from "@/features/editor/EditorStoreProvider";
import { getTheme } from "@shared/themes";
import { computeLayout } from "@shared/layout";
class TestPointerEvent extends MouseEvent {
  pointerId: number;
  pointerType: string;
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerId = init.pointerId ?? 1;
    this.pointerType = init.pointerType ?? "mouse";
  }
}
beforeEach(() => {
  vi.stubGlobal("PointerEvent", TestPointerEvent);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  HTMLElement.prototype.setPointerCapture = vi.fn();
  HTMLElement.prototype.hasPointerCapture = () => false;
  HTMLElement.prototype.releasePointerCapture = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
function canvas(readOnly = false) {
  const doc: Doc = {
    schemaVersion: 1,
    id: "d",
    title: "T",
    themeId: "violet",
    sheets: [
      {
        id: "s",
        title: "S",
        layout: "unbalanced",
        root: createTopic("Root", { id: "r" }, [
          createTopic("A", { id: "a", link: "https://example.com" }),
          createTopic("B", { id: "b" }),
        ]),
        relationships: [],
        summaries: [],
        boundaries: [],
      },
    ],
  };
  const store = createEditorStore(doc),
    sheet = doc.sheets[0]!,
    layout = computeLayout(sheet, new Map(), "unbalanced");
  const view = render(
    h(EditorStoreProvider, {
      store,
      children: h(MindMapCanvas, {
        sheet,
        theme: getTheme(doc.themeId),
        readOnly,
      }),
    }),
  );
  const surface = screen.getByRole("application"),
    a = view.container.querySelector<HTMLElement>('[data-topic-id="a"]')!,
    b = view.container.querySelector<HTMLElement>('[data-topic-id="b"]')!;
  const point = (id: string) => {
    const n = layout.nodes.get(id)!;
    return { clientX: (n.x + n.w / 2) * 0.75, clientY: (n.y + n.h / 2) * 0.75 };
  };
  return { store, surface, a, b, point, doc, ...view };
}
it.each([false, true])(
  "node-origin touch pans without tree/history/selection writes, readOnly %s",
  (readOnly) => {
    const { store, surface, a, doc } = canvas(readOnly);
    fireEvent.pointerDown(a, {
      pointerType: "touch",
      pointerId: 1,
      clientX: 20,
      clientY: 20,
    });
    fireEvent.pointerMove(surface, {
      pointerType: "touch",
      pointerId: 1,
      clientX: 60,
      clientY: 20,
    });
    fireEvent.pointerUp(surface, {
      pointerType: "touch",
      pointerId: 1,
      clientX: 60,
      clientY: 20,
    });
    expect(store.getState().doc).toBe(doc);
    expect(store.getState().past).toEqual([]);
    expect(store.getState().selectedIds).toEqual([]);
  },
);
it("pinch and cancel never select or edit, then fresh tap selects once", () => {
  const { store, surface, a, point } = canvas();
  fireEvent.pointerDown(a, {
    pointerType: "touch",
    pointerId: 1,
    ...point("a"),
  });
  fireEvent.pointerDown(a, {
    pointerType: "touch",
    pointerId: 2,
    ...point("b"),
  });
  fireEvent.pointerMove(surface, {
    pointerType: "touch",
    pointerId: 2,
    clientX: 900,
    clientY: 20,
  });
  fireEvent.pointerCancel(surface, { pointerType: "touch", pointerId: 2 });
  fireEvent.pointerUp(surface, {
    pointerType: "touch",
    pointerId: 1,
    ...point("a"),
  });
  expect(store.getState().selectedIds).toEqual([]);
  expect(store.getState().editingId).toBeNull();
  expect(store.getState().past).toEqual([]);
});
it.each(["pointercancel", "lostpointercapture", "unmount"])(
  "mouse candidate %s does not finish drop",
  (kind) => {
    const { store, a, point, doc, unmount } = canvas();
    fireEvent.pointerDown(a, { pointerId: 1, button: 0, ...point("a") });
    fireEvent.pointerMove(window, { pointerId: 1, ...point("b") });
    if (kind === "unmount") unmount();
    else fireEvent(window, new TestPointerEvent(kind, { pointerId: 1 }));
    fireEvent.pointerUp(window, { pointerId: 1, ...point("b") });
    expect(store.getState().doc).toBe(doc);
    expect(store.getState().past).toEqual([]);
  },
);
it("suppresses touch compatibility click after panning over a collapse control", () => {
  const { store, surface, a, doc } = canvas();
  fireEvent.pointerDown(a, {
    pointerType: "touch",
    pointerId: 1,
    clientX: 20,
    clientY: 20,
  });
  fireEvent.pointerMove(surface, {
    pointerType: "touch",
    pointerId: 1,
    clientX: 60,
    clientY: 20,
  });
  fireEvent.pointerUp(surface, {
    pointerType: "touch",
    pointerId: 1,
    clientX: 60,
    clientY: 20,
  });
  fireEvent.click(screen.getByRole("button", { name: "Collapse topic" }), {
    detail: 1,
  });
  expect(store.getState().doc).toBe(doc);
});
it("mobile editor portal does not route textarea touch into canvas gestures", () => {
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  const { store } = canvas();
  act(() => store.getState().beginEdit("r"));
  expect(
    fireEvent.pointerDown(screen.getByRole("textbox"), {
      pointerType: "touch",
      pointerId: 1,
      clientX: 100,
      clientY: 100,
    }),
  ).toBe(true);
  expect(store.getState().past).toHaveLength(0);
});
it("mouse drag still moves a topic through the existing drop action", async () => {
  const { store, a, point } = canvas();
  fireEvent.pointerDown(a, { pointerId: 1, button: 0, ...point("a") });
  fireEvent.pointerMove(window, { pointerId: 1, ...point("b") });
  await act(
    () =>
      new Promise<void>((resolve) => requestAnimationFrame(() => resolve())),
  );
  fireEvent.pointerUp(window, { pointerId: 1, ...point("b") });
  expect(store.getState().past).toHaveLength(1);
  expect(store.getState().doc.sheets[0]!.root.children[0]!.id).toBe("b");
  expect(
    store.getState().doc.sheets[0]!.root.children[0]!.children[0]!.id,
  ).toBe("a");
});

import "fake-indexeddb/auto";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { waitFor } from "@testing-library/react";
import EditorPage from "@/features/editor/EditorPage";
import * as storeModule from "@/features/editor/store";
import { ToastProvider } from "@/components/ToastProvider";
import { mobileDoc, mobileMap } from "../fixtures/mobile";
async function editorPage() {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  const doc = mobileDoc(6, 2);
  doc.id = crypto.randomUUID();
  const map = { ...mobileMap(), id: doc.id, doc, shareToken: null };
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async (url: string, init?: RequestInit) =>
        new Response(
          JSON.stringify(
            url === "/api/auth/me"
              ? {
                  user: {
                    id: "mobile-mode-user",
                    email: "m@example.com",
                    name: "M",
                  },
                }
              : init?.method === "PATCH"
                ? { version: 2 }
                : { map },
          ),
          { headers: { "content-type": "application/json" } },
        ),
    ),
  );
  const original = storeModule.createEditorStore;
  let store: ReturnType<typeof original> | undefined;
  const spy = vi
    .spyOn(storeModule, "createEditorStore")
    .mockImplementation((doc) => {
      store = original(doc);
      return store;
    });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    h(
      QueryClientProvider,
      { client },
      h(
        MemoryRouter,
        { initialEntries: [`/map/${doc.id}`] },
        h(
          ToastProvider,
          null,
          h(
            Routes,
            null,
            h(Route, { path: "/map/:mapId", element: h(EditorPage) }),
          ),
        ),
      ),
    ),
  );
  await screen.findByRole("application");
  await waitFor(() =>
    expect(screen.queryByText("Checking local drafts…")).toBeNull(),
  );
  return {
    store: store!,
    doc: store!.getState().doc,
    dispose: () => {
      cleanup();
      client.clear();
      spy.mockRestore();
    },
  };
}
it("real editor Move/multi-select controls confirm once and Cancel restores original selection", async () => {
  const { store, doc, dispose } = await editorPage();
  const [a, b] = doc.sheets[0]!.root.children;
  act(() => store.getState().selectOnly(a!.id));
  fireEvent.click(screen.getByRole("button", { name: "More" }));
  expect(
    (screen.getByRole("button", { name: "Move up" }) as HTMLButtonElement)
      .disabled,
  ).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Select multiple" }));
  fireEvent.pointerDown(document.querySelector(`[data-topic-id="${b!.id}"]`)!, {
    pointerType: "mouse",
    pointerId: 1,
    button: 0,
  });
  expect(store.getState().selectedIds).toEqual([a!.id, b!.id]);
  fireEvent.click(screen.getByRole("button", { name: "Cancel selection" }));
  expect(store.getState().selectedIds).toEqual([a!.id]);
  expect(store.getState().doc).toBe(doc);
  fireEvent.click(screen.getByRole("button", { name: "More" }));
  fireEvent.click(screen.getByRole("button", { name: "Move" }));
  fireEvent.pointerDown(document.querySelector(`[data-topic-id="${b!.id}"]`)!, {
    pointerType: "mouse",
    pointerId: 1,
    button: 0,
  });
  fireEvent.click(screen.getByRole("button", { name: "Cancel move" }));
  expect(store.getState().doc).toBe(doc);
  fireEvent.click(screen.getByRole("button", { name: "More" }));
  fireEvent.click(screen.getByRole("button", { name: "Move" }));
  fireEvent.pointerDown(document.querySelector(`[data-topic-id="${b!.id}"]`)!, {
    pointerType: "mouse",
    pointerId: 1,
    button: 0,
  });
  fireEvent.click(screen.getByRole("button", { name: "Move here" }));
  expect(store.getState().past).toHaveLength(1);
  act(() => store.getState().undo());
  expect(store.getState().doc).toEqual(doc);
  dispose();
});
it("root actions/reorder boundaries and visible relationship Cancel stay safe; sheet switch resets mode", async () => {
  const { store, doc, dispose } = await editorPage(),
    sheet = doc.sheets[0]!;
  act(() => store.getState().selectOnly(sheet.root.id));
  expect(
    (screen.getByRole("button", { name: "Add sibling" }) as HTMLButtonElement)
      .disabled,
  ).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "More" }));
  expect(
    (
      screen.getByRole("button", {
        name: "Move",
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
  expect(
    (
      screen.getByRole("button", {
        name: "Delete",
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
  fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  const last = sheet.root.children.at(-1)!;
  act(() => store.getState().selectOnly(last.id));
  fireEvent.click(screen.getByRole("button", { name: "More" }));
  expect(
    (screen.getByRole("button", { name: "Move down" }) as HTMLButtonElement)
      .disabled,
  ).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Move" }));
  act(() => store.getState().setActiveSheet(doc.sheets[1]!.id));
  expect(screen.queryByRole("button", { name: "Cancel move" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "More editor actions" }));
  fireEvent.click(screen.getByRole("button", { name: "Relationship" }));
  fireEvent.click(screen.getByRole("button", { name: "Cancel relationship" }));
  expect(store.getState().doc).toBe(doc);
  expect(store.getState().past).toEqual([]);
  dispose();
});

it.each([false, true])("valid touch opens topic link once, readOnly %s", (readOnly) => {
  const { surface, store, doc } = canvas(readOnly);
  const link = screen.getByRole("button", { name: "Open link" });
  const open = vi.spyOn(window, "open").mockImplementation(() => null);
  fireEvent.pointerDown(link, { pointerType: "touch", pointerId: 1, clientX: 20, clientY: 20 });
  fireEvent.pointerUp(surface, { pointerType: "touch", pointerId: 1, clientX: 20, clientY: 20 });
  fireEvent.click(link, { detail: 1 });
  expect(open).toHaveBeenCalledExactlyOnceWith("https://example.com", "_blank", "noopener,noreferrer");
  expect(store.getState().doc).toBe(doc);
  expect(store.getState().past).toHaveLength(0);
});
it.each(["pan", "pinch", "cancel"])("%s over a link never opens it", (kind) => {
  const { surface } = canvas(true);
  const link = screen.getByRole("button", { name: "Open link" });
  const open = vi.spyOn(window, "open").mockImplementation(() => null);
  fireEvent.pointerDown(link, { pointerType: "touch", pointerId: 1, clientX: 20, clientY: 20 });
  if (kind === "pan") fireEvent.pointerMove(surface, { pointerType: "touch", pointerId: 1, clientX: 60, clientY: 20 });
  if (kind === "pinch") {
    fireEvent.pointerDown(surface, { pointerType: "touch", pointerId: 2, clientX: 60, clientY: 20 });
    fireEvent.pointerUp(surface, { pointerType: "touch", pointerId: 2, clientX: 60, clientY: 20 });
  }
  if (kind === "cancel") fireEvent.pointerCancel(surface, { pointerType: "touch", pointerId: 1 });
  fireEvent.pointerUp(surface, { pointerType: "touch", pointerId: 1, clientX: 20, clientY: 20 });
  fireEvent.click(link, { detail: 1 });
  expect(open).not.toHaveBeenCalled();
});
it.each(["mouse", "pen", "touch"])("second %s pointer cancels pending mouse drop", async (pointerType) => {
  const { store, a, b, point, doc } = canvas();
  fireEvent.pointerDown(a, { pointerId: 1, pointerType: "mouse", button: 0, ...point("a") });
  fireEvent.pointerMove(window, { pointerId: 1, pointerType: "mouse", ...point("b") });
  await act(() => new Promise<void>(resolve => requestAnimationFrame(() => resolve())));
  fireEvent.pointerDown(b, { pointerId: 2, pointerType, button: 0, ...point("b") });
  fireEvent.pointerUp(window, { pointerId: 1, pointerType: "mouse", ...point("b") });
  expect(store.getState().doc).toBe(doc);
  expect(store.getState().past).toHaveLength(0);
});
