import React from "react";

/** A way out to a publisher's own page. */
export function Out({
  to,
  className,
  children,
}: {
  to: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <a className={className} href={to} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}

const ICONS = {
  like: "M7 21V10l4.6-7.2a1.6 1.6 0 0 1 2.9 1.2L13.6 9H19a2 2 0 0 1 2 2.4l-1.5 7.6a2.5 2.5 0 0 1-2.4 2H7zm0 0H3.5V10H7",
  talk: "M21 12a8 8 0 0 1-8 8H4l2.2-3A8 8 0 1 1 21 12z",
  out: "M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5",
};
export function Icon({ of, size = 16 }: { of: keyof typeof ICONS; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={ICONS[of]} />
    </svg>
  );
}

/** The name on a button, and a count after it once there is one. */
export const counted = (word: string, n: number): string => (n ? `${word} · ${n}` : word);
