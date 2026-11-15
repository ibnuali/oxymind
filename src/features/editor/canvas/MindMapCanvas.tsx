import { createTouchGestureController } from "./touchGestures";
import { useResponsiveLayout } from "@/lib/useResponsiveLayout";
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import type { Sheet } from "@shared/doc";
import { computeLayout, type LayoutNode } from "@shared/layout";
import type { Theme } from "@shared/themes";
import { cn } from "@/lib/utils";
import { useEditorStore, useEditorStoreApi } from "../EditorStoreProvider";
import { addChild, addSibling, dropTopic, toggleCollapsed } from "../actions";
import { attachEditorKeymap } from "../keymap";
import { DropIndicator } from "./DropIndicator";
import { EdgeLayer } from "./EdgeLayer";
import { findDropTarget, type DropTarget } from "./hitTest";
import { TopicEditingSession } from "../mobile/TopicEditingSession";
import { NodeLayer } from "./NodeLayer";
import { SelectionOverlay } from "./SelectionOverlay";
import { useTopicSizes } from "./measure";

const MIN_ZOOM = 0.25;
const MAX_ZOOM = 4;
const FIT_PADDING = 64;

export interface ViewportState {
  x: number;
  y: number;
  zoom: number;
}

export interface MindMapHandle {
  fit(): void;
  setZoom(zoom: number): void;
  zoomIn(): void;
  zoomOut(): void;
  centerOn(id: string): void;
}

interface MindMapCanvasProps {
  sheet: Sheet;
  theme: Theme;
  onZoomChange?: (zoom: number) => void;
  className?: string;
  readOnly?: boolean;
  imageBasePath?: string;
  relationshipMode?: boolean;
  onRelationshipPick?: (fromId: string, toId: string) => void;
  onRelationshipClick?: (id: string) => void;
  onSummaryClick?: (id: string) => void;
  onTopicTap?: (id: string) => void;
  onBoundaryClick?: (id: string) => void;
}

function clampZoom(value: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value));
}

function zoomAtPoint(
  viewport: ViewportState,
  zoom: number,
  pointX: number,
  pointY: number,
): ViewportState {
  const worldX = (pointX - viewport.x) / viewport.zoom;
  const worldY = (pointY - viewport.y) / viewport.zoom;

  return {
    zoom,
    x: pointX - worldX * zoom,
    y: pointY - worldY * zoom,
  };
}

