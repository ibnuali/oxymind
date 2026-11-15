// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { createElement as h } from "react";
import { render, cleanup, screen, fireEvent } from "@testing-library/react";
import { BottomBar } from "@/features/editor/bottom/BottomBar";
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it("read-only bar exposes 50 sheets and zoom without edit actions", () => {
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  const choose = vi.fn(),
    fit = vi.fn(),
    zoom = vi.fn();
  render(
    h(BottomBar, {
      sheets: Array.from({ length: 50 }, (_, i) => ({
        id: String(i),
        title: `Sheet ${i}`,
      })),
      activeSheetId: "0",
      zoom: 1,
      outlinerOpen: false,
      onSelectSheet: choose,
      onFit: fit,
      onZoomChange: zoom,
      onAddSheet: vi.fn(),
      onToggleOutliner: vi.fn(),
      readOnly: true,
    }),
  );
  fireEvent.change(screen.getByLabelText("Sheet"), { target: { value: "49" } });
  expect(choose).toHaveBeenCalledWith("49");
  fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
  expect(zoom).toHaveBeenCalledWith(1.2);
  fireEvent.click(screen.getByRole("button", { name: "Fit to screen" }));
  expect(fit).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("button", { name: "Add sheet" })).toBeNull();
});

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { waitFor } from "@testing-library/react";
import SharePage from "@/features/share/SharePage";
import * as storeModule from "@/features/editor/store";
import { mobileDoc } from "../fixtures/mobile";
it("public share sheet/zoom/Fit leave the real store document/history intact and make no writes", async () => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  const original = storeModule.createEditorStore;
  let store: ReturnType<typeof original> | undefined;
  const spy = vi
    .spyOn(storeModule, "createEditorStore")
    .mockImplementation((doc) => {
      store = original(doc);
      return store;
    });
  const request = vi.fn(
    async (_url: string, _init?: RequestInit) =>
      new Response(
        JSON.stringify({
          map: {
            id: "shared",
            title: "Shared",
            updatedAt: 1,
            doc: mobileDoc(50, 50),
          },
        }),
        { headers: { "content-type": "application/json" } },
      ),
  );
  vi.stubGlobal("fetch", request);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    h(
      QueryClientProvider,
      { client },
      h(
        MemoryRouter,
        { initialEntries: ["/s/public"] },
        h(Routes, null, h(Route, { path: "/s/:token", element: h(SharePage) })),
      ),
    ),
  );
  await waitFor(() => expect(screen.getByLabelText("Sheet")).toBeTruthy());
  const before = store!.getState().doc;
  fireEvent.change(screen.getByLabelText("Sheet"), {
    target: { value: "sheet-49" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
  fireEvent.click(screen.getByRole("button", { name: "Fit to screen" }));
  expect(store!.getState().doc).toBe(before);
  expect(store!.getState().past).toEqual([]);
  expect(store!.getState().editingId).toBeNull();
  expect(screen.queryByRole("toolbar", { name: "Topic actions" })).toBeNull();
  expect(request).toHaveBeenCalledTimes(1);
  expect(request.mock.calls[0]?.[0]).toBe("/api/share/public");
  cleanup();
  client.clear();
  spy.mockRestore();
});
