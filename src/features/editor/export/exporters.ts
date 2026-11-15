import type { Doc, Sheet, Topic } from "@shared/doc";
import type { Theme } from "@shared/themes";
import { buildSheetSvg, escapeXml } from "./toSvg";

export type ExportFormat = "png" | "svg" | "markdown" | "json" | "print";

export function safeFilename(value: string): string {
  const cleaned = value
    .trim()
    .replace(/[^\w\s.-]+/g, "")
    .replace(/\s+/g, "-")
    .slice(0, 60);
  return cleaned || "untitled-map";
}

function download(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export async function svgToPngBlob(
  svg: string,
  width: number,
  height: number,
  scale = 2,
): Promise<Blob> {
  const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);

  try {
    const image = new Image();
    image.src = url;
    await image.decode();

    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas is not available");

    context.scale(scale, scale);
    context.drawImage(image, 0, 0);

    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (png) => {
          if (png) resolve(png);
          else reject(new Error("Could not encode PNG"));
        },
        "image/png",
        1,
      );
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function exportSvg(
  doc: Doc,
  sheet: Sheet,
  theme: Theme,
): Promise<void> {
  const { svg } = await buildSheetSvg(doc, sheet, theme);
  download(
    new Blob([svg], { type: "image/svg+xml;charset=utf-8" }),
    `${safeFilename(doc.title)}.svg`,
  );
}

export async function exportPng(
  doc: Doc,
  sheet: Sheet,
  theme: Theme,
): Promise<void> {
  const { svg, width, height } = await buildSheetSvg(doc, sheet, theme);
  const png = await svgToPngBlob(svg, width, height, 2);
  download(png, `${safeFilename(doc.title)}.png`);
}

function markerText(topic: Topic): string[] {
  return (topic.markers ?? []).map((marker) =>
    marker.group === "task"
      ? `Task ${marker.value}%`
      : `${marker.group[0]?.toUpperCase()}${marker.group.slice(1)}: ${marker.value}`,
  );
}

function topicLines(topic: Topic, depth: number): string[] {
  const indent = "  ".repeat(depth);
  const pieces: string[] = [];
  const markerBits = markerText(topic);
  const suffix = [
    topic.sticker ? topic.sticker : "",
    ...markerBits.map((marker) => `[${marker}]`),
  ]
    .filter(Boolean)
    .join(" ");

  pieces.push(
    `${indent}- ${topic.text || "Untitled"}${suffix ? ` ${suffix}` : ""}`,
  );

  if (topic.note) {
    pieces.push(`${indent}  > ${topic.note.replace(/\n/g, "\n  > ")}`);
  }
  if (topic.link) {
    pieces.push(`${indent}  - Link: ${topic.link}`);
  }

  for (const child of topic.children) {
    pieces.push(...topicLines(child, depth + 1));
  }

  return pieces;
}

export function sheetToMarkdown(doc: Doc, sheet: Sheet): string {
  const lines: string[] = [`# ${doc.title}`, ""];

  if (doc.sheets.length > 1) {
    lines.push(`## ${sheet.title}`, "");
  }

  lines.push(...topicLines(sheet.root, 0), "");

  if (sheet.relationships.length > 0) {
    lines.push("## Relationships", "");
    for (const relationship of sheet.relationships) {
      lines.push(
        `- ${relationship.label ?? "Relationship"}: ${relationship.fromTopicId} → ${relationship.toTopicId}`,
      );
    }
    lines.push("");
  }

  if (sheet.summaries.length > 0) {
    lines.push("## Summaries", "");
    for (const summary of sheet.summaries) {
      lines.push(`- ${summary.text}: ${summary.childIds.join(", ")}`);
    }
    lines.push("");
  }

  return lines.join("\n");
}

export function exportMarkdown(doc: Doc, sheet: Sheet): void {
  download(
    new Blob([sheetToMarkdown(doc, sheet)], {
      type: "text/markdown;charset=utf-8",
    }),
    `${safeFilename(doc.title)}.md`,
  );
}

export function exportJson(doc: Doc): void {
  download(
    new Blob([JSON.stringify(doc, null, 2)], {
      type: "application/json;charset=utf-8",
    }),
    `${safeFilename(typeof doc?.title === "string" ? doc.title : "legacy-map")}.json`,
  );
}

export async function printSheet(
  doc: Doc,
  sheet: Sheet,
  theme: Theme,
): Promise<void> {
  const { svg } = await buildSheetSvg(doc, sheet, theme);
  const frame = document.createElement("iframe");
  frame.style.position = "fixed";
  frame.style.right = "0";
  frame.style.bottom = "0";
  frame.style.width = "0";
  frame.style.height = "0";
  frame.style.border = "0";
  document.body.appendChild(frame);

  const frameDoc = frame.contentDocument;
  if (!frameDoc) {
    frame.remove();
    throw new Error("Could not open print view");
  }

  frameDoc.open();
  frameDoc.write(
    `<!doctype html><html><head><meta charset="utf-8"><title>${escapeXml(doc.title)}</title><style>@page{margin:12mm}html,body{margin:0;padding:0;background:white}svg{width:100%;height:auto;display:block}</style></head><body>${svg}</body></html>`,
  );
  frameDoc.close();

  window.setTimeout(() => {
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
    window.setTimeout(() => frame.remove(), 30000);
  }, 250);
}

export async function buildThumbnailPng(
  doc: Doc,
  sheet: Sheet,
  theme: Theme,
): Promise<Blob> {
  const { svg, width, height } = await buildSheetSvg(doc, sheet, theme, {
    padding: 40,
    background: theme.canvas,
  });
  const scale = Math.min(2, 800 / Math.max(1, width));
  return svgToPngBlob(svg, width, height, scale);
}