export const MindMapCanvas = forwardRef<MindMapHandle, MindMapCanvasProps>(
  function MindMapCanvas(
    {
      sheet,
      theme,
      onZoomChange,
      className,
      readOnly = false,
      imageBasePath = "/api/files/",
      relationshipMode = false,
      onRelationshipPick,
      onRelationshipClick,
      onSummaryClick,
      onBoundaryClick,
      onTopicTap,
    },
    ref,
  ) {
    const { compact, coarsePointer } = useResponsiveLayout();
    const topicTapRef = useRef(onTopicTap);
    topicTapRef.current = onTopicTap;
    const store = useEditorStoreApi();
    const selectedIds = useEditorStore((state) => state.selectedIds);
    const editingId = useEditorStore((state) => state.editingId);
    const [relationshipSourceId, setRelationshipSourceId] = useState<
      string | null
    >(null);

    useEffect(() => {
      if (!relationshipMode) setRelationshipSourceId(null);
    }, [relationshipMode]);

    const containerRef = useRef<HTMLDivElement>(null);
    const { registerSize, sizeMap } = useTopicSizes();
    const layout = useMemo(
      () => computeLayout(sheet, sizeMap, sheet.layout),
      [sheet, sizeMap],
    );

    const [viewport, setViewport] = useState<ViewportState>({
      x: 0,
      y: 0,
      zoom: 0.75,
    });
    const [viewportSize, setViewportSize] = useState({ w: 0, h: 0 });
    const [isPanning, setIsPanning] = useState(false);
    const [draggingId, setDraggingId] = useState<string | null>(null);
    const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);

    const layoutRef = useRef(layout);
    layoutRef.current = layout;
    const viewportRef = useRef(viewport);
    viewportRef.current = viewport;
    const editingIdRef = useRef(editingId);
    editingIdRef.current = editingId;
    const relationshipModeRef = useRef(relationshipMode);
    relationshipModeRef.current = relationshipMode;
    const relationshipSourceRef = useRef<string | null>(null);
    const relationshipPickRef = useRef(onRelationshipPick);
    relationshipPickRef.current = onRelationshipPick;
    const readOnlyRef = useRef(readOnly);
    readOnlyRef.current = readOnly;

    useEffect(() => {
      const element = containerRef.current;
      if (!element) return;

      const update = () =>
        setViewportSize({
          w: element.clientWidth,
          h: element.clientHeight,
        });

      update();
      const observer = new ResizeObserver(update);
      observer.observe(element);
      return () => observer.disconnect();
    }, []);

    useEffect(() => {
      if (!relationshipMode) {
        relationshipSourceRef.current = null;
        setRelationshipSourceId(null);
      }
    }, [relationshipMode]);

    const pickTopic = (id: string) => {
      if (readOnlyRef.current || editingIdRef.current) return;
      if (topicTapRef.current) {
        topicTapRef.current(id);
        return;
      }
      if (relationshipModeRef.current) {
        if (!relationshipSourceRef.current) {
          relationshipSourceRef.current = id;
          setRelationshipSourceId(id);
          store.getState().selectOnly(id);
        } else if (relationshipSourceRef.current !== id) {
          relationshipPickRef.current?.(relationshipSourceRef.current, id);
          relationshipSourceRef.current = null;
          setRelationshipSourceId(null);
        }
        return;
      }
      store.getState().selectOnly(id);
    };
    const pickRef = useRef(pickTopic);
    pickRef.current = pickTopic;
    const touchLink = useRef<HTMLElement | null>(null);
    const [touch] = useState(() =>
      createTouchGestureController({
        getViewport: () => viewportRef.current,
        onViewport: (next) => {
          viewportRef.current = next;
          setViewport(next);
        },
        onTap: (point) => {
          // Activate only a validated tap, during pointerup user activation.
          // The later compatibility click remains suppressed.
          const link = touchLink.current;
          touchLink.current = null;
          if (link?.isConnected) {
            link.click();
            return;
          }
          const v = viewportRef.current;
          const x = (point.x - v.x) / v.zoom,
            y = (point.y - v.y) / v.zoom;
          const node = [...layoutRef.current.order]
            .reverse()
            .find(
              (n) => x >= n.x && x <= n.x + n.w && y >= n.y && y <= n.y + n.h,
            );
          if (node) pickRef.current(node.id);
          else if (
            !readOnlyRef.current &&
            !editingIdRef.current &&
            !relationshipModeRef.current &&
            !topicTapRef.current
          )
            store.getState().select([]);
        },
      }),
    );
    const touchClick = useRef(false);
    const touchPointers = useRef(new Set<number>());
    const hasFitted = useRef(false);
    const panRef = useRef<{
      pointerId: number;
      startX: number;
      startY: number;
      originX: number;
      originY: number;
      moved: boolean;
    } | null>(null);
    const dragCleanupRef = useRef<(() => void) | null>(null);

    const fit = useCallback(() => {
      const element = containerRef.current;
      if (!element) return;

      const width = element.clientWidth;
      const height = element.clientHeight;
      if (width === 0 || height === 0) return;

      const zoom = clampZoom(
        Math.min(
          (width - FIT_PADDING * 2) / layout.bounds.w,
          (height - FIT_PADDING * 2) / layout.bounds.h,
          1.15,
        ),
      );

      setViewport({
        zoom,
        x: (width - layout.bounds.w * zoom) / 2,
        y: (height - layout.bounds.h * zoom) / 2,
      });
    }, [layout.bounds.w, layout.bounds.h]);

    const zoomBy = useCallback((factor: number) => {
      const element = containerRef.current;
      if (!element) return;

      const centerX = element.clientWidth / 2;
      const centerY = element.clientHeight / 2;
      setViewport((current) =>
        zoomAtPoint(
          current,
          clampZoom(current.zoom * factor),
          centerX,
          centerY,
        ),
      );
    }, []);

    const setZoom = useCallback((value: number) => {
      const element = containerRef.current;
      if (!element) return;

      const centerX = element.clientWidth / 2;
      const centerY = element.clientHeight / 2;
      setViewport((current) =>
        zoomAtPoint(current, clampZoom(value), centerX, centerY),
      );
    }, []);

    const centerOn = useCallback(
      (id: string) => {
        const element = containerRef.current;
        const node = layout.nodes.get(id);
        if (!element || !node) return;

        setViewport((current) => ({
          ...current,
          x: element.clientWidth / 2 - (node.x + node.w / 2) * current.zoom,
          y: element.clientHeight / 2 - (node.y + node.h / 2) * current.zoom,
        }));
      },
      [layout],
    );

    useImperativeHandle(
      ref,
      () => ({
        fit,
        setZoom,
        zoomIn: () => zoomBy(1.2),
        zoomOut: () => zoomBy(1 / 1.2),
        centerOn,
      }),
      [centerOn, fit, setZoom, zoomBy],
    );

    useEffect(() => {
      if (readOnly) return;
      return attachEditorKeymap(store);
    }, [store, readOnly]);

    useEffect(() => {
      return () => {
        dragCleanupRef.current?.();
        touch.reset();
        touchPointers.current.clear();
      };
    }, []);

    useEffect(() => {
      hasFitted.current = false;
      touch.reset();
      touchPointers.current.clear();
      panRef.current = null;
      dragCleanupRef.current?.();
      setDraggingId(null);
      setDropTarget(null);
    }, [sheet.id]);

    useEffect(() => {
      if (hasFitted.current) return;

      const frame = requestAnimationFrame(() => {
        if (hasFitted.current) return;
        fit();
        hasFitted.current = true;
      });

      return () => cancelAnimationFrame(frame);
    }, [fit]);

    useEffect(() => {
      onZoomChange?.(viewport.zoom);
    }, [viewport.zoom, onZoomChange]);

    useEffect(() => {
      const element = containerRef.current;
      if (!element) return;

      const handleWheel = (event: WheelEvent) => {
        event.preventDefault();

        if (event.ctrlKey || event.metaKey) {
          const rect = element.getBoundingClientRect();
          const pointX = event.clientX - rect.left;
          const pointY = event.clientY - rect.top;
          const factor = Math.exp(-event.deltaY * 0.0015);
          setViewport((current) =>
            zoomAtPoint(
              current,
              clampZoom(current.zoom * factor),
              pointX,
              pointY,
            ),
          );
          return;
        }

        setViewport((current) => ({
          ...current,
          x: current.x - event.deltaX,
          y: current.y - event.deltaY,
        }));
      };

      element.addEventListener("wheel", handleWheel, { passive: false });
      return () => element.removeEventListener("wheel", handleWheel);
    }, []);

    const sample = (event: ReactPointerEvent<HTMLDivElement>) => {
      const rect = event.currentTarget.getBoundingClientRect();
      return {
        pointerId: event.pointerId,
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
      };
    };
    const handleTouchDown = (event: ReactPointerEvent<HTMLDivElement>) => {
      if (!event.currentTarget.contains(event.target as Node)) return;
      touchClick.current = event.pointerType === "touch";
      if (event.pointerType !== "touch") return;
      if ((event.target as HTMLElement).closest("[data-inline-editor]")) return;
      event.preventDefault();
      dragCleanupRef.current?.();
      setDraggingId(null);
      setDropTarget(null);
      panRef.current = null;
      touchLink.current =
        touchPointers.current.size === 0
          ? (event.target as HTMLElement).closest<HTMLElement>("[data-topic-link]")
          : null;
      touchPointers.current.add(event.pointerId);
      event.currentTarget.setPointerCapture?.(event.pointerId);
      touch.pointerDown(sample(event));
    };
    const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
      if (event.pointerType === "touch") return;
      if (event.button !== 0 && event.button !== 1) return;
      if (
        !readOnly &&
        (event.target as HTMLElement).closest("[data-topic-node]")
      )
        return;

      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      panRef.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        originX: viewport.x,
        originY: viewport.y,
        moved: false,
      };
      setIsPanning(true);
    };

    const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
      if (event.pointerType === "touch") {
        touch.pointerMove(sample(event));
        return;
      }
      const pan = panRef.current;
      if (!pan || pan.pointerId !== event.pointerId) return;

      const deltaX = event.clientX - pan.startX;
      const deltaY = event.clientY - pan.startY;

      if (!pan.moved && Math.hypot(deltaX, deltaY) > 3) {
        pan.moved = true;
      }

      setViewport((current) => ({
        ...current,
        x: pan.originX + deltaX,
        y: pan.originY + deltaY,
      }));
    };

    const endPan = (event: ReactPointerEvent<HTMLDivElement>) => {
      if (event.pointerType === "touch") {
        touch.pointerUp(sample(event));
        touchLink.current = null;
        touchPointers.current.delete(event.pointerId);
        return;
      }
      const pan = panRef.current;
      if (!pan || pan.pointerId !== event.pointerId) return;

      if (event.currentTarget.hasPointerCapture(pan.pointerId)) {
        event.currentTarget.releasePointerCapture(pan.pointerId);
      }

      panRef.current = null;
      setIsPanning(false);

      if (!pan.moved && !readOnly) {
        store.getState().select([]);
      }
    };

    const handleNodePointerDown = useCallback(
      (event: ReactPointerEvent<HTMLDivElement>, node: LayoutNode) => {
        if (event.pointerType === "touch") return;
        if (event.button !== 0) return;
        if (readOnlyRef.current) return;
        event.stopPropagation();
        if (topicTapRef.current) {
          pickRef.current(node.id);
          return;
        }

        if (relationshipModeRef.current) {
          event.preventDefault();

          if (!relationshipSourceRef.current) {
            relationshipSourceRef.current = node.id;
            setRelationshipSourceId(node.id);
            store.getState().selectOnly(node.id);
          } else if (relationshipSourceRef.current !== node.id) {
            relationshipPickRef.current?.(
              relationshipSourceRef.current,
              node.id,
            );
            relationshipSourceRef.current = null;
            setRelationshipSourceId(null);
          } else {
            relationshipSourceRef.current = null;
            setRelationshipSourceId(null);
            store.getState().select([]);
          }
          return;
        }

        if (editingIdRef.current === node.id || dragCleanupRef.current) {
          return;
        }

        const state = store.getState();

        if (event.shiftKey) {
          state.toggleSelected(node.id);
          return;
        }

        if (!state.selectedIds.includes(node.id)) {
          state.selectOnly(node.id);
        }

        event.currentTarget.focus();

        if (node.depth === 0) return;

        event.preventDefault();

        const pointerId = event.pointerId;
        const startX = event.clientX;
        const startY = event.clientY;
        let moved = false;
        let latestTarget: DropTarget | null = null;
        let latestPoint = { x: startX, y: startY };
        let frame = 0;

        const updateTarget = () => {
          const element = containerRef.current;
          if (!element) return;

          const currentViewport = viewportRef.current;
          const currentLayout = layoutRef.current;
          const rect = element.getBoundingClientRect();
          const point = {
            x:
              (latestPoint.x - rect.left - currentViewport.x) /
              currentViewport.zoom,
            y:
              (latestPoint.y - rect.top - currentViewport.y) /
              currentViewport.zoom,
          };
          const target = findDropTarget(
            currentLayout.order,
            point,
            node.id,
            node.topic,
          );
          latestTarget = target;
          setDropTarget((current) =>
            current?.targetId === target?.targetId &&
            current?.zone === target?.zone
              ? current
              : target,
          );
        };

        const handleMove = (moveEvent: PointerEvent) => {
          if (moveEvent.pointerId !== pointerId) return;

          latestPoint = { x: moveEvent.clientX, y: moveEvent.clientY };

          if (!moved) {
            if (
              Math.hypot(
                moveEvent.clientX - startX,
                moveEvent.clientY - startY,
              ) < 4
            ) {
              return;
            }
            moved = true;
            setDraggingId(node.id);
          }

          if (frame !== 0) return;
          frame = requestAnimationFrame(() => {
            frame = 0;
            updateTarget();
          });
        };

        const cleanup = () => {
          window.removeEventListener(
            "pointerdown", handleAdditionalPointerDown, true,
          );
          window.removeEventListener("pointermove", handleMove);
          window.removeEventListener("pointerup", handleFinish);
          window.removeEventListener("pointercancel", handleCancel);
          window.removeEventListener("lostpointercapture", handleCancel);
          if (frame !== 0) cancelAnimationFrame(frame);
          if (dragCleanupRef.current === cleanup) {
            dragCleanupRef.current = null;
          }
        };

        const handleFinish = (finishEvent: PointerEvent) => {
          if (finishEvent.pointerId !== pointerId) return;

          cleanup();

          if (moved && latestTarget) {
            dropTopic(store, node.id, latestTarget.targetId, latestTarget.zone);
          }

          setDraggingId(null);
          setDropTarget(null);
        };

        const handleCancel = (cancelEvent: PointerEvent) => {
          if (cancelEvent.pointerId !== pointerId) return;
          cleanup();
          setDraggingId(null);
          setDropTarget(null);
        };
        const handleAdditionalPointerDown = (next: PointerEvent) => {
          if (next.pointerId === pointerId) return;
          cleanup();
          setDraggingId(null);
          setDropTarget(null);
        };
        dragCleanupRef.current = cleanup;
        window.addEventListener(
          "pointerdown", handleAdditionalPointerDown, true,
        );
        window.addEventListener("pointermove", handleMove);
        window.addEventListener("pointerup", handleFinish);
        window.addEventListener("pointercancel", handleCancel);
        window.addEventListener("lostpointercapture", handleCancel);
      },
      [store],
    );

    const handleNodeDoubleClick = useCallback(
      (node: LayoutNode) => {
        if (readOnlyRef.current) return;
        store.getState().beginEdit(node.id);
      },
      [store],
    );

    const handleToggleCollapse = useCallback(
      (node: LayoutNode) => {
        toggleCollapsed(store, node.id);
      },
      [store],
    );

    const visibleIds = useMemo(() => {
      if (layout.order.length <= 800 || viewportSize.w === 0) {
        return null;
      }

      const margin = 400;
      const left = -viewport.x / viewport.zoom - margin;
      const top = -viewport.y / viewport.zoom - margin;
      const right = left + viewportSize.w / viewport.zoom + margin * 2;
      const bottom = top + viewportSize.h / viewport.zoom + margin * 2;

      const ids = new Set<string>();
      for (const node of layout.order) {
        if (
          node.x + node.w >= left &&
          node.x <= right &&
          node.y + node.h >= top &&
          node.y <= bottom
        ) {
          ids.add(node.id);
        }
      }
      return ids;
    }, [layout, viewport, viewportSize]);

    const selectedId = selectedIds.length === 1 ? selectedIds[0] : undefined;

    const handleAddChild = () => {
      if (!selectedId) return;
      const childId = addChild(store, selectedId);
      if (childId) store.getState().beginEdit(childId);
    };

    const handleAddSibling = () => {
      if (!selectedId) return;
      const siblingId = addSibling(store, selectedId);
      if (siblingId) store.getState().beginEdit(siblingId);
    };

    const editorNode = editingId ? layout.nodes.get(editingId) : undefined;

    return (
      <div
        ref={containerRef}
        role="application"
        aria-label="Mind map canvas"
        className={cn(
          "relative h-full w-full touch-none overflow-hidden select-none",
          className,
        )}
        style={{
          background: theme.canvas,
          cursor: isPanning ? "grabbing" : "grab",
        }}
        onClickCapture={(event) => {
          if (
            touchClick.current &&
            event.detail > 0 &&
            event.currentTarget.contains(event.target as Node)
          ) {
            event.preventDefault();
            event.stopPropagation();
          }
        }}
        onDoubleClickCapture={(event) => {
          if (
            touchClick.current &&
            event.currentTarget.contains(event.target as Node)
          ) {
            event.preventDefault();
            event.stopPropagation();
          }
        }}
        onPointerDownCapture={handleTouchDown}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endPan}
        onPointerCancel={(event) => {
          touch.pointerCancel(event.pointerId);
          touchPointers.current.clear();
          panRef.current = null;
          setIsPanning(false);
          dragCleanupRef.current?.();
          setDraggingId(null);
          setDropTarget(null);
        }}
        onLostPointerCapture={(event) => {
          if (touchPointers.current.has(event.pointerId)) {
            touch.pointerCancel(event.pointerId);
            touchPointers.current.clear();
          }
          panRef.current = null;
          setIsPanning(false);
          dragCleanupRef.current?.();
          setDraggingId(null);
          setDropTarget(null);
        }}
      >
        <div
          className="absolute top-0 left-0 origin-top-left"
          style={{
            width: layout.bounds.w,
            height: layout.bounds.h,
            transform: `translate3d(${viewport.x}px, ${viewport.y}px, 0) scale(${viewport.zoom})`,
          }}
        >
          <EdgeLayer
            sheet={sheet}
            layout={layout}
            theme={theme}
            onRelationshipClick={readOnly ? undefined : onRelationshipClick}
            onSummaryClick={readOnly ? undefined : onSummaryClick}
            onBoundaryClick={readOnly ? undefined : onBoundaryClick}
          />
          <NodeLayer
            layout={layout}
            theme={theme}
            selectedIds={readOnly ? [] : selectedIds}
            editingId={readOnly ? null : editingId}
            draggingId={draggingId}
            imageBasePath={imageBasePath}
            visibleIds={visibleIds}
            onMeasure={registerSize}
            onNodePointerDown={readOnly ? undefined : handleNodePointerDown}
            onNodeDoubleClick={readOnly ? undefined : handleNodeDoubleClick}
            onToggleCollapse={readOnly ? undefined : handleToggleCollapse}
          />
          <DropIndicator
            layout={layout}
            theme={theme}
            target={draggingId ? dropTarget : null}
          />
          {!readOnly && !compact && !coarsePointer ? (
            <SelectionOverlay
              layout={layout}
              selectedId={selectedId}
              editing={editingId !== null}
              onAddChild={handleAddChild}
              onAddSibling={handleAddSibling}
            />
          ) : null}
          {!readOnly && editorNode && editingId ? (
            <TopicEditingSession
              key={`${sheet.id}:${editingId}`}
              store={store}
              sheetId={sheet.id}
              node={editorNode}
              theme={theme}
            />
          ) : null}
        </div>
      </div>
    );
  },
);
