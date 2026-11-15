// Runnable local D1/R2 + production API/query/controller smoke. This does not drive a browser.
import { it, expect, vi } from "vitest";
import {
  QueryClient,
  InfiniteQueryObserver,
  MutationObserver,
} from "@tanstack/react-query";
import { worker } from "../helpers/worker";
import { insertMapStatement } from "../../server/lib/maps";
import { createDocFromTemplate } from "../../shared/templates";
import { api } from "../../src/lib/api";
import { mapsQueryOptions, bulkMutationOptions } from "../../src/lib/queries";
import {
  WorkspaceSelection,
  flattenMapPages,
  readWorkspaceParams,
  writeWorkspaceParams,
  confirmMetadataDelete,
} from "../../src/features/workspace/workspaceSelection";
it("205 maps, combined filters/search/sort, bulk50, delete preservation, URL reload and owner isolation", async () => {
  const w = await worker(),
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  let owner = "alice";
  vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
    const url = new URL(input, "http://localhost");
    return w.request(
      url.pathname.replace(/^\/api/, "") + url.search,
      init?.method ?? "GET",
      init?.body ? JSON.parse(String(init.body)) : undefined,
      owner,
    );
  });
  try {
    const ids = Array.from(
      { length: 205 },
      (_, i) => `smoke-${String(i).padStart(3, "0")}`,
    );
    await w.env.DB.batch(
      ids.map((id) =>
        insertMapStatement(w.env.DB, {
          id,
          ownerId: "alice",
          doc: createDocFromTemplate("blank", id, "Project %_ café"),
          now: 123,
        }),
      ),
    );
    await api.folders.create("Projects");
    await api.tags.create("Planning");
    await api.tags.create("Team");
    const folder = (await api.folders.list()).folders[0],
      tags = (await api.tags.list()).tags;
    const input = { filter: "all", sort: "title" } as const;
    const observer = new InfiniteQueryObserver(client, mapsQueryOptions(input));
    await observer.refetch();
    while (observer.getCurrentResult().hasNextPage)
      await observer.fetchNextPage();
    const loaded = flattenMapPages(observer.getCurrentResult().data!.pages);
    expect(loaded).toHaveLength(205);
    expect(new Set(loaded.map((m) => m.id)).size).toBe(205);
    expect(JSON.stringify(loaded)).not.toContain('"doc":');
    const selection = new WorkspaceSelection();
    selection.selectLoaded(loaded.map((m) => m.id));
    expect(selection.selected.size).toBe(50);
    const selected = [...selection.selected],
      mutation = new MutationObserver(client, bulkMutationOptions(client));
    for (const action of [
      { type: "move", folderId: folder.id },
      { type: "add-tags", tagIds: tags.map((t) => t.id) },
      { type: "star", starred: true },
    ] as const) {
      const result = await mutation.mutate({
        ids: selected,
        action: {
          ...action,
          ...("tagIds" in action ? { tagIds: [...action.tagIds] } : {}),
        },
      });
      expect(result.updatedIds).toHaveLength(50);
    }
    let params = writeWorkspaceParams(new URLSearchParams("cursor=stale"), {
      q: "%_",
      folderId: folder.id,
      tagIds: tags.map((t) => t.id),
      sort: "created",
    });
    const reloaded = readWorkspaceParams(
      new URLSearchParams(params.toString()),
    );
    expect(params.has("cursor")).toBe(false);
    const filtered = await api.maps.list({ filter: "starred", ...reloaded });
    expect(filtered.maps).toHaveLength(50);
    expect(filtered.nextCursor).toBe(null);
    expect(
      filtered.maps.every(
        (m) =>
          m.folderId === folder.id && m.tags.length === 2 && m.version === 1,
      ),
    ).toBe(true);
    const original = (await api.maps.get(selected[0])).map;
    await api.maps.update(original.id, {
      doc: { ...original.doc, title: "Edited" },
      baseVersion: 1,
    });
    const checkpoint = (await api.maps.versions(original.id)).versions[0];
    const restored = (
      await api.maps.restoreVersion(original.id, checkpoint.id, {
        baseVersion: 2,
      })
    ).map;
    expect(restored.version).toBe(3);
    expect(restored.doc).toEqual(original.doc);
    expect(restored.folderId).toBe(folder.id);
    expect(restored.tags).toEqual(tags);
    expect(restored.starred).toBe(true);
    const shared = await api.maps.share(selected[0]);
    expect(shared.token).toBeTruthy();
    expect(
      (await api.maps.list({ filter: "shared", ...reloaded })).maps.map(
        (m) => m.id,
      ),
    ).toEqual([selected[0]]);
    selection.resetFor(params.toString());
    expect(selection.selected.size).toBe(0);
    owner = "bob";
    expect((await api.folders.list()).folders).toEqual([]);
    expect((await api.tags.list()).tags).toEqual([]);
    expect((await api.maps.list({ filter: "all", ...reloaded })).maps).toEqual(
      [],
    );
    await expect(
      api.maps.bulk({
        ids: selected,
        action: { type: "move", folderId: null },
      }),
    ).rejects.toMatchObject({ status: 404 });
    await expect(api.folders.rename(folder.id, "stolen")).rejects.toMatchObject(
      { status: 404 },
    );
    owner = "alice";
    const before = (await api.maps.get(selected[0])).map;
    expect(
      await confirmMetadataDelete(
        "folder",
        () => false,
        () => api.folders.delete(folder.id),
      ),
    ).toBe(false);
    expect((await api.folders.list()).folders).toHaveLength(1);
    expect(
      await confirmMetadataDelete(
        "folder",
        () => true,
        () => api.folders.delete(folder.id),
      ),
    ).toBe(true);
    await api.tags.delete(tags[0].id);
    const after = (await api.maps.get(selected[0])).map;
    expect(after.doc).toEqual(before.doc);
    expect(after.version).toBe(before.version);
    expect(after.folderId).toBe(null);
    expect(after.tags).toHaveLength(1);
    expect(
      (
        await w.env.DB.prepare("SELECT count(*) n FROM maps WHERE owner_id=?")
          .bind("alice")
          .first<any>()
      ).n,
    ).toBe(205);
    await mutation.mutate({ ids: selected, action: { type: "trash" } });
    expect(
      (await api.maps.list({ filter: "trash", sort: "recent" })).maps,
    ).toHaveLength(50);
    await mutation.mutate({ ids: selected, action: { type: "restore" } });
    params = writeWorkspaceParams(params, {
      q: "",
      folderId: "unfiled",
      tagIds: [],
      sort: "recent",
    });
    expect(readWorkspaceParams(params).folderId).toBe("unfiled");
    const page100 = await api.maps.list({
      filter: "all",
      sort: "title",
      limit: 100,
    });
    expect(page100.maps).toHaveLength(100);
    expect(page100.nextCursor).toBeTruthy();
    const imported = (await api.maps.import({ doc: after.doc })).map;
    expect(imported.folderId).toBe(null);
    expect(imported.tags).toEqual([]);
    expect(imported.version).toBe(1);
  } finally {
    client.clear();
    vi.unstubAllGlobals();
    await w.close();
  }
}, 30000);
