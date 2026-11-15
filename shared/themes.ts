export interface ThemeBoxStyle {
  background: string;
  border: string;
  borderWidth: number;
  radius: number;
  text: string;
  fontSize: number;
  fontWeight: number;
  paddingX: number;
  paddingY: number;
}

export interface Theme {
  id: string;
  name: string;
  canvas: string;
  branchColors: string[];
  connectorWidth: number;
  root: {
    text: string;
    note: string;
    noteBorder: string;
  };
  level1: ThemeBoxStyle;
  plain: {
    text: string;
    fontSize: number;
    underline: string;
  };
  selection: string;
}

const VIOLET: Theme = {
  id: "violet",
  name: "Violet",
  canvas: "#f7f7f8",
  branchColors: ["#7c5cff", "#8b6cf5", "#9d80fa", "#b3a1f7"],
  connectorWidth: 1.5,
  root: {
    text: "#18181b",
    note: "#71717a",
    noteBorder: "#e2e2e6",
  },
  level1: {
    background: "#ffffff",
    border: "#7c5cff",
    borderWidth: 1.5,
    radius: 8,
    text: "#27272a",
    fontSize: 14,
    fontWeight: 500,
    paddingX: 14,
    paddingY: 8,
  },
  plain: {
    text: "#3f3f46",
    fontSize: 13,
    underline: "#c4b5fd",
  },
  selection: "#3b82f6",
};

const AZURE: Theme = {
  ...VIOLET,
  id: "azure",
  name: "Azure",
  branchColors: ["#3b82f6", "#60a5fa", "#7dd3fc", "#a5b4fc"],
  level1: {
    ...VIOLET.level1,
    border: "#3b82f6",
  },
  plain: {
    ...VIOLET.plain,
    underline: "#bfdbfe",
  },
};

const GRAPHITE: Theme = {
  ...VIOLET,
  id: "graphite",
  name: "Graphite",
  branchColors: ["#52525b", "#71717a", "#a1a1aa", "#c4c4cb"],
  level1: {
    ...VIOLET.level1,
    border: "#52525b",
  },
  plain: {
    ...VIOLET.plain,
    underline: "#d4d4d8",
  },
};

export const DEFAULT_THEME_ID = VIOLET.id;

export const THEMES: Theme[] = [VIOLET, AZURE, GRAPHITE];

export function getTheme(id: string | undefined): Theme {
  return THEMES.find((theme) => theme.id === id) ?? VIOLET;
}
