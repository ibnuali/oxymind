import {
  memo,
  useLayoutEffect,
  useRef,
  type CSSProperties,
  type ComponentType,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  Check,
  Circle,
  ExternalLink,
  Image as ImageIcon,
  Minus,
  Plus,
  Share2,
  Sparkles,
  StickyNote,
} from "lucide-react";
import type { Topic, TopicIcon } from "@shared/doc";
import {
  LEVEL1_MAX_WIDTH,
  PLAIN_MAX_WIDTH,
  ROOT_MAX_WIDTH,
  type LayoutNode,
  type Size,
} from "@shared/layout";
import type { Theme } from "@shared/themes";
import { BrandMark } from "@/components/BrandMark";
import { cn } from "@/lib/utils";
import { MarkerBadge } from "./MarkerBadge";

const TOPIC_ICONS: Partial<
  Record<TopicIcon, ComponentType<{ className?: string; style?: CSSProperties }>>
> = {
  sparkles: Sparkles,
  note: StickyNote,
  image: ImageIcon,
  task: Check,
  marker: Circle,
  share: Share2,
};

function TopicIconView({ icon }: { icon: TopicIcon }) {
  if (icon === "brand") {
    return <BrandMark className="size-6 shrink-0 text-brand" />;
  }

  const Icon = TOPIC_ICONS[icon];
  if (!Icon) return null;

  return <Icon className="size-3.5 shrink-0" />;
}

function TopicMarkers({ node }: { node: LayoutNode }) {
  const markers = node.topic.markers;
  if (!markers?.length) return null;

  return (
    <span className="flex shrink-0 items-center gap-1">
      {markers.map((marker, index) => (
        <MarkerBadge key={`${marker.group}-${marker.value}-${index}`} marker={marker} />
      ))}
    </span>
  );
}

function TopicImage({
  topic,
  imageBasePath,
}: {
  topic: Topic;
  imageBasePath: string;
}) {
  if (!topic.image) return null;

  const width =
    topic.image.displayWidth ??
    Math.min(topic.image.width > 0 ? topic.image.width : 200, 200);

  return (
    <img
      src={`${imageBasePath}${topic.image.key}`}
      alt=""
      draggable={false}
      loading="lazy"
      className="block max-w-full rounded-md border border-black/5 object-cover"
      style={{ width, height: "auto" }}
    />
  );
}

function TopicContent({
  node,
  theme,
  underline,
  imageBasePath,
}: {
  node: LayoutNode;
  theme: Theme;
  underline: boolean;
  imageBasePath: string;
}) {
  const topic = node.topic;
  const label = topic.text || "\u00a0";
  const link =
    topic.link && /^https?:\/\//i.test(topic.link) ? topic.link : undefined;

  return (
    <span className="flex min-w-0 flex-col gap-1">
      <span
        className="flex items-center gap-1.5"
        style={
          underline
            ? { borderBottom: `1px solid ${theme.plain.underline}`, paddingBottom: 2 }
            : undefined
        }
      >
        <TopicMarkers node={node} />
        {topic.sticker ? (
          <span className="text-[13px] leading-none">{topic.sticker}</span>
        ) : null}
        {topic.icon ? <TopicIconView icon={topic.icon} /> : null}
        <span>{label}</span>
        {topic.note ? (
          <span title={topic.note} className="text-[#a1a1aa]">
            <StickyNote className="size-3" />
          </span>
        ) : null}
        {link ? (
          <button
            type="button"
            aria-label="Open link"
            data-topic-link
            title={link}
            className="flex size-3.5 shrink-0 items-center justify-center rounded-sm text-[#2563eb] transition-colors hover:text-[#1d4ed8]"
            onPointerDown={(event) => event.stopPropagation()}
            onDoubleClick={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation();
              window.open(link, "_blank", "noopener,noreferrer");
            }}
          >
            <ExternalLink className="size-3" />
          </button>
        ) : null}
      </span>
      <TopicImage topic={topic} imageBasePath={imageBasePath} />
    </span>
  );
}

