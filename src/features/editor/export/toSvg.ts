import type { Doc, Sheet, Topic } from "@shared/doc";
import {
  buildBoundaryGeometry,
  buildConnectorGroups,
  buildRelationshipGeometry,
  buildSummaryGeometry,
} from "@shared/geometry";
import { computeLayout } from "@shared/layout";
import type { Theme } from "@shared/themes";

const FONT_STACK = `'Inter Variable', Inter, ui-sans-serif, system-ui, sans-serif`;
const PADDING = 64;

const measureCanvas =
  typeof document !== "undefined" ? document.createElement("canvas") : null;
const measureContext = measureCanvas?.getContext("2d") ?? null;
const imageCache = new Map<string, string | null>();

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function wrapText(text: string, maxWidth: number, font: string): string[] {
  if (!measureContext) return text.split("\n");

  measureContext.font = font;
  const lines: string[] = [];

  for (const paragraph of text.split("\n")) {
    if (!paragraph.trim()) {
      lines.push("");
      continue;
    }

    const words = paragraph.split(/\s+/);
    let current = "";

    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (measureContext.measureText(candidate).width <= maxWidth) {
        current = candidate;
        continue;
      }

      if (current) lines.push(current);
      current = word;
    }

    if (current) lines.push(current);
  }

  return lines.length > 0 ? lines : [text];
}

function textWidth(value: string, font: string): number {
  if (!measureContext) return value.length * 7;
  measureContext.font = font;
  return measureContext.measureText(value).width;
}

function walkTopic(topic: Topic, visit: (topic: Topic) => void): void {
  visit(topic);
  for (const child of topic.children) walkTopic(child, visit);
}

async function toDataUrl(key: string): Promise<string | null> {
  if (imageCache.has(key)) return imageCache.get(key) ?? null;

  try {
    const response = await fetch(`/api/files/${key}`, {
      credentials: "same-origin",
    });
    if (!response.ok) throw new Error("Image request failed");
    const blob = await response.blob();
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
    imageCache.set(key, dataUrl);
    return dataUrl;
  } catch {
    imageCache.set(key, null);
    return null;
  }
}

function markerGlyph(group: string, value: string): string {
  if (group === "task") return `${value}%`;
  if (group === "priority") return value;
  if (group === "symbol") {
    const glyphs: Record<string, string> = {
      heart: "♥",
      "thumb-up": "👍",
      "thumb-down": "👎",
      smile: "🙂",
      laugh: "😄",
      cry: "😢",
      angry: "😠",
      ok: "👌",
    };
    return glyphs[value] ?? "•";
  }
  if (group === "flag") return "⚑";
  if (group === "star") return "★";
  if (group === "people") return "●";
  return "●";
}

function markerColor(group: string, value: string): string {
  const colors: Record<string, string> = {
    red: "#ef4444",
    orange: "#f97316",
    yellow: "#eab308",
    green: "#22c55e",
    blue: "#3b82f6",
    violet: "#8b5cf6",
    gray: "#9ca3af",
  };
  if (group === "task") return "#14b8a6";
  if (group === "priority") {
    const priorities = [
      "#3b82f6",
      "#f97316",
      "#22c55e",
      "#8b5cf6",
      "#ef4444",
      "#eab308",
      "#9ca3af",
    ];
    return priorities[Number(value) - 1] ?? "#3b82f6";
  }
  return colors[value] ?? "#8b5cf6";
}

export interface SheetSvgOptions {
  padding?: number;
  background?: string;
}

