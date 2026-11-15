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
        d="M15.6 8.2C13.1 4.9 9.2 3.7 6.4 5.7 3.4 7.8 3.7 13 6.6 16.5c-2.9 3.5-3.2 8.7-.2 10.8 2.8 2 6.7.8 9.2-2.5"
        fill="currentColor"
        opacity="0.92"
      />
      <path
        d="M16.4 8.2c2.5-3.3 6.4-4.5 9.2-2.5 3 2.1 2.7 7.3-.2 10.8 2.9 3.5 3.2 8.7.2 10.8-2.8 2-6.7.8-9.2-2.5"
        fill="currentColor"
        opacity="0.55"
      />
      <path
        d="M16 7.2v20.2"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        opacity="0.6"
      />
      <circle cx="16" cy="16" r="2.6" fill="currentColor" opacity="0.95" />
    </svg>
  );
}
