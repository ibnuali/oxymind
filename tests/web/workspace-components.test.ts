// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement as h, type ReactNode } from "react";
import {
  act,
  cleanup,
  render,
  screen,
  waitFor,
  within,
  fireEvent,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import WorkspacePage from "@/features/workspace/WorkspacePage";
import { ToastProvider } from "@/components/ToastProvider";
import type { MapSummary } from "@shared/workspace";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });
const map = (id: string): MapSummary => ({
  id,
  title: id,
  starred: true,
  version: 1,
  trashedAt: null,
  createdAt: 1,
  updatedAt: 1,
  lastOpenedAt: null,
  thumbnailUrl: null,
  folderId: null,
  tags: [],
});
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
function mount(child: ReactNode = h(WorkspacePage), route = "/starred") {
  return render(
    h(
      QueryClientProvider,
      { client },
      h(
        MemoryRouter,
        { initialEntries: [route] },
        h(ToastProvider, null, child),
      ),
    ),
  );
}
function toolbar() {
  return within(
    screen.getAllByRole("region", { name: "Selected map actions" })[0]!,
  );
}
async function menu(action: string) {
  await userEvent.click(
    screen.getAllByRole("button", { name: "Map actions" })[0]!,
  );
  // Menu items are buttons; scope by excluding the selected-actions toolbar.
  const buttons = screen.getAllByRole("button", { name: action });
  await userEvent.click(buttons[buttons.length - 1]!);
}

