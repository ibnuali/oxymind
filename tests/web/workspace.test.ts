import { it, expect, vi } from "vitest";
import { QueryClient, MutationObserver } from "@tanstack/react-query";
import {
  WorkspaceSelection,
  flattenMapPages,
  readWorkspaceParams,
  writeWorkspaceParams,
  confirmMetadataDelete,
} from "../../src/features/workspace/workspaceSelection";
import {
  mapsQueryOptions,
  invalidateWorkspace,
  bulkMutationOptions,
  resetWorkspacePagination,
} from "../../src/lib/queries";
import type { MapPage } from "../../shared/workspace";
const map = (id: string) => ({
  id,
  title: id,
  folderId: null,
  tags: [],
  starred: false,
  version: 1,
  createdAt: 1,
  updatedAt: 1,
  lastOpenedAt: 1,
  trashedAt: null,
  thumbnailUrl: null,
});
it("deduplicates live pages in server order and caps selection to fifty loaded IDs", () => {
  const maps = flattenMapPages([
    { maps: [map("a"), map("b")], nextCursor: "c" },
    { maps: [map("b"), map("c")], nextCursor: null },
  ]);
  expect(maps.map((m) => m.id)).toEqual(["a", "b", "c"]);
  const s = new WorkspaceSelection();
  for (let i = 0; i < 60; i++) s.toggle(String(i));
  expect(s.selected.size).toBe(50);
  s.toggle("0");
  s.toggle("59");
  expect(s.selected.size).toBe(50);
  expect(s.selected.has("59")).toBe(true);
  s.clear();
  expect(s.selected.size).toBe(0);
  s.selectLoaded(maps.map((m) => m.id));
  expect([...s.selected]).toEqual(["a", "b", "c"]);
  s.resetFor("new filter");
  expect(s.selected.size).toBe(0);
  s.toggle("a");
  s.resetFor("new filter");
  expect(s.selected.has("a")).toBe(true);
});
it("URL roundtrip preserves combined filters/search/sort and resets cursors", () => {
  const params = new URLSearchParams(
    "folderId=f&tagId=b&tagId=a&q=%25_&sort=title&cursor=old",
  );
  const state = readWorkspaceParams(params);
  expect(state).toEqual({
    folderId: "f",
    tagIds: ["a", "b"],
    q: "%_",
    sort: "title",
  });
  const updated = writeWorkspaceParams(params, {
    folderId: "unfiled",
    tagIds: ["a"],
    q: "new",
    sort: "created",
  });
  expect(updated.has("cursor")).toBe(false);
  expect(readWorkspaceParams(new URLSearchParams(updated.toString()))).toEqual({
    folderId: "unfiled",
    tagIds: ["a"],
    q: "new",
    sort: "created",
  });
});
it("query keys separate every filter, pagination appends and invalidation preserves data on failure", async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const input = { filter: "all", sort: "recent", q: "" } as const;
  const options = mapsQueryOptions(input);
  expect(options.queryKey).not.toEqual(
    mapsQueryOptions({ ...input, folderId: "f" }).queryKey,
  );
  expect(options.queryKey).not.toEqual(
    mapsQueryOptions({ ...input, tagIds: ["a"] }).queryKey,
  );
  expect(options.queryKey).toEqual(
    mapsQueryOptions({ ...input, tagIds: [] }).queryKey,
  );
  const page: MapPage = { maps: [map("a")], nextCursor: "next" };
  let calls = 0;
  await client.fetchInfiniteQuery({
    ...options,
    queryFn: async ({ pageParam }) => {
      calls++;
      return pageParam
        ? { maps: [map("a"), map("b")], nextCursor: null }
        : page;
    },
  });
  // Simulate real infinite observer fetch using the production next-page selector.
  const next = options.getNextPageParam(page, [page], undefined, [undefined]);
  expect(next).toBe("next");
  const observer = new (
    await import("@tanstack/react-query")
  ).InfiniteQueryObserver(client, {
    ...options,
    queryFn: async ({ pageParam }) => {
      calls++;
      return pageParam
        ? { maps: [map("a"), map("b")], nextCursor: null }
        : page;
    },
  });
  const result = await observer.fetchNextPage();
  expect(flattenMapPages(result.data!.pages).map((m) => m.id)).toEqual([
    "a",
    "b",
  ]);
  expect(calls).toBe(2);
  client.setQueryData(["map", "a"], { id: "a" });
  await invalidateWorkspace(client, ["a"]);
  expect(client.getQueryState(options.queryKey)?.isInvalidated).toBe(true);
  expect(client.getQueryState(["map", "a"])?.isInvalidated).toBe(true);
  const before = client.getQueryData(options.queryKey);
  vi.stubGlobal(
    "fetch",
    async () =>
      new Response(
        JSON.stringify({
          error: { code: "BULK_CONFLICT", message: "bulk conflict" },
        }),
        { status: 409, headers: { "content-type": "application/json" } },
      ),
  );
  const mutation = new MutationObserver(client, bulkMutationOptions(client));
  const selection = new WorkspaceSelection();
  selection.toggle("a");
  try {
    await expect(
      mutation.mutate({ ids: ["a"], action: { type: "trash" } }),
    ).rejects.toThrow("bulk conflict");
    expect([...selection.selected]).toEqual(["a"]);
  } finally {
    vi.unstubAllGlobals();
  }
  expect(client.getQueryData(options.queryKey)).toBe(before);
  resetWorkspacePagination(client, options.queryKey);
  expect(client.getQueryData(options.queryKey)).toBeUndefined();
  const restarted = await client.fetchInfiniteQuery({
    ...options,
    queryFn: async ({ pageParam }) => {
      expect(pageParam).toBeUndefined();
      return page;
    },
  });
  expect(restarted.pages).toHaveLength(1);
  client.clear();
});
it("cancel metadata deletion never calls delete", async () => {
  let deletes = 0;
  expect(
    await confirmMetadataDelete(
      "folder",
      () => false,
      async () => {
        deletes++;
      },
    ),
  ).toBe(false);
  expect(deletes).toBe(0);
  expect(
    await confirmMetadataDelete(
      "tag",
      () => true,
      async () => {
        deletes++;
      },
    ),
  ).toBe(true);
  expect(deletes).toBe(1);
});
