import { memo, useId, useMemo } from "react";
import type { LayoutResult } from "@shared/layout";
import type { Sheet } from "@shared/doc";
import type { Theme } from "@shared/themes";
import {
  buildConnectorGroups,
  buildRelationshipGeometry,
  buildSummaryGeometry,
} from "@shared/geometry";

export interface EdgeLayerProps {
  sheet: Sheet;
  layout: LayoutResult;
  theme: Theme;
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
          <path
            d={relationship.d}
            fill="none"
            stroke="#52525b"
            strokeWidth={1.2}
            strokeDasharray="5 4"
            markerEnd={`url(#${arrowId})`}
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
            >
              {relationship.label}
            </text>
          ) : null}
        </g>
      ))}

      {summaries.map((summary) => {
        const width = Math.max(52, summary.text.length * 7 + 24);
        return (
          <g key={summary.id}>
            <path
              d={summary.bracketD}
              fill="none"
              stroke="#52525b"
              strokeWidth={1.2}
              strokeLinecap="round"
            />
            <g
              transform={`translate(${summary.label.x}, ${summary.label.y - 12})`}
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