describe("mounted workspace selection", () => {
  it.each([
    "Remove star",
    "Move to trash",
    "Rename",
    "Restore",
    "Delete forever",
    "Move / edit tags",
  ])(
    "removes successful card target before subsequent bulk payload: %s",
    async (action) => {
      let maps = [
        map("A"),
        { ...map("B"), title: action === "Rename" ? "A B" : "B" },
      ];
      const response = deferred<Response>();
      const refresh = deferred<Response>();
      let changed = false;
      const payloads: unknown[] = [];
      vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string, init?: RequestInit) => {
          if (url.startsWith("/api/maps?"))
            return changed
              ? refresh.promise.then((r) => r.clone())
              : json({ maps, nextCursor: null });
          if (url === "/api/folders")
            return json({ folders: [{ id: "f", name: "Folder" }] });
          if (url === "/api/tags") return json({ tags: [] });
          if (url === "/api/auth/me") return json({ user: null });
          if (url === "/api/maps/bulk") {
            const body = JSON.parse(init!.body as string);
            if (
              body.ids[0] === "A" &&
              action === "Move / edit tags" &&
              !changed
            ) {
              changed = true;
              return response.promise;
            }
            payloads.push(body);
            return json({ updatedIds: body.ids });
          }
          if (url.startsWith("/api/maps/A")) {
            changed = true;
            return response.promise;
          }
          throw new Error(`Unexpected request ${url}`);
        }),
      );
      mount(
        undefined,
        action === "Restore" || action === "Delete forever"
          ? "/trash"
          : action === "Rename"
            ? "/maps?q=A"
            : "/starred",
      );
      await userEvent.click(
        await screen.findByRole("checkbox", { name: "Select A" }),
      );
      await menu(action);
      if (action === "Rename") {
        fireEvent.change(screen.getByRole("dialog").querySelector("input")!, {
          target: { value: "Outside search" },
        });
        await userEvent.click(screen.getByRole("button", { name: "Save" }));
      }
      if (action === "Delete forever")
        await userEvent.click(
          within(screen.getByRole("dialog")).getByRole("button", {
            name: "Delete forever",
          }),
        );
      if (action === "Move / edit tags")
        await userEvent.click(
          within(screen.getByRole("dialog")).getByRole("button", {
            name: "Move",
          }),
        );
      if (action === "Move to trash")
        await waitFor(() =>
          expect(
            toolbar()
              .getByRole("button", { name: "Clear selection" })
              .hasAttribute("disabled"),
          ).toBe(true),
        );
      response.resolve(
        action === "Move / edit tags"
          ? json({ updatedIds: ["A"] })
          : action === "Remove star" || action === "Rename"
            ? json({
                title: action === "Rename" ? "Outside search" : "A",
                starred: action !== "Remove star",
                updatedAt: 2,
                version: action === "Rename" ? 2 : 1,
              })
            : new Response(null, { status: 204 }),
      );
      maps = maps.filter((map) => map.id === "B");
      refresh.resolve(json({ maps, nextCursor: null }));
      await waitFor(() =>
        expect(screen.queryByRole("checkbox", { name: "Select A" })).toBeNull(),
      );
      await userEvent.click(
        screen.getByRole("checkbox", {
          name: action === "Rename" ? "Select A B" : "Select B",
        }),
      );
      await userEvent.click(
        toolbar().getByRole("button", {
          name:
            action === "Restore" || action === "Delete forever"
              ? "Restore"
              : "Move to trash",
        }),
      );
      await waitFor(() =>
        expect(payloads).toEqual([
          {
            ids: ["B"],
            action: {
              type:
                action === "Restore" || action === "Delete forever"
                  ? "restore"
                  : "trash",
            },
          },
        ]),
      );
    },
  );

  it.each(["mutation", "refetch"])(
    "preserves valid selection on failed %s",
    async (failure) => {
      let changed = false;
      const payloads: unknown[] = [];
      vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string, init?: RequestInit) => {
          if (url.startsWith("/api/maps?"))
            return changed
              ? json({ error: { message: "Refresh failed" } }, 500)
              : json({ maps: [map("A"), map("B")], nextCursor: null });
          if (url === "/api/folders") return json({ folders: [] });
          if (url === "/api/tags") return json({ tags: [] });
          if (url === "/api/auth/me") return json({ user: null });
          if (url === "/api/maps/bulk") {
            payloads.push(JSON.parse(init!.body as string));
            return json({ updatedIds: ["A", "B"] });
          }
          if (url === "/api/maps/A") {
            changed = failure === "refetch";
            return json({ error: { message: "Mutation failed" } }, 409);
          }
          throw new Error(`Unexpected request ${url}`);
        }),
      );
      mount();
      await userEvent.click(
        await screen.findByRole("checkbox", { name: "Select A" }),
      );
      await menu("Remove star");
      await screen.findByText("Mutation failed");
      if (failure === "refetch") {
        await client.invalidateQueries({ queryKey: ["maps"] });
        await screen.findByText("Could not refresh maps.");
      }
      expect(
        (screen.getByRole("checkbox", { name: "Select A" }) as HTMLInputElement)
          .checked,
      ).toBe(true);
      await userEvent.click(screen.getByRole("checkbox", { name: "Select B" }));
      await userEvent.click(
        toolbar().getByRole("button", { name: "Move to trash" }),
      );
      await waitFor(() =>
        expect(payloads).toEqual([
          { ids: ["A", "B"], action: { type: "trash" } },
        ]),
      );
    },
  );

  it("drops only the successful mutation target even when its refetch fails", async () => {
    const refresh = deferred<Response>();
    let changed = false;
    const payloads: unknown[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url.startsWith("/api/maps?"))
          return changed
            ? refresh.promise.then((r) => r.clone())
            : json({ maps: [map("A"), map("B")], nextCursor: null });
        if (url === "/api/folders") return json({ folders: [] });
        if (url === "/api/tags") return json({ tags: [] });
        if (url === "/api/auth/me") return json({ user: null });
        if (url === "/api/maps/A") {
          changed = true;
          return json({ title: "A", starred: false, version: 1, updatedAt: 2 });
        }
        if (url === "/api/maps/bulk") {
          const body = JSON.parse(init!.body as string);
          payloads.push(body);
          return json({ updatedIds: body.ids });
        }
        throw new Error(`Unexpected request ${url}`);
      }),
    );
    mount();
    await userEvent.click(
      await screen.findByRole("checkbox", { name: "Select A" }),
    );
    await userEvent.click(screen.getByRole("checkbox", { name: "Select B" }));
    await menu("Remove star");
    await waitFor(() =>
      expect(toolbar().getByRole("status").textContent).toBe(
        "1 selected (maximum 50)",
      ),
    );
    expect(
      (screen.getByRole("checkbox", { name: "Select B" }) as HTMLInputElement)
        .checked,
    ).toBe(true);
    const trash = toolbar().getByRole("button", { name: "Move to trash" });
    expect((trash as HTMLButtonElement).disabled).toBe(true);
    await userEvent.click(trash);
    expect(payloads).toEqual([]);
    refresh.resolve(json({ error: { message: "Refresh failed" } }, 500));
    await screen.findByText("Could not refresh maps.");
    expect(
      (screen.getByRole("checkbox", { name: "Select A" }) as HTMLInputElement)
        .checked,
    ).toBe(false);
    await userEvent.click(
      toolbar().getByRole("button", { name: "Move to trash" }),
    );
    await waitFor(() =>
      expect(payloads).toEqual([{ ids: ["B"], action: { type: "trash" } }]),
    );
  });

  it("reconciles a successful list refresh while retaining still-visible selections", async () => {
    let maps = [map("A"), map("B")];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.startsWith("/api/maps?"))
          return json({ maps, nextCursor: null });
        if (url === "/api/folders") return json({ folders: [] });
        if (url === "/api/tags") return json({ tags: [] });
        return json({ user: null });
      }),
    );
    mount();
    await userEvent.click(
      await screen.findByRole("checkbox", { name: "Select A" }),
    );
    await userEvent.click(screen.getByRole("checkbox", { name: "Select B" }));
    maps = [map("B")];
    await client.invalidateQueries({ queryKey: ["maps"] });
    await waitFor(() =>
      expect(toolbar().getByRole("status").textContent).toBe(
        "1 selected (maximum 50)",
      ),
    );
    expect(
      (screen.getByRole("checkbox", { name: "Select B" }) as HTMLInputElement)
        .checked,
    ).toBe(true);
  });
});


