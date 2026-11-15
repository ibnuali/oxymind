export type Side = "left" | "right";
export type LayoutMode = "unbalanced" | "balanced" | "org";
export type TopicShape = "rounded" | "plain" | "underline" | "capsule";
export type TopicIcon =
  | "brand"
  | "sparkles"
  | "note"
  | "image"
  | "task"
  | "marker"
  | "share";

export type MarkerGroup =
  | "tag"
  | "priority"
  | "task"
  | "flag"
  | "star"
  | "people"
  | "symbol";

export interface Marker {
  group: MarkerGroup;
  value: string;
}

export interface TopicStyle {
  fill?: string;
  border?: string;
  text?: string;
  shape?: TopicShape;
  borderStyle?: "solid" | "dashed";
  bold?: boolean;
  fontSize?: number;
}

export interface Topic {
  id: string;
  text: string;
  note?: string;
  link?: string;
  icon?: TopicIcon;
  sticker?: string;
  markers?: Marker[];
  image?: {
    key: string;
    width: number;
    height: number;
    displayWidth?: number;
  };
  style?: TopicStyle;
  collapsed?: boolean;
  side?: Side;
  children: Topic[];
}

export interface Relationship {
  id: string;
  fromTopicId: string;
  toTopicId: string;
  label?: string;
}

export interface Summary {
  id: string;
  parentTopicId: string;
  childIds: string[];
  text: string;
}

export interface Boundary {
  id: string;
  topicId: string;
  label?: string;
}

export interface Sheet {
  id: string;
  title: string;
  layout: LayoutMode;
  root: Topic;
  relationships: Relationship[];
  summaries: Summary[];
  boundaries: Boundary[];
}

export interface Doc {
  schemaVersion: 1;
  id: string;
  title: string;
  themeId: string;
  sheets: Sheet[];
}

export const SCHEMA_VERSION = 1 as const;

export function newId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
}

export function createTopic(
  text: string,
  overrides: Partial<Omit<Topic, "children">> = {},
  children: Topic[] = [],
): Topic {
  return {
    ...overrides,
    id: overrides.id ?? newId("topic"),
    text,
    children,
  };
}

export function createDoc(
  title: string,
  root: Topic,
  options: { id?: string; themeId?: string; layout?: LayoutMode } = {},
): Doc {
  return {
    schemaVersion: SCHEMA_VERSION,
    id: options.id ?? newId("doc"),
    title,
    themeId: options.themeId ?? "violet",
    sheets: [
      {
        id: newId("sheet"),
        title,
        layout: options.layout ?? "unbalanced",
        root,
        relationships: [],
        summaries: [],
        boundaries: [],
      },
    ],
  };
}
