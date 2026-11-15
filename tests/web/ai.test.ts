// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createElement as h } from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { createDoc, createTopic } from "@shared/doc";
import { jsonByteLength, validateDoc } from "@shared/validation";
import { createEditorStore } from "@/features/editor/store";
import { EditorStoreProvider } from "@/features/editor/EditorStoreProvider";
import {
  captureExpansionTarget,
  applyExpansion,
} from "@/features/editor/ai/applyProposal";
import AiPage from "@/features/ai/AiPage";
import { attachEditorKeymap } from "@/features/editor/keymap";
import { AiPanel } from "@/features/editor/panels/AiPanel";
import { generated, expanded } from "../fixtures/ai";
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });
function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}
let client: QueryClient;
beforeEach(() => {
  client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
});
afterEach(() => {
  cleanup();
  client.clear();
  vi.unstubAllGlobals();
});
function mount(child: ReturnType<typeof h>) {
  return render(h(QueryClientProvider, { client }, h(MemoryRouter, {}, child)));
}
function makeDoc() {
  return createDoc(
    "Map",
    createTopic("Root", {}, [createTopic("Keep"), createTopic("Other")]),
  );
}
function setupPanel(doc = makeDoc()) {
  const store = createEditorStore(doc);
  store.getState().selectOnly(doc.sheets[0]!.root.children[0]!.id);
  const mounted = mount(
    h(EditorStoreProvider, {
      store,
      children: h(AiPanel, { mapId: doc.id, onClose: () => {} }),
    }),
  );
  return { store, ...mounted };
}
function fakeFetch(
  propose: (body: any) => Promise<Response>,
  status = { enabled: true, remainingToday: 20 },
) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, opts?: RequestInit) => {
      if (url === "/api/ai/status") return json(status);
      if (url === "/api/ai/proposals")
        return propose(JSON.parse(opts?.body as string));
      throw Error(`Unexpected ${url}`);
    }),
  );
}
async function submit() {
  await waitFor(() =>
    expect(
      (screen.getByRole("button", { name: "Generate" }) as HTMLButtonElement)
        .disabled,
    ).toBe(false),
  );
  fireEvent.click(screen.getByRole("button", { name: "Generate" }));
}
test("expand appends, keeps unrelated edits and one undo restores exact document", () => {
  const document = makeDoc();
  document.sheets[0]!.root.children[0]!.children = [
    createTopic("Existing child"),
  ];
  const store = createEditorStore(document),
    s = store.getState(),
    topic = s.doc.sheets[0]!.root.children[0]!;
  const target = captureExpansionTarget(store, s.doc.id, topic.id)!;
  const preview = structuredClone(s.doc);
  expect(store.getState().doc).toEqual(preview);
  store.getState().apply((d) => {
    d.sheets[0]!.root.children[1]!.text = "Unrelated edit";
  });
  const before = store.getState().doc;
  expect(applyExpansion(store, target, expanded)).toEqual({ ok: true });
  expect(
    store
      .getState()
      .doc.sheets[0]!.root.children[0]!.children.map((t) => t.text),
  ).toEqual(["Existing child", "Practice"]);
  expect(store.getState().doc.sheets[0]!.root.children[1]!.text).toBe(
    "Unrelated edit",
  );
  store.getState().undo();
  expect(store.getState().doc).toEqual(before);
});
test.each(["edit", "delete", "sheet", "map"])(
  "rejects stale %s target",
  (kind) => {
    const store = createEditorStore(makeDoc());
    const s = store.getState(),
      t = s.doc.sheets[0]!.root.children[0]!;
    const target = captureExpansionTarget(store, s.doc.id, t.id)!;
    if (kind === "sheet") store.getState().setActiveSheet("elsewhere");
    else
      store.getState().apply((d) => {
        if (kind === "edit") d.sheets[0]!.root.children[0]!.text = "Changed";
        if (kind === "delete") d.sheets[0]!.root.children = [];
        if (kind === "map") d.id = "other";
      });
    const before = store.getState().doc;
    expect(applyExpansion(store, target, expanded)).toEqual({
      ok: false,
      reason: "STALE_TARGET",
    });
    expect(store.getState().doc).toEqual(before);
  },
);
test.each(["topics", "depth", "bytes"])(
  "candidate %s limit cannot mutate editor",
  (kind) => {
    const doc = makeDoc();
    let selected = doc.sheets[0]!.root;
    if (kind === "topics")
      doc.sheets[0]!.root.children = Array.from({ length: 4999 }, () =>
        createTopic("x"),
      );
    if (kind === "bytes") {
      doc.sheets[0]!.root.note = "";
      doc.sheets[0]!.root.note = "x".repeat(900000 - jsonByteLength(doc));
      expect(validateDoc(doc).ok).toBe(true);
    }
    if (kind === "depth")
      for (let i = 1; i < 64; i++) {
        const next = createTopic("deep");
        selected.children = [next];
        selected = next;
      }
    const store = createEditorStore(doc);
    const target = captureExpansionTarget(store, doc.id, selected.id)!;
    expect(applyExpansion(store, target, expanded)).toEqual({
      ok: false,
      reason: "INVALID_DOCUMENT",
    });
    expect(store.getState().past).toHaveLength(0);
  },
);
test("generate double-submit and cancel ignore late response and never create", async () => {
  const delayed = deferred<Response>();
  let calls = 0;
  fakeFetch(async () => {
    calls++;
    return delayed.promise;
  });
  mount(h(AiPage));
  fireEvent.change(screen.getByLabelText("Prompt"), {
    target: { value: "Ideas" },
  });
  await submit();
  fireEvent.click(screen.getByRole("button", { name: "Generate" }));
  expect(calls).toBe(1);
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  await act(async () =>
    delayed.resolve(
      json({ requestId: "a", proposal: generated, remainingToday: 19 }),
    ),
  );
  expect(screen.queryByRole("button", { name: "Create map" })).toBeNull();
});
test("generate requires explicit create confirmation and imports through normal cache contract", async () => {
  let imports = 0;
  const imported = { id: "new", doc: makeDoc() };
  vi.stubGlobal("fetch", async (url: string, opts?: RequestInit) => {
    if (url === "/api/ai/status")
      return json({ enabled: true, remainingToday: 20 });
    if (url === "/api/ai/proposals")
      return json({ requestId: "a", proposal: generated, remainingToday: 19 });
    if (url === "/api/maps/import") {
      imports++;
      expect(JSON.parse(opts?.body as string).doc.schemaVersion).toBe(1);
      return json({ map: imported, warnings: [] });
    }
    throw Error(url);
  });
  client.setQueryData(["maps", "infinite", {}], {
    pages: [{ maps: [], nextCursor: null }],
    pageParams: [undefined],
  });
  mount(h(AiPage));
  fireEvent.change(screen.getByLabelText("Prompt"), {
    target: { value: "Ideas" },
  });
  await submit();
  await screen.findByText("Learning / Belajar");
  expect(imports).toBe(0);
  fireEvent.click(screen.getByRole("button", { name: "Create map" }));
  expect(imports).toBe(0);
  fireEvent.click(screen.getByRole("button", { name: "Confirm create" }));
  await waitFor(() => expect(imports).toBe(1));
  await waitFor(() =>
    expect(client.getQueryState(["maps", "infinite", {}])?.isInvalidated).toBe(
      true,
    ),
  );
  expect(client.getQueryData(["map", "new"])).toEqual(imported);
});
test("mounted expand preview is inert, applies through actual handler and undo", async () => {
  let sent: any;
  fakeFetch(async (b) => {
    sent = b;
    return json({ requestId: "a", proposal: expanded, remainingToday: 19 });
  });
  const { store } = setupPanel();
  const before = store.getState().doc;
  fireEvent.change(screen.getByLabelText("Prompt"), {
    target: { value: "More" },
  });
  await submit();
  await screen.findByText("Practice");
  expect(store.getState().doc).toEqual(before);
  expect(sent.context).toEqual({ text: "Keep", children: [] });
  fireEvent.click(screen.getByRole("button", { name: "Apply" }));
  expect(store.getState().past).toHaveLength(1);
  act(() => store.getState().undo());
  expect(store.getState().doc).toEqual(before);
});
test.each(["topic", "sheet", "map"])(
  "mounted %s switch discards in-flight and preview",
  async (kind) => {
    const delayed = deferred<Response>();
    fakeFetch(() => delayed.promise);
    const { store, rerender } = setupPanel();
    fireEvent.change(screen.getByLabelText("Prompt"), {
      target: { value: "More" },
    });
    await submit();
    act(() => {
      if (kind === "topic")
        store.getState().apply((d) => {
          d.sheets[0]!.root.children[0]!.text = "changed";
        });
      if (kind === "sheet") store.getState().setActiveSheet("other");
    });
    if (kind === "map")
      rerender(
        h(
          QueryClientProvider,
          { client },
          h(
            MemoryRouter,
            {},
            h(EditorStoreProvider, {
              store,
              children: h(AiPanel, { mapId: "different", onClose: () => {} }),
            }),
          ),
        ),
      );
    await act(async () =>
      delayed.resolve(
        json({ requestId: "late", proposal: expanded, remainingToday: 19 }),
      ),
    );
    expect(screen.queryByRole("button", { name: "Apply" })).toBeNull();
    expect(store.getState().past.length).toBe(kind === "topic" ? 1 : 0);
  },
);
test.each([429, 502, 504])(
  "mounted controlled %s error leaves editor unchanged and retry explicit",
  async (status) => {
    let count = 0;
    fakeFetch(async () => {
      count++;
      return json(
        { error: { code: "AI_ERROR", message: "AI unavailable" } },
        status,
      );
    });
    const { store } = setupPanel();
    const before = store.getState().doc;
    fireEvent.change(screen.getByLabelText("Prompt"), {
      target: { value: "More" },
    });
    await submit();
    await screen.findByRole("alert");
    expect(store.getState().doc).toEqual(before);
    expect(count).toBe(1);
  },
);
test("disabled configuration does not block editing and prevents submit", async () => {
  fakeFetch(
    async () => {
      throw Error("inference must not run");
    },
    { enabled: false, remainingToday: 20 },
  );
  const { store } = setupPanel();
  await screen.findByText(/AI is unavailable/);
  expect(
    (screen.getByRole("button", { name: "Generate" }) as HTMLButtonElement)
      .disabled,
  ).toBe(true);
  act(() =>
    store.getState().apply((d) => {
      d.title = "Still editable";
    }),
  );
  expect(store.getState().doc.title).toBe("Still editable");
});
test("cancel followed by a new generation ignores old response without clearing new request", async () => {
  const old = deferred<Response>(),
    next = deferred<Response>();
  let count = 0;
  fakeFetch(() => (++count === 1 ? old.promise : next.promise));
  mount(h(AiPage));
  fireEvent.change(screen.getByLabelText("Prompt"), {
    target: { value: "first" },
  });
  await submit();
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  fireEvent.change(screen.getByLabelText("Prompt"), {
    target: { value: "second" },
  });
  await submit();
  await act(async () =>
    old.resolve(
      json({
        requestId: "old",
        proposal: { ...generated, title: "Old result" },
        remainingToday: 19,
      }),
    ),
  );
  expect(screen.queryByText("Old result")).toBeNull();
  expect(
    (screen.getByRole("button", { name: "Generate" }) as HTMLButtonElement)
      .disabled,
  ).toBe(true);
  await act(async () =>
    next.resolve(
      json({
        requestId: "new",
        proposal: { ...generated, title: "New result" },
        remainingToday: 18,
      }),
    ),
  );
  await screen.findByText("New result");
  expect(count).toBe(2);
});
test("mounted preview is discarded when target changes after inference; unrelated changes survive Apply", async () => {
  fakeFetch(async () =>
    json({ requestId: "a", proposal: expanded, remainingToday: 19 }),
  );
  const { store } = setupPanel();
  fireEvent.change(screen.getByLabelText("Prompt"), {
    target: { value: "More" },
  });
  await submit();
  await screen.findByText("Practice");
  act(() =>
    store.getState().apply((d) => {
      d.sheets[0]!.root.children[1]!.text = "unrelated";
    }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Apply" }));
  expect(store.getState().doc.sheets[0]!.root.children[1]!.text).toBe(
    "unrelated",
  );
  await submit();
  await screen.findByText("Practice");
  act(() =>
    store.getState().apply((d) => {
      d.sheets[0]!.root.children[0]!.children = [];
    }),
  );
  expect(screen.queryByRole("button", { name: "Apply" })).toBeNull();
});
test("unmount aborts the pending fetch and late output cannot change editor", async () => {
  const delayed = deferred<Response>();
  let signal: AbortSignal | undefined;
  vi.stubGlobal("fetch", async (url: string, opts?: RequestInit) => {
    if (url === "/api/ai/status")
      return json({ enabled: true, remainingToday: 20 });
    signal = opts?.signal ?? undefined;
    return delayed.promise;
  });
  const { store, unmount } = setupPanel();
  const before = store.getState().doc;
  fireEvent.change(screen.getByLabelText("Prompt"), {
    target: { value: "More" },
  });
  await submit();
  unmount();
  expect(signal?.aborted).toBe(true);
  await act(async () =>
    delayed.resolve(
      json({ requestId: "a", proposal: expanded, remainingToday: 19 }),
    ),
  );
  expect(store.getState().doc).toEqual(before);
});
test("offline error has no retry and context-too-large prevents inference", async () => {
  let calls = 0;
  fakeFetch(async () => {
    calls++;
    throw new TypeError("offline");
  });
  const { unmount } = setupPanel();
  fireEvent.change(screen.getByLabelText("Prompt"), {
    target: { value: "More" },
  });
  await submit();
  await screen.findByRole("alert");
  expect(calls).toBe(1);
  unmount();
  const doc = makeDoc();
  doc.sheets[0]!.root.children[0]!.text = "界".repeat(7000);
  setupPanel(doc);
  await screen.findByText(/Selected text exceeds/);
  expect(
    (screen.getByRole("button", { name: "Generate" }) as HTMLButtonElement)
      .disabled,
  ).toBe(true);
  expect(calls).toBe(1);
});
test("cancelled request refreshes the displayed allowance without retrying inference", async () => {
  const delayed = deferred<Response>();
  let used = false;
  vi.stubGlobal("fetch", async (url: string) => {
    if (url === "/api/ai/status")
      return json({ enabled: true, remainingToday: used ? 19 : 20 });
    used = true;
    return delayed.promise;
  });
  mount(h(AiPage));
  fireEvent.change(screen.getByLabelText("Prompt"), {
    target: { value: "More" },
  });
  await submit();
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  await screen.findByText("19 attempts remaining today (UTC).");
  await act(async () =>
    delayed.resolve(
      json({ requestId: "a", proposal: generated, remainingToday: 19 }),
    ),
  );
});
test("mounted expand double submit and Cancel never apply a late proposal", async () => {
  const delayed = deferred<Response>();
  let calls = 0;
  fakeFetch(() => {
    calls++;
    return delayed.promise;
  });
  const { store } = setupPanel();
  const before = store.getState().doc;
  fireEvent.change(screen.getByLabelText("Prompt"), {
    target: { value: "More" },
  });
  await submit();
  fireEvent.submit(screen.getByLabelText("Prompt").closest("form")!);
  expect(calls).toBe(1);
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  await act(async () =>
    delayed.resolve(
      json({ requestId: "late", proposal: expanded, remainingToday: 19 }),
    ),
  );
  expect(store.getState().doc).toEqual(before);
  expect(screen.queryByRole("button", { name: "Apply" })).toBeNull();
});
test("confirmation Escape returns to preview; double create confirms exactly once while pending", async () => {
  const delayed = deferred<Response>();
  let imports = 0;
  vi.stubGlobal("fetch", async (url: string) => {
    if (url === "/api/ai/status")
      return json({ enabled: true, remainingToday: 20 });
    if (url === "/api/ai/proposals")
      return json({ requestId: "a", proposal: generated, remainingToday: 19 });
    if (url === "/api/maps/import") {
      imports++;
      return delayed.promise;
    }
    throw Error(url);
  });
  mount(h(AiPage));
  fireEvent.change(screen.getByLabelText("Prompt"), {
    target: { value: "More" },
  });
  await submit();
  fireEvent.click(await screen.findByRole("button", { name: "Create map" }));
  fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  expect(imports).toBe(0);
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Create map" }));
  const confirm = screen.getByRole("button", { name: "Confirm create" });
  fireEvent.click(confirm);
  fireEvent.click(confirm);
  await waitFor(() => expect(imports).toBe(1));
  await act(async () =>
    delayed.resolve(
      json({ error: { code: "FAILED", message: "failed" } }, 500),
    ),
  );
  await screen.findByRole("alert");
  expect(screen.getByRole("dialog")).toBeTruthy();
  expect(imports).toBe(1);
});
test("proposal strings render as text without creating HTML elements", async () => {
  fakeFetch(async () =>
    json({
      requestId: "a",
      proposal: {
        ...generated,
        title: "<img src=x onerror=alert(1)>",
        root: { text: "<script>secret()</script>", children: [] },
      },
      remainingToday: 19,
    }),
  );
  mount(h(AiPage));
  fireEvent.change(screen.getByLabelText("Prompt"), {
    target: { value: "More" },
  });
  await submit();
  await screen.findByText("<img src=x onerror=alert(1)>");
  expect(document.querySelector("img")).toBeNull();
  expect(document.querySelector("script")).toBeNull();
});


test.each(["Enter", "Tab", "Delete"])(
  "AI context summary leaves %s to the browser",
  async (key) => {
    fakeFetch(async () => {
      throw Error("No inference expected");
    });
    const { store, container } = setupPanel();
    const detach = attachEditorKeymap(store);
    try {
      await screen.findByText("20 attempts remaining today (UTC).");
      const before = store.getState().doc;
      const summary = container.querySelector("summary")!;
      summary.focus();
      expect(
        fireEvent.keyDown(summary, { key, bubbles: true, cancelable: true }),
      ).toBe(true);
      expect(store.getState().doc).toEqual(before);
      expect(store.getState().past).toHaveLength(0);
      // The same keymap still handles canvas input.
      fireEvent.keyDown(window, { key: "Tab" });
      expect(store.getState().past).toHaveLength(1);
    } finally {
      detach();
    }
  },
);

test("exhausted quota refreshes at UTC rollover without inference and cleans up on unmount", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-16T23:59:59.000Z"));
  let statusCalls = 0,
    inferenceCalls = 0;
  vi.stubGlobal("fetch", async (url: string) => {
    if (url === "/api/ai/status") {
      statusCalls++;
      return json({
        enabled: true,
        remainingToday: statusCalls === 1 ? 0 : 20,
      });
    }
    inferenceCalls++;
    throw Error(`Unexpected inference ${url}`);
  });
  try {
    const { unmount } = mount(h(AiPage));
    await act(async () => {});
    fireEvent.change(screen.getByLabelText("Prompt"), {
      target: { value: "Ideas" },
    });
    expect(screen.getByText("0 attempts remaining today (UTC).")).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: "Generate" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(screen.getByText("20 attempts remaining today (UTC).")).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: "Generate" }) as HTMLButtonElement)
        .disabled,
    ).toBe(false);
    expect(inferenceCalls).toBe(0);
    unmount();
    const callsAtUnmount = statusCalls;
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
      document.dispatchEvent(new Event("visibilitychange"));
      await vi.advanceTimersByTimeAsync(86400000);
    });
    expect(statusCalls).toBe(callsAtUnmount);
  } finally {
    vi.useRealTimers();
  }
});