export async function buildSheetSvg(
  doc: Doc,
  sheet: Sheet,
  theme: Theme,
  options: SheetSvgOptions = {},
): Promise<{ svg: string; width: number; height: number }> {
  const layout = computeLayout(sheet, new Map(), sheet.layout);
  const padding = options.padding ?? PADDING;
  const width = layout.bounds.w + padding * 2;
  const height = layout.bounds.h + padding * 2;
  const offsetX = padding;
  const offsetY = padding;

  const imageKeys = new Set<string>();
  walkTopic(sheet.root, (topic) => {
    if (topic.image) imageKeys.add(topic.image.key);
  });
  const images = new Map<string, string>();
  await Promise.all(
    [...imageKeys].map(async (key) => {
      const data = await toDataUrl(key);
      if (data) images.set(key, data);
    }),
  );

  const parts: string[] = [];
  const background = options.background ?? theme.canvas;

  const boundaries = buildBoundaryGeometry(sheet, layout);
  for (const boundary of boundaries) {
    const color = theme.branchColors[1] ?? "#8b5cf6";
    parts.push(
      `<rect x="${offsetX + boundary.x}" y="${offsetY + boundary.y}" width="${boundary.w}" height="${boundary.h}" rx="16" fill="${color}" fill-opacity="0.04" stroke="${color}" stroke-opacity="0.8" stroke-width="1.2" stroke-dasharray="6 4"/>`,
    );
    if (boundary.label) {
      const labelWidth = Math.max(56, boundary.label.length * 7 + 20);
      parts.push(
        `<g transform="translate(${offsetX + boundary.x + 12}, ${offsetY + boundary.y - 10})"><rect width="${labelWidth}" height="20" rx="10" fill="#ffffff" stroke="${color}"/><text x="${labelWidth / 2}" y="14" text-anchor="middle" font-size="11" font-family="${FONT_STACK}" fill="#3f3f46">${escapeXml(boundary.label)}</text></g>`,
      );
    }
  }

  for (const group of buildConnectorGroups(layout)) {
    const color =
      theme.branchColors[
        Math.max(0, Math.min(group.depth - 1, theme.branchColors.length - 1))
      ] ?? "#7c5cff";
    const paths = [
      group.stemD,
      group.trunkD,
      ...group.branches.map((branch) => branch.d),
    ].filter(Boolean) as string[];

    for (const path of paths) {
      parts.push(
        `<path d="${path}" fill="none" stroke="${color}" stroke-width="${theme.connectorWidth}" stroke-linecap="round" stroke-linejoin="round" transform="translate(${offsetX} ${offsetY})"/>`,
      );
    }
  }

  for (const relationship of buildRelationshipGeometry(sheet, layout)) {
    parts.push(
      `<path d="${relationship.d}" fill="none" stroke="#52525b" stroke-width="1.2" stroke-dasharray="5 4" transform="translate(${offsetX} ${offsetY})"/>`,
    );
    if (relationship.label) {
      parts.push(
        `<text x="${offsetX + relationship.labelPosition.x}" y="${offsetY + relationship.labelPosition.y}" text-anchor="middle" font-size="11" font-family="${FONT_STACK}" fill="#52525b" stroke="${background}" stroke-width="4" paint-order="stroke">${escapeXml(relationship.label)}</text>`,
      );
    }
  }

  for (const summary of buildSummaryGeometry(sheet, layout)) {
    const pillWidth = Math.max(52, summary.text.length * 7 + 24);
    parts.push(
      `<path d="${summary.bracketD}" fill="none" stroke="#52525b" stroke-width="1.2" stroke-linecap="round" transform="translate(${offsetX} ${offsetY})"/>`,
      `<g transform="translate(${offsetX + summary.label.x}, ${offsetY + summary.label.y - 12})"><rect width="${pillWidth}" height="24" rx="12" fill="#6d3fd6"/><text x="${pillWidth / 2}" y="16" text-anchor="middle" font-size="12" font-weight="600" font-family="${FONT_STACK}" fill="#ffffff">${escapeXml(summary.text)}</text></g>`,
    );
  }

  for (const node of layout.order) {
    const topic = node.topic;
    const x = offsetX + node.x;
    const y = offsetY + node.y;
    const shape = topic.style?.shape;
    const boxed = shape
      ? shape === "rounded" || shape === "capsule"
      : node.depth <= 1;

    if (node.depth === 0) {
      const iconSize = 24;
      parts.push(
        `<circle cx="${x + iconSize / 2 + 4}" cy="${y + 18}" r="${iconSize / 2}" fill="#ede9fe"/>`,
      );
      parts.push(
        `<g transform="translate(${x + 4} ${y + 6}) scale(0.75)" fill="#7c5cff"><path d="M15.6 8.2C13.1 4.9 9.2 3.7 6.4 5.7 3.4 7.8 3.7 13 6.6 16.5c-2.9 3.5-3.2 8.7-.2 10.8 2.8 2 6.7.8 9.2-2.5" opacity="0.92"/><path d="M16.4 8.2c2.5-3.3 6.4-4.5 9.2-2.5 3 2.1 2.7 7.3-.2 10.8 2.9 3.5 3.2 8.7.2 10.8-2.8 2-6.7.8-9.2-2.5" opacity="0.55"/><circle cx="16" cy="16" r="2.6"/></g>`,
      );

      const titleFont = `700 ${topic.style?.fontSize ?? 24}px ${FONT_STACK}`;
      const titleLines = wrapText(
        topic.text || "Untitled",
        Math.max(80, node.w - 44),
        titleFont,
      );
      titleLines.forEach((line, index) => {
        parts.push(
          `<text x="${x + 40}" y="${y + 26 + index * 28}" font-size="${topic.style?.fontSize ?? 24}" font-weight="700" font-family="${FONT_STACK}" fill="${topic.style?.text ?? theme.root.text}">${escapeXml(line)}</text>`,
        );
      });

      if (topic.note) {
        const noteY = y + 26 + titleLines.length * 28 + 4;
        const noteWidth = Math.max(
          80,
          textWidth(topic.note, `11px ${FONT_STACK}`) + 16,
        );
        parts.push(
          `<rect x="${x + 40}" y="${noteY}" width="${noteWidth}" height="20" rx="10" fill="${background}" stroke="${theme.root.noteBorder}"/>`,
          `<text x="${x + 40 + noteWidth / 2}" y="${noteY + 14}" text-anchor="middle" font-size="11" font-family="${FONT_STACK}" fill="${theme.root.note}">${escapeXml(topic.note)}</text>`,
        );
      }
      continue;
    }

    const fontSize =
      topic.style?.fontSize ?? (node.depth === 1 ? theme.level1.fontSize : 13);
    const fontWeight = topic.style?.bold
      ? 600
      : node.depth === 1
        ? theme.level1.fontWeight
        : 400;
    const font = `${fontWeight} ${fontSize}px ${FONT_STACK}`;
    const paddingX = node.depth === 1 ? theme.level1.paddingX : 10;
    const paddingY = node.depth === 1 ? theme.level1.paddingY : 5;
    const contentWidth = Math.max(40, node.w - paddingX * 2);

    const stickerWidth = topic.sticker ? 18 : 0;
    const markerWidth = (topic.markers?.length ?? 0) * 13;
    const lines = wrapText(
      topic.text || "",
      Math.max(40, contentWidth - stickerWidth - markerWidth),
      font,
    );
    const lineHeight = fontSize * 1.35;
    const textX = x + paddingX + stickerWidth + markerWidth;

    if (boxed) {
      const radius =
        shape === "capsule" ? node.h / 2 : theme.level1.radius;
      parts.push(
        `<rect x="${x}" y="${y}" width="${node.w}" height="${node.h}" rx="${radius}" fill="${topic.style?.fill ?? theme.level1.background}" stroke="${topic.style?.border ?? theme.level1.border}" stroke-width="${theme.level1.borderWidth}" ${topic.style?.borderStyle === "dashed" ? 'stroke-dasharray="4 3"' : ""}/>`,
      );
    }

    const totalTextHeight = lines.length * lineHeight;
    const textStartY = boxed
      ? y + (node.h - totalTextHeight) / 2 + fontSize
      : y + fontSize;

    if (topic.sticker) {
      parts.push(
        `<text x="${x + paddingX}" y="${textStartY}" font-size="13" font-family="${FONT_STACK}" fill="#3f3f46">${escapeXml(topic.sticker)}</text>`,
      );
    }

    (topic.markers ?? []).forEach((marker, index) => {
      const mx = x + paddingX + stickerWidth + index * 13 + 4;
      const my = textStartY - fontSize / 2;
      const color = markerColor(marker.group, marker.value);
      const glyph = markerGlyph(marker.group, marker.value);
      parts.push(
        `<circle cx="${mx}" cy="${my}" r="4" fill="${color}"/>`,
        `<text x="${mx}" y="${my + 3}" text-anchor="middle" font-size="5" font-family="${FONT_STACK}" fill="#ffffff">${escapeXml(glyph.slice(0, 3))}</text>`,
      );
    });

    lines.forEach((line, index) => {
      parts.push(
        `<text x="${textX}" y="${textStartY + index * lineHeight}" font-size="${fontSize}" font-weight="${fontWeight}" font-family="${FONT_STACK}" fill="${topic.style?.text ?? (boxed ? theme.level1.text : theme.plain.text)}">${escapeXml(line)}</text>`,
      );
    });

    if (!boxed && topic.children.length === 0) {
      const underlineWidth = Math.max(
        12,
        textWidth(topic.text || "", font),
      );
      parts.push(
        `<line x1="${x}" y1="${y + node.h - 2}" x2="${x + Math.min(node.w, underlineWidth)}" y2="${y + node.h - 2}" stroke="${theme.plain.underline}" stroke-width="1"/>`,
      );
    }

    if (topic.image) {
      const data = images.get(topic.image.key);
      if (data) {
        const displayWidth =
          topic.image.displayWidth ??
          Math.min(topic.image.width > 0 ? topic.image.width : 200, 200);
        const displayHeight =
          topic.image.width > 0
            ? (topic.image.height * displayWidth) / topic.image.width
            : displayWidth * 0.6;
        const imageY = textStartY + totalTextHeight + 4;
        parts.push(
          `<image href="${data}" x="${x + (node.w - displayWidth) / 2}" y="${imageY}" width="${displayWidth}" height="${displayHeight}" preserveAspectRatio="xMidYMid slice"/>`,
        );
      }
    }

    if (topic.link && /^https?:\/\//i.test(topic.link)) {
      parts.push(
        `<text x="${x + node.w - paddingX}" y="${y + node.h - 4}" text-anchor="end" font-size="9" font-family="${FONT_STACK}" fill="#2563eb">↗</text>`,
      );
    }
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="${width}" height="${height}" fill="${background}"/>${parts.join("")}</svg>`;

  return { svg, width, height };
}
