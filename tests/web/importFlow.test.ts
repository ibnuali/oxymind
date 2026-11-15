import { it, expect } from "vitest";
import {
  prepareImport,
  ImportFlow,
} from "../../src/features/workspace/importFlow";
import { richDoc } from "../fixtures/documents";
function file(name: string, text: string, size?: number): File {
  return {
    name,
    size: size ?? new TextEncoder().encode(text).length,
    text: async () => text,
  } as File;
}
it("rejects oversized files and unsupported extensions before reading", async () => {
  let reads = 0;
  const unread = {
    name: "large.json",
    size: 5000001,
    text: async () => {
      reads++;
      return "{}";
    },
  } as File;
  await expect(prepareImport(unread)).rejects.toThrow();
  expect(reads).toBe(0);
  await expect(
    prepareImport({ ...unread, name: "map.xmind", size: 10 }),
  ).rejects.toThrow();
  expect(reads).toBe(0);
});
it("accepts exact file limit and displays stripped image warning in preview state", async () => {
  const d = richDoc();
  d.sheets[0]!.root.image = { key: "key", width: 1, height: 1 };
  const flow = new ImportFlow(async () => ({
    map: { id: "new" },
    warnings: [],
  }));
  await flow.select(file("Map.JSON", JSON.stringify(d), 5000000));
  expect(flow.getSnapshot().preview?.warnings[0]!.code).toBe("IMAGES_REMOVED");
  expect(flow.getSnapshot().preview?.doc.sheets[0]!.root.image).toBeUndefined();
});
it("failure preserves preview and active document; retry is manual", async () => {
  let requests = 0;
  const flow = new ImportFlow(async () => {
    requests++;
    throw new Error("timeout");
  });
  await flow.select(file("outline.md", "# Root\n- Child"));
  const preview = flow.getSnapshot().preview;
  expect(await flow.submit()).toBeNull();
  expect(requests).toBe(1);
  expect(flow.getSnapshot().preview).toBe(preview);
  expect(flow.getSnapshot().error).toMatch(/workspace/i);
  expect(preview!.doc.title).toBe("Root");
});
it("cancel never submits and ignores an obsolete file read", async () => {
  let requests = 0,
    resolve!: (s: string) => void;
  const flow = new ImportFlow(async () => {
    requests++;
    return { map: { id: "new" }, warnings: [] };
  });
  const reading = flow.select({
    name: "a.md",
    size: 10,
    text: () => new Promise<string>((r) => (resolve = r)),
  } as File);
  flow.cancel();
  resolve("# Root");
  await reading;
  expect(flow.getSnapshot().preview).toBeNull();
  expect(await flow.submit()).toBeNull();
  expect(requests).toBe(0);
});
it("two pending submits create exactly one request and prevent close/reselect during it", async () => {
  let requests = 0,
    resolve!: (v: any) => void;
  const flow = new ImportFlow(() => {
    requests++;
    return new Promise((r) => (resolve = r));
  });
  await flow.select(file("x.md", "# Root"));
  const first = flow.submit();
  expect(await flow.submit()).toBeNull();
  expect(flow.cancel()).toBe(false);
  await flow.select(file("y.md", "# Different"));
  expect(flow.getSnapshot().preview!.doc.title).toBe("Root");
  expect(requests).toBe(1);
  resolve({ map: { id: "new" }, warnings: [] });
  expect((await first)!.map.id).toBe("new");
  expect(flow.getSnapshot().pending).toBe(false);
});
it("reports readable line errors and clears old preview on invalid selection", async () => {
  const flow = new ImportFlow(async () => ({
    map: { id: "new" },
    warnings: [],
  }));
  await flow.select(file("ok.md", "# OK"));
  await flow.select(file("bad.md", "# Root\n   - Bad"));
  expect(flow.getSnapshot().preview).toBeNull();
  expect(flow.getSnapshot().error).toMatch(/line.*2/i);
});