function CollapseToggle({
  node,
  selected,
  onToggle,
}: {
  node: LayoutNode;
  selected: boolean;
  onToggle?: (node: LayoutNode) => void;
}) {
  if (!onToggle || node.topic.children.length === 0) return null;

  return (
    <button
      type="button"
      aria-label={
        node.topic.collapsed ? "Expand topic" : "Collapse topic"
      }
      title={node.topic.collapsed ? "Expand topic" : "Collapse topic"}
      className={cn(
        "absolute top-1/2 z-10 flex size-3.5 -translate-y-1/2 items-center justify-center rounded-full border border-[#d4d4d8] bg-white text-[#71717a] shadow-sm transition-opacity outline-none hover:border-[#a1a1aa] hover:text-[#3f3f46] focus-visible:ring-2 focus-visible:ring-brand/40",
        node.side === "right" ? "-right-2" : "-left-2",
        selected ? "opacity-100" : "opacity-0 group-hover:opacity-100",
      )}
      onPointerDown={(event) => {
        event.preventDefault();
        event.stopPropagation();
      }}
      onDoubleClick={(event) => event.stopPropagation()}
      onClick={(event) => {
        event.stopPropagation();
        onToggle(node);
      }}
    >
      {node.topic.collapsed ? (
        <Plus className="size-2.5" strokeWidth={2.5} />
      ) : (
        <Minus className="size-2.5" strokeWidth={2.5} />
      )}
    </button>
  );
}

export interface TopicNodeProps {
  node: LayoutNode;
  theme: Theme;
  selected?: boolean;
  hidden?: boolean;
  dragging?: boolean;
  tabbable?: boolean;
  imageBasePath?: string;
  onMeasure: (id: string, size: Size) => void;
  onPointerDown?: (
    event: ReactPointerEvent<HTMLDivElement>,
    node: LayoutNode,
  ) => void;
  onDoubleClick?: (node: LayoutNode) => void;
  onToggleCollapse?: (node: LayoutNode) => void;
}