test("focus and returning visibility refresh quota, ignoring older status responses", async () => {
  const late = deferred<Response>();
  let calls = 0;
  vi.stubGlobal("fetch", async (url: string) => {
    if (url !== "/api/ai/status") throw Error(`Unexpected inference ${url}`);
    calls++;
    if (calls === 2) return late.promise;
    return json({ enabled: true, remainingToday: calls === 1 ? 0 : 20 });
  });
  mount(h(AiPage));
  await screen.findByText("0 attempts remaining today (UTC).");
  await act(async () => window.dispatchEvent(new Event("focus")));
  expect(calls).toBe(2);
  await act(async () => document.dispatchEvent(new Event("visibilitychange")));
  await screen.findByText("20 attempts remaining today (UTC).");
  await act(async () =>
    late.resolve(json({ enabled: true, remainingToday: 0 })),
  );
  expect(screen.getByText("20 attempts remaining today (UTC).")).toBeTruthy();
});

test("status started before inference cannot overwrite its newer quota", async () => {
  const late = deferred<Response>();
  let calls = 0;
  vi.stubGlobal("fetch", async (url: string) => {
    if (url === "/api/ai/status") {
      calls++;
      if (calls === 2) return late.promise;
      return json({ enabled: true, remainingToday: calls === 1 ? 20 : 19 });
    }
    if (url === "/api/ai/proposals")
      return json({ requestId: "x", proposal: generated, remainingToday: 19 });
    throw Error(url);
  });
  mount(h(AiPage));
  await screen.findByText("20 attempts remaining today (UTC).");
  await act(async () => window.dispatchEvent(new Event("focus")));
  expect(calls).toBe(2);
  fireEvent.change(screen.getByLabelText("Prompt"), {
    target: { value: "Ideas" },
  });
  await submit();
  await screen.findByText("19 attempts remaining today (UTC).");
  await act(async () =>
    late.resolve(json({ enabled: true, remainingToday: 20 })),
  );
  expect(screen.getByText("19 attempts remaining today (UTC).")).toBeTruthy();
});

test('lost create response warns about possible committed map and links workspace without retry',async()=>{
 let imports=0;
 vi.stubGlobal('fetch',async(url:string)=>{
  if(url==='/api/ai/status')return json({enabled:true,remainingToday:20});
  if(url==='/api/ai/proposals')return json({requestId:'lost',proposal:generated,remainingToday:19});
  if(url==='/api/maps/import'){imports++;throw new TypeError('Response lost after commit');}
  throw Error(url);
 });
 mount(h(AiPage));fireEvent.change(screen.getByLabelText('Prompt'),{target:{value:'Ideas'}});await submit();await screen.findByText('Learning / Belajar');fireEvent.click(screen.getByRole('button',{name:'Create map'}));fireEvent.click(screen.getByRole('button',{name:'Confirm create'}));
 await screen.findByText(/may already have been created/);expect(screen.getByRole('link',{name:'Check workspace'}).getAttribute('href')).toBe('/maps');expect(imports).toBe(1);
});
