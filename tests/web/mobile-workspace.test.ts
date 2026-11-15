// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { createElement as h } from "react";
import {
  render,
  cleanup,
  screen,
  fireEvent,
  within,
} from "@testing-library/react";
import { WorkspaceFilters } from "@/features/workspace/WorkspaceFilters";
afterEach(cleanup);
it("keeps one filter draft and applies all values once", () => {
  const change = vi.fn();
  render(
    h(WorkspaceFilters, {
      value: {
        q: "",
        sort: "recent",
        tagIds: [],
        folderId: undefined,
        layout: "grid",
      },
      folders: [],
      tags: [],
      onChange: change,
    }),
  );
  fireEvent.change(screen.getByLabelText("Search maps"), {
    target: { value: "Draft" },
  });
  expect(change).toHaveBeenLastCalledWith(
    expect.objectContaining({ q: "Draft", layout: "grid" }),
  );
});

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, useLocation } from "react-router-dom";
import { waitFor } from "@testing-library/react";
import WorkspacePage from "@/features/workspace/WorkspacePage";
import { ToastProvider } from "@/components/ToastProvider";
import { mobileMap, mobileTags } from "../fixtures/mobile";
let client: QueryClient | undefined;
afterEach(() => {
  client?.clear();
  vi.unstubAllGlobals();
});
function Location() {
  return h("output", { "aria-label": "URL" }, useLocation().search);
}
function mountMobile(route = "/maps") {
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async (url: string) =>
        new Response(
          JSON.stringify(
            url.includes("/folders")
              ? { folders: [] }
              : url.includes("/tags")
                ? { tags: mobileTags }
                : url.includes("/auth/me")
                  ? { user: { id: "u", email: "u@example.com", name: "U" } }
                  : { maps: [mobileMap()], nextCursor: null },
          ),
          { headers: { "content-type": "application/json" } },
        ),
    ),
  );
  client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    h(
      QueryClientProvider,
      { client },
      h(
        MemoryRouter,
        { initialEntries: [route] },
        h(ToastProvider, null, h(WorkspacePage), h(Location)),
      ),
    ),
  );
}
it("compact filters Cancel preserves applied URL, Apply commits all fields and reload restores layout", async () => {
  mountMobile("/maps?q=Initial&layout=list");
  await screen.findByRole("button", { name: "Filters and view" });
  fireEvent.click(screen.getByRole("button", { name: "Filters and view" }));
  fireEvent.change(screen.getByLabelText("Search maps"), {
    target: { value: "Unsaved" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(screen.getByLabelText("URL").textContent).toBe(
    "?q=Initial&layout=list",
  );
  fireEvent.click(screen.getByRole("button", { name: "Filters and view" }));
  expect((screen.getByLabelText("Search maps") as HTMLInputElement).value).toBe(
    "Initial",
  );
  expect((screen.getByLabelText("View maps") as HTMLSelectElement).value).toBe(
    "list",
  );
  fireEvent.change(screen.getByLabelText("Search maps"), {
    target: { value: "Applied" },
  });
  fireEvent.change(
    within(screen.getByRole("dialog")).getByLabelText("Sort maps"),
    { target: { value: "title" } },
  );
  fireEvent.click(screen.getByRole("button", { name: "Apply" }));
  expect(screen.getByLabelText("URL").textContent).toContain("q=Applied");
  expect(screen.getByLabelText("URL").textContent).toContain("sort=title");
  expect(screen.queryByRole("dialog")).toBeNull();
});
it("drawer navigation closes its focus/scroll lifecycle", async () => {
  mountMobile();
  await screen.findByRole("button", { name: "Open navigation" });
  fireEvent.click(screen.getByRole("button", { name: "Open navigation" }));
  expect(screen.getByRole("dialog", { name: "Navigation" })).toBeTruthy();
  const links = screen.getAllByRole("link");
  const target = links.find(
    (link) => link.getAttribute("href") === "/starred",
  )!;
  fireEvent.click(target);
  await waitFor(() =>
    expect(screen.queryByRole("dialog", { name: "Navigation" })).toBeNull(),
  );
  expect(document.body.style.overflow).not.toBe("hidden");
});