it("blocks Load more during trash and its refresh, then paginates the refreshed list", async () => {
  const mutation = deferred<Response>(),
    refresh = deferred<Response>();
  let changed = false,
    refreshStarted = false,
    pageRequests = 0;
  vi.stubGlobal("fetch", async (url: string) => {
    if (url.startsWith("/api/maps?")) {
      if (new URL(url, "http://localhost").searchParams.has("cursor")) {
        pageRequests++;
        return json({ maps: [map("C")], nextCursor: null });
      }
      if (changed) {
        refreshStarted = true;
        return refresh.promise;
      }
      return json({ maps: [map("A"), map("B")], nextCursor: "next" });
    }
    if (url === "/api/maps/A") {
      changed = true;
      return mutation.promise;
    }
    if (url === "/api/folders") return json({ folders: [] });
    if (url === "/api/tags") return json({ tags: [] });
    if (url === "/api/auth/me") return json({ user: null });
    throw Error(url);
  });
  mount();
  await userEvent.click(
    await screen.findByRole("checkbox", { name: "Select A" }),
  );
  await userEvent.click(screen.getByRole("checkbox", { name: "Select B" }));
  await menu("Move to trash");
  const more = screen.getByRole("button", {
    name: "Load more",
  }) as HTMLButtonElement;
  expect(more.disabled).toBe(true);
  await userEvent.click(more);
  expect(pageRequests).toBe(0);
  await act(async () => mutation.resolve(new Response(null, { status: 204 })));
  await waitFor(() => expect(refreshStarted).toBe(true));
  expect(more.disabled).toBe(true);
  await userEvent.click(more);
  expect(pageRequests).toBe(0);
  await act(async () =>
    refresh.resolve(json({ maps: [map("B")], nextCursor: "fresh" })),
  );
  await waitFor(() =>
    expect(screen.queryByRole("checkbox", { name: "Select A" })).toBeNull(),
  );
  expect(
    (screen.getByRole("checkbox", { name: "Select B" }) as HTMLInputElement)
      .checked,
  ).toBe(true);
  await waitFor(() => expect(more.disabled).toBe(false));
  await userEvent.click(more);
  await screen.findByRole("checkbox", { name: "Select C" });
  expect(pageRequests).toBe(1);
  expect(screen.queryByRole("checkbox", { name: "Select A" })).toBeNull();
});