export const TopicNode = memo(function TopicNode({
  node,
  theme,
  selected = false,
  hidden = false,
  dragging = false,
  tabbable = false,
  imageBasePath = "/api/files/",
  onMeasure,
  onPointerDown,
  onDoubleClick,
  onToggleCollapse,
}: TopicNodeProps) {
  const elementRef = useRef<HTMLDivElement>(null);
  const { topic, depth } = node;
  const label = topic.text || "\u00a0";

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    onPointerDown?.(event, node);
  };

  const handleDoubleClick = () => {
    onDoubleClick?.(node);
  };

  useLayoutEffect(() => {
    const element = elementRef.current;
    if (!element) return;

    const report = () => {
      const width = element.offsetWidth;
      const height = element.offsetHeight;
      if (width > 0 && height > 0) {
        onMeasure(node.id, { w: width, h: height });
      }
    };

    report();
    const observer = new ResizeObserver(report);
    observer.observe(element);
    return () => observer.disconnect();
  }, [node.id, topic.text, topic.note, onMeasure]);

  const maxWidth =
    depth === 0
      ? ROOT_MAX_WIDTH
      : depth === 1
        ? LEVEL1_MAX_WIDTH
        : PLAIN_MAX_WIDTH;

  const outerStyle: CSSProperties = {
    left: node.x,
    top: node.y,
    maxWidth,
  };

  const shape = topic.style?.shape;
  const boxed = shape
    ? shape === "rounded" || shape === "capsule"
    : depth <= 1;
  const capsule = shape === "capsule";

  const interactionStyle: CSSProperties = {
    outline: selected ? `2px solid ${theme.selection}` : undefined,
    outlineOffset: selected ? 3 : undefined,
    borderRadius: depth === 0 ? 12 : boxed ? undefined : 4,
    opacity: dragging ? 0.42 : undefined,
    visibility: hidden ? "hidden" : undefined,
    transition: "opacity 120ms ease",
    cursor: "default",
  };

  const a11yProps = {
    role: "treeitem" as const,
    "aria-level": depth + 1,
    "aria-selected": selected,
    "aria-expanded":
      topic.children.length > 0 ? !topic.collapsed : undefined,
    tabIndex: tabbable ? 0 : -1,
  };

  const focusClass =
    "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3b82f6]";

  if (depth === 0) {
    return (
      <div
        ref={elementRef}
        data-topic-node
        data-topic-id={node.id}
        {...a11yProps}
        className={`group absolute flex items-start gap-2.5 ${focusClass}`}
        style={{ ...outerStyle, ...interactionStyle }}
        onPointerDown={handlePointerDown}
        onDoubleClick={handleDoubleClick}
      >
        <span className="mt-1 flex size-8 shrink-0 items-center justify-center rounded-full bg-brand/10 text-brand">
          <BrandMark className="size-5" />
        </span>
        <div className="min-w-0">
          <div className="flex items-start gap-1.5">
            {topic.sticker ? (
              <span className="mt-0.5 text-lg leading-none">
                {topic.sticker}
              </span>
            ) : null}
            <div
              className="leading-[1.12] font-bold tracking-tight"
              style={{
                color: topic.style?.text ?? theme.root.text,
                fontSize: topic.style?.fontSize ?? 24,
              }}
            >
              {label}
            </div>
          </div>
          {topic.note ? (
            <div
              className="mt-2 inline-flex w-fit items-center rounded-full border px-2 py-0.5 text-[11px] whitespace-nowrap"
              style={{
                color: theme.root.note,
                borderColor: theme.root.noteBorder,
              }}
            >
              {topic.note}
            </div>
          ) : null}
        </div>
        <CollapseToggle
          node={node}
          selected={selected}
          onToggle={onToggleCollapse}
        />
      </div>
    );
  }

  if (boxed) {
    const level = theme.level1;
    const fontSize =
      topic.style?.fontSize ?? (depth === 1 ? level.fontSize : 13);
    const paddingX = depth === 1 ? level.paddingX : 10;
    const paddingY = depth === 1 ? level.paddingY : 5;

    return (
      <div
        ref={elementRef}
        data-topic-node
        data-topic-id={node.id}
        {...a11yProps}
        className={cn(
          focusClass,
          "group absolute flex items-center gap-1.5 whitespace-pre-wrap",
          capsule ? "rounded-full" : "rounded-lg",
        )}
        style={{
          ...outerStyle,
          ...interactionStyle,
          background: topic.style?.fill ?? level.background,
          borderColor: topic.style?.border ?? level.border,
          borderWidth: level.borderWidth,
          borderStyle: topic.style?.borderStyle ?? "solid",
          borderRadius: capsule ? 999 : level.radius,
          color: topic.style?.text ?? level.text,
          fontSize,
          fontWeight: topic.style?.bold ? 600 : level.fontWeight,
          lineHeight: 1.3,
          padding: `${paddingY}px ${paddingX}px`,
          boxShadow: "0 1px 2px rgba(16, 16, 20, 0.04)",
        }}
        onPointerDown={handlePointerDown}
        onDoubleClick={handleDoubleClick}
      >
        <TopicContent
          node={node}
          theme={theme}
          underline={false}
          imageBasePath={imageBasePath}
        />
        <CollapseToggle
          node={node}
          selected={selected}
          onToggle={onToggleCollapse}
        />
      </div>
    );
  }

  const underline = topic.children.length === 0;

  return (
    <div
      ref={elementRef}
      data-topic-node
      data-topic-id={node.id}
      {...a11yProps}
      className={cn(
        focusClass,
        "group absolute flex items-center gap-1.5 whitespace-pre-wrap",
        underline && "pb-0.5",
      )}
      style={{
        ...outerStyle,
        ...interactionStyle,
        color: topic.style?.text ?? theme.plain.text,
        fontSize: topic.style?.fontSize ?? theme.plain.fontSize,
        fontWeight: topic.style?.bold ? 600 : 400,
        lineHeight: 1.35,
      }}
      onPointerDown={handlePointerDown}
      onDoubleClick={handleDoubleClick}
    >
      <TopicContent
        node={node}
        theme={theme}
        underline={underline}
        imageBasePath={imageBasePath}
      />
      <CollapseToggle
        node={node}
        selected={selected}
        onToggle={onToggleCollapse}
      />
    </div>
  );
});
