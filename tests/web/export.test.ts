import { describe, expect, it } from "vitest";
import { createTopic, type Doc, type Sheet, type Topic } from "@shared/doc";
import { buildBoundaryGeometry } from "@shared/geometry";
import { computeLayout, type Size } from "@shared/layout";
import { getTheme } from "@shared/themes";
import { walk } from "@shared/tree";
import { buildSheetSvg } from "@/features/editor/export/toSvg";
import { sheetToMarkdown } from "@/features/editor/export/exporters";

function node(id: string, children: Topic[] = []): Topic {
  return createTopic(id, { id }, children);
}

function makeSheet(root: Topic): Sheet {
  return {
    id: "sheet",
    title: "Plan",
    layout: "unbalanced",
    root,
    relationships: [],
    summaries: [],
    boundaries: [],
  };
}

function makeDoc(sheet: Sheet): Doc {
  return {
    schemaVersion: 1,
    id: "doc",
    title: "My Plan",
    themeId: "violet",
    sheets: [sheet],
  };
}

function sizesFor(root: Topic): Map<string, Size> {
  const sizes = new Map<string, Size>();
  walk(root, (topic, depth) => {
    sizes.set(topic.id, depth === 0 ? { w: 160, h: 40 } : { w: 100, h: 30 });
  });
  return sizes;
}

describe("buildBoundaryGeometry", () => {
  it("wraps the topic subtree", () => {
    const root = node("root", [node("a", [node("a1"), node("a2")]), node("b")]);
    const sheet = makeSheet(root);
    sheet.boundaries = [{ id: "bound", topicId: "a", label: "Phase" }];
    const layout = computeLayout(sheet, sizesFor(root));
    const boundaries = buildBoundaryGeometry(sheet, layout);

    expect(boundaries).toHaveLength(1);
    const boundary = boundaries[0]!;
    const child = layout.nodes.get("a1")!;

    expect(boundary.label).toBe("Phase");
    expect(boundary.x).toBeLessThan(child.x);
    expect(boundary.y).toBeLessThan(child.y);
    expect(boundary.w).toBeGreaterThan(100);
    expect(boundary.h).toBeGreaterThan(60);
  });
});

describe("markdown export", () => {
  it("renders the outline, notes, links, and markers", () => {
    const root = node("root", [node("a"), node("b")]);
    root.children[0]!.note = "Some context";
    root.children[0]!.link = "https://example.com";
    root.children[0]!.markers = [{ group: "priority", value: "1" }];
    const sheet = makeSheet(root);
    const markdown = sheetToMarkdown(makeDoc(sheet), sheet);

    expect(markdown).toContain("# My Plan");
    expect(markdown).toContain("- a [Priority: 1]");
    expect(markdown).toContain("> Some context");
    expect(markdown).toContain("Link: https://example.com");
    expect(markdown).toContain("- b");
  });
});

describe("SVG export", () => {
  it("builds a standalone SVG containing the topics", async () => {
    const root = node("root", [node("a"), node("b")]);
    const sheet = makeSheet(root);
    const { svg, width, height } = await buildSheetSvg(
      makeDoc(sheet),
      sheet,
      getTheme("violet"),
    );

    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg).toContain("root");
    expect(svg).toContain("a");
    expect(width).toBeGreaterThan(200);
    expect(height).toBeGreaterThan(100);
  });
});

it("downloads the original malformed legacy JSON even when its title is missing", async () => {
  const { exportJson } = await import("@/features/editor/export/exporters");
  const original = {
    schemaVersion: 1,
    sheets: [],
    privateNote: "Preserve this",
  };
  let downloaded: Blob | undefined;
  let clicked = false;
  const oldDocument = globalThis.document,
    oldWindow = globalThis.window;
  const create = URL.createObjectURL,
    revoke = URL.revokeObjectURL;
  URL.createObjectURL = (blob: Blob) => {
    downloaded = blob;
    return "blob:local";
  };
  URL.revokeObjectURL = () => {};
  const anchor = {
    href: "",
    download: "",
    click: () => {
      clicked = true;
    },
    remove: () => {},
  };
  Object.assign(globalThis, {
    document: { createElement: () => anchor, body: { appendChild: () => {} } },
    window: { setTimeout: () => 0 },
  });
  try {
    exportJson(original as unknown as Doc);
    expect(clicked).toBe(true);
    expect(JSON.parse(await downloaded!.text())).toEqual(original);
    expect(anchor.download).toMatch(/\.json$/);
  } finally {
    URL.createObjectURL = create;
    URL.revokeObjectURL = revoke;
    Object.assign(globalThis, { document: oldDocument, window: oldWindow });
  }
});
