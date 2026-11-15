import { Flag, Star, User } from "lucide-react";
import type { Marker } from "@shared/doc";
import { SYMBOL_GLYPHS, markerColor } from "@shared/markers";

export function MarkerBadge({ marker }: { marker: Marker }) {
  const color = markerColor(marker);

  switch (marker.group) {
    case "tag":
      return (
        <span
          className="size-2.5 rounded-full"
          style={{ background: color }}
          aria-hidden="true"
        />
      );
    case "priority":
      return (
        <span
          className="flex size-3.5 items-center justify-center rounded-full text-[9px] leading-none font-bold text-white"
          style={{ background: color }}
          aria-hidden="true"
        >
          {marker.value}
        </span>
      );
    case "task": {
      const value = Math.max(0, Math.min(100, Number(marker.value) || 0));
      const circumference = 2 * Math.PI * 4.5;
      return (
        <svg
          viewBox="0 0 12 12"
          className="size-3.5"
          aria-hidden="true"
        >
          <circle
            cx="6"
            cy="6"
            r="4.5"
            fill="none"
            stroke="#d4d4d8"
            strokeWidth="2"
          />
          <circle
            cx="6"
            cy="6"
            r="4.5"
            fill="none"
            stroke={color}
            strokeWidth="2"
            strokeLinecap="round"
            strokeDasharray={`${(value / 100) * circumference} ${circumference}`}
            transform="rotate(-90 6 6)"
          />
        </svg>
      );
    }
    case "flag":
      return (
        <Flag
          className="size-3.5"
          style={{ color }}
          aria-hidden="true"
        />
      );
    case "star":
      return (
        <Star
          className="size-3.5"
          style={{ color }}
          fill={color}
          aria-hidden="true"
        />
      );
    case "people":
      return (
        <User
          className="size-3.5"
          style={{ color }}
          aria-hidden="true"
        />
      );
    case "symbol":
      return (
        <span className="text-[11px] leading-none" aria-hidden="true">
          {SYMBOL_GLYPHS[marker.value] ?? "•"}
        </span>
      );
    default:
      return null;
  }
}
