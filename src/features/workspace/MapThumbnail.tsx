import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

const ACCENTS = ["#7c5cff", "#3b82f6", "#22c55e", "#f59e0b", "#ec4899"];

function accentFor(seed: string): string {
  let hash = 0;
  for (let index = 0; index < seed.length; index += 1) {
    hash = (hash * 31 + seed.charCodeAt(index)) | 0;
  }
  return ACCENTS[Math.abs(hash) % ACCENTS.length] ?? ACCENTS[0]!;
}

export function MapThumbnail({
  seed,
  accent,
  src,
  className,
}: {
  seed: string;
  accent?: string;
  src?: string | null;
  className?: string;
}) {
  const color = accent ?? accentFor(seed);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-lg border border-[#ececf0] bg-[#fbfbfd]",
        className,
      )}
      aria-hidden="true"
    >
      {src && !failed ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          className="h-full w-full object-cover"
          onError={() => setFailed(true)}
        />
      ) : (
        <svg viewBox="0 0 320 180" className="h-full w-full">
        <rect width="320" height="180" fill="#fbfbfd" />
        <path
          d="M78 90 C112 90 112 48 150 48"
          stroke={color}
          strokeWidth="2"
          fill="none"
          strokeLinecap="round"
        />
        <path
          d="M78 90 C112 90 112 90 150 90"
          stroke={color}
          strokeWidth="2"
          fill="none"
          strokeLinecap="round"
        />
        <path
          d="M78 90 C112 90 112 132 150 132"
          stroke={color}
          strokeWidth="2"
          fill="none"
          strokeLinecap="round"
        />
        <path
          d="M230 48 C258 48 258 34 278 34"
          stroke={color}
          strokeWidth="1.4"
          opacity="0.55"
          fill="none"
        />
        <path
          d="M230 90 C258 90 258 78 278 78"
          stroke={color}
          strokeWidth="1.4"
          opacity="0.55"
          fill="none"
        />

        <rect
          x="44"
          y="76"
          width="34"
          height="28"
          rx="6"
          fill="#ffffff"
          stroke={color}
          strokeWidth="2"
        />
        <circle cx="61" cy="90" r="4" fill={color} opacity="0.9" />

        {[34, 76, 118].map((y) => (
          <g key={y}>
            <rect
              x="150"
              y={y}
              width="80"
              height="28"
              rx="6"
              fill="#ffffff"
              stroke={color}
              strokeWidth="1.4"
            />
            <line
              x1="160"
              y1={y + 10}
              x2="212"
              y2={y + 10}
              stroke="#d4d4d8"
              strokeWidth="3"
              strokeLinecap="round"
            />
            <line
              x1="160"
              y1={y + 19}
              x2="196"
              y2={y + 19}
              stroke="#e4e4e7"
              strokeWidth="3"
              strokeLinecap="round"
            />
          </g>
        ))}

        {[20, 66].map((y) => (
          <line
            key={y}
            x1="278"
            y1={y}
            x2="306"
            y2={y}
            stroke="#d4d4d8"
            strokeWidth="3"
            strokeLinecap="round"
          />
        ))}
      </svg>
      )}
    </div>
  );
}
