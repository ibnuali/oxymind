import type { Marker, MarkerGroup } from "./doc";

export interface MarkerGroupDefinition {
  id: MarkerGroup;
  label: string;
  values: string[];
}

export const MARKER_COLORS = {
  red: "#ef4444",
  orange: "#f97316",
  yellow: "#eab308",
  green: "#22c55e",
  blue: "#3b82f6",
  violet: "#8b5cf6",
  gray: "#9ca3af",
} as const;

export const MARKER_GROUPS: MarkerGroupDefinition[] = [
  {
    id: "tag",
    label: "Tag",
    values: ["red", "orange", "yellow", "green", "blue", "violet", "gray"],
  },
  {
    id: "priority",
    label: "Priority",
    values: ["1", "2", "3", "4", "5", "6", "7"],
  },
  { id: "task", label: "Task", values: ["0", "25", "50", "75", "100"] },
  {
    id: "flag",
    label: "Flag",
    values: ["red", "orange", "yellow", "green", "blue", "violet", "gray"],
  },
  {
    id: "star",
    label: "Star",
    values: ["red", "orange", "yellow", "green", "blue", "violet", "gray"],
  },
  {
    id: "people",
    label: "People",
    values: ["red", "orange", "yellow", "green", "blue", "violet", "gray"],
  },
  {
    id: "symbol",
    label: "Symbol",
    values: [
      "heart",
      "thumb-up",
      "thumb-down",
      "smile",
      "laugh",
      "cry",
      "angry",
      "ok",
    ],
  },
];

export const SYMBOL_GLYPHS: Record<string, string> = {
  heart: "♥",
  "thumb-up": "👍",
  "thumb-down": "👎",
  smile: "🙂",
  laugh: "😄",
  cry: "😢",
  angry: "😠",
  ok: "👌",
};

export function markerColor(marker: Marker): string {
  if (marker.group === "task") {
    return "#14b8a6";
  }

  if (marker.group === "priority") {
    const colors = [
      MARKER_COLORS.blue,
      MARKER_COLORS.orange,
      MARKER_COLORS.green,
      MARKER_COLORS.violet,
      MARKER_COLORS.red,
      MARKER_COLORS.yellow,
      MARKER_COLORS.gray,
    ];
    const index = Number(marker.value) - 1;
    return colors[index] ?? MARKER_COLORS.blue;
  }

  return (
    MARKER_COLORS[marker.value as keyof typeof MARKER_COLORS] ??
    MARKER_COLORS.violet
  );
}
