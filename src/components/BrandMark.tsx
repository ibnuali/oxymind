type BrandMarkProps = {
  className?: string;
};

export function BrandMark({ className }: BrandMarkProps) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M23 7.5a11 11 0 1 0 0 17"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path
        d="M12 16h4c4 0 3-8.5 7-8.5M16 16c4 0 3 8.5 7 8.5M16 16h11"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <circle cx="12" cy="16" r="3.2" fill="currentColor" />
      <circle cx="23" cy="7.5" r="2.8" fill="currentColor" />
      <circle cx="27" cy="16" r="2.8" fill="currentColor" />
      <circle cx="23" cy="24.5" r="2.8" fill="currentColor" />
    </svg>
  );
}
