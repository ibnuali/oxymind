import { it, expect } from "vitest";
import { applyMapUpdate } from "../../src/lib/queries";
import { richDoc } from "../fixtures/documents";
import type { MapDetail } from "../../src/lib/api";
it("keeps cached rename title/doc/version consistent and ignores an obsolete response", () => {
  const map = {
    id: "m",
    title: "old",
    doc: richDoc(),
    version: 1,
    starred: false,
    updatedAt: 1,
  } as MapDetail;
  const renamed = applyMapUpdate(
    map,
    { title: "new", version: 2, starred: false, updatedAt: 2 },
    { title: "new", baseVersion: 1 },
  );
  expect(renamed!.doc.title).toBe("new");
  expect(renamed!.doc.sheets[0]!.title).toBe("new");
  expect(renamed!.version).toBe(2);
  expect(
    applyMapUpdate(
      renamed!,
      { title: "old", version: 1, starred: false, updatedAt: 1 },
      { starred: false },
    ),
  ).toBe(renamed);
});
it("never promotes a stale cached document to the version of a later rename or star response", () => {
  const map = {
    id: "m",
    title: "old",
    doc: richDoc(),
    version: 1,
    starred: false,
    updatedAt: 1,
  } as MapDetail;
  expect(
    applyMapUpdate(
      map,
      { title: "new", version: 3, starred: false, updatedAt: 3 },
      { title: "new", baseVersion: 2 },
    ),
  ).toBeUndefined();
  const starred = applyMapUpdate(
    map,
    { title: "newer", version: 2, starred: true, updatedAt: 3 },
    { starred: true },
  );
  expect(starred!.version).toBe(1);
  expect(starred!.doc).toBe(map.doc);
});
