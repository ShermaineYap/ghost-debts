/**
 * Original artwork: a small friendly ghost, a tombstone and a tiny ghost icon.
 * All are decorative (aria-hidden); meaning is always carried by nearby text.
 */

export function Ghost({ size = 64, bob = false }: { size?: number; bob?: boolean }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      aria-hidden="true"
      focusable="false"
      className={bob ? "ghost-bob" : undefined}
    >
      <defs>
        <radialGradient id="gd-body" cx="40%" cy="30%" r="80%">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#c9c4ee" />
        </radialGradient>
      </defs>
      <ellipse cx="32" cy="60" rx="15" ry="2.6" fill="#000" opacity="0.35" />
      <path
        d="M10 56V28C10 15 19 7 32 7s22 8 22 21v28l-6.5-5-5.5 5-5.5-5-5.5 5-5.5-5z"
        fill="url(#gd-body)"
        stroke="#9d96d6"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <ellipse cx="24.5" cy="29" rx="3.2" ry="4.4" fill="#1b1530" />
      <ellipse cx="39.5" cy="29" rx="3.2" ry="4.4" fill="#1b1530" />
      <circle cx="25.6" cy="27.4" r="1" fill="#fff" />
      <circle cx="40.6" cy="27.4" r="1" fill="#fff" />
      <path d="M27 38c2.8 3 7.2 3 10 0" fill="none" stroke="#1b1530" strokeWidth="2" strokeLinecap="round" />
      <ellipse cx="19" cy="36" rx="3" ry="1.8" fill="#f5a6c8" opacity="0.7" />
      <ellipse cx="45" cy="36" rx="3" ry="1.8" fill="#f5a6c8" opacity="0.7" />
    </svg>
  );
}

/** Small ghost glyph for haunted cells. */
export function GhostIcon({ size = 16, color = "currentColor" }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path
        d="M2.5 14V7c0-3 2.3-5 5.5-5s5.5 2 5.5 5v7l-1.8-1.4L10 14l-2-1.4L6 14l-1.7-1.4z"
        fill={color}
      />
      <circle cx="6" cy="7.3" r="1.05" fill="#0e2a1e" />
      <circle cx="10" cy="7.3" r="1.05" fill="#0e2a1e" />
    </svg>
  );
}

export function Tombstone({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" aria-hidden="true" focusable="false">
      <path
        d="M3.5 16V7.5C3.5 4.5 5.8 2 9 2s5.5 2.5 5.5 5.5V16z"
        fill="#9a948f"
        stroke="#5b5652"
        strokeWidth="1"
      />
      <path d="M9 5.3v4.6M7 7.4h4" stroke="#4a4541" strokeWidth="1.2" strokeLinecap="round" />
      <path d="M1.5 16.5h15" stroke="#3a6b4a" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}
