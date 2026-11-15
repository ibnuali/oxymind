import {
  memo,
  useId,
  useMemo,
  type PointerEvent as ReactPointerEvent,
} from "react";
import type { LayoutResult } from "@shared/layout";
import type { Sheet } from "@shared/doc";
import type { Theme } from "@shared/themes";
import {
  buildBoundaryGeometry,
  buildConnectorGroups,
  buildRelationshipGeometry,
  buildSummaryGeometry,
} from "@shared/geometry";

export interface EdgeLayerProps {
  sheet: Sheet;
  layout: LayoutResult;
  theme: Theme;
  onRelationshipClick?: (id: string) => void;
  onSummaryClick?: (id: string) => void;
  onBoundaryClick?: (id: string) => void;
}

function branchColor(theme: Theme, depth: number): string {
  const index = Math.max(
    0,
    Math.min(depth - 1, theme.branchColors.length - 1),
  );
  return theme.branchColors[index] ?? "#7c5cff";
}

export const EdgeLayer = memo(function EdgeLayer({
  sheet,
  layout,
  theme,
  onRelationshipClick,
  onSummaryClick,
  onBoundaryClick,
}: EdgeLayerProps) {
  const reactId = useId();
  const arrowId = `arrow-${reactId.replace(/[^a-zA-Z0-9_-]/g, "")}`;

  const groups = useMemo(() => buildConnectorGroups(layout), [layout]);
  const summaries = useMemo(
    () => buildSummaryGeometry(sheet, layout),
    [sheet, layout],
  );
  const relationships = useMemo(
    () => buildRelationshipGeometry(sheet, layout),
    [sheet, layout],
  );
  const boundaries = useMemo(
    () => buildBoundaryGeometry(sheet, layout),
    [sheet, layout],
  );

  const stopPointer = (event: ReactPointerEvent) => {
    event.stopPropagation();
  };

  return (
    <svg
      width={layout.bounds.w}
      height={layout.bounds.h}
      viewBox={`0 0 ${layout.bounds.w} ${layout.bounds.h}`}
      className="pointer-events-none absolute top-0 left-0 overflow-visible"
      aria-hidden="true"
    >
      <defs>
        <marker
          id={arrowId}
          viewBox="0 0 10 10"
          refX="8.5"
          refY="5"
          markerWidth="7"
          markerHeight="7"
          orient="auto"
        >
          <path d="M 0 0 L 10 5 L 0 10 Z" fill="#52525b" />
        </marker>
      </defs>

      {boundaries.map((boundary) => {
        const clickable = Boolean(onBoundaryClick);
        const color = theme.branchColors[1] ?? "#8b5cf6";
        const width = boundary.label
          ? Math.max(56, boundary.label.length * 7 + 20)
          : 0;

        return (
          <g key={boundary.id}>
            <rect
              x={boundary.x}
              y={boundary.y}
              width={boundary.w}
              height={boundary.h}
              rx={16}
              fill={color}
              fillOpacity={0.04}
              stroke={color}
              strokeOpacity={0.8}
              strokeWidth={1.2}
              strokeDasharray="6 4"
              pointerEvents={clickable ? "all" : "none"}
              style={{ cursor: clickable ? "pointer" : "default" }}
              onPointerDown={clickable ? stopPointer : undefined}
              onClick={
                clickable
                  ? () => onBoundaryClick?.(boundary.id)
                  : undefined
              }
            />
            {boundary.label ? (
              <g
                transform={`translate(${boundary.x + 12}, ${boundary.y - 10})`}
                pointerEvents={clickable ? "all" : "none"}
                style={{ cursor: clickable ? "pointer" : "default" }}
                onPointerDown={clickable ? stopPointer : undefined}
                onClick={
                  clickable
                    ? () => onBoundaryClick?.(boundary.id)
                    : undefined
                }
              >
                <rect
                  width={width}
                  height={20}
                  rx={10}
                  fill="#ffffff"
                  stroke={color}
                  strokeWidth={1}
                />
                <text
                  x={width / 2}
                  y={14}
                  textAnchor="middle"
                  fontSize={11}
                  fill="#3f3f46"
                >
                  {boundary.label}
                </text>
              </g>
            ) : null}
          </g>
        );
      })}

      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        {groups.map((group) => (
          <g
            key={group.key}
            stroke={branchColor(theme, group.depth)}
            strokeWidth={theme.connectorWidth}
          >
            {group.stemD ? <path d={group.stemD} /> : null}
            {group.trunkD ? <path d={group.trunkD} /> : null}
            {group.branches.map((branch) => (
              <path key={branch.childId} d={branch.d} />
            ))}
          </g>
        ))}
      </g>

      {relationships.map((relationship) => (
        <g key={relationship.id}>
          {onRelationshipClick ? (
            <path
              d={relationship.d}
              fill="none"
              stroke="transparent"
              strokeWidth={12}
              pointerEvents="stroke"
              style={{ cursor: "pointer" }}
              onPointerDown={stopPointer}
              onClick={() => onRelationshipClick(relationship.id)}
            />
          ) : null}
          <path
            d={relationship.d}
            fill="none"
            stroke="#52525b"
            strokeWidth={1.2}
            strokeDasharray="5 4"
            markerEnd={`url(#${arrowId})`}
            pointerEvents="none"
          />
          {relationship.label ? (
            <text
              x={relationship.labelPosition.x}
              y={relationship.labelPosition.y}
              textAnchor="middle"
              fontSize={11}
              fill="#52525b"
              stroke={theme.canvas}
              strokeWidth={4}
              paintOrder="stroke"
              strokeLinejoin="round"
              pointerEvents="none"
            >
              {relationship.label}
            </text>
          ) : null}
        </g>
      ))}

      {summaries.map((summary) => {
        const width = Math.max(52, summary.text.length * 7 + 24);
        const clickable = Boolean(onSummaryClick);

        return (
          <g
            key={summary.id}
            onPointerDown={clickable ? stopPointer : undefined}
            onClick={
              clickable ? () => onSummaryClick?.(summary.id) : undefined
            }
            style={{ cursor: clickable ? "pointer" : "default" }}
          >
            <path
              d={summary.bracketD}
              fill="none"
              stroke="#52525b"
              strokeWidth={1.2}
              strokeLinecap="round"
              pointerEvents={clickable ? "stroke" : "none"}
            />
            <g
              transform={`translate(${summary.label.x}, ${summary.label.y - 12})`}
              pointerEvents={clickable ? "all" : "none"}
            >
              <rect width={width} height={24} rx={12} fill="#6d3fd6" />
              <text
                x={width / 2}
                y={16}
                textAnchor="middle"
                fontSize={12}
                fontWeight={600}
                fill="#ffffff"
              >
                {summary.text}
              </text>
            </g>
          </g>
        );
      })}
    </svg>
  );
});
