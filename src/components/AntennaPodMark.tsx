import type { ArtworkGlyph } from '@/core/types';

export function AntennaPodMark({ size = 32 }: { readonly size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 128 128"
      role="img"
      aria-label="AntennaPod logo"
      className="shrink-0 select-none"
    >
      <defs>
        <linearGradient id="ap-brand-grad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#0ea5e9" />
          <stop offset="55%" stopColor="#1d9bf0" />
          <stop offset="100%" stopColor="#2563eb" />
        </linearGradient>
      </defs>
      <circle cx="64" cy="64" r="60" fill="url(#ap-brand-grad)" />
      <path
        d="M 33.5 92.5 A 42 42 0 1 1 94.5 92.5"
        fill="none"
        stroke="#dbeafe"
        strokeOpacity="0.72"
        strokeWidth="8.5"
        strokeLinecap="round"
      />
      <path
        d="M 43 84 A 28 28 0 1 1 85 84"
        fill="none"
        stroke="#eff6ff"
        strokeOpacity="0.88"
        strokeWidth="8"
        strokeLinecap="round"
      />
      <circle cx="64" cy="62" r="11" fill="#ffffff" />
      <path
        d="M 55.5 67 L 41 116 L 52 118 L 57.5 97 L 70.5 97 L 76 118 L 87 116 L 72.5 67 Z M 60.2 87 L 64 73.5 L 67.8 87 Z"
        fill="#ffffff"
      />
    </svg>
  );
}

export function PodcastArtwork({
  title,
  color,
  accent,
  glyph,
  size = 56,
}: {
  readonly title: string;
  readonly color: string;
  readonly accent: string;
  readonly glyph: ArtworkGlyph;
  readonly size?: number;
}) {
  const gradId = `art-${title.replace(/[^a-zA-Z0-9]/g, '').slice(0, 12)}-${size}`;
  const initials = title
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? '')
    .join('');

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 96 96"
      role="img"
      aria-label={title}
      className="shrink-0 rounded-xl shadow-sm select-none"
    >
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={color} />
          <stop offset="100%" stopColor={accent} />
        </linearGradient>
      </defs>
      <rect width="96" height="96" rx="18" fill={`url(#${gradId})`} />
      {glyph === 'radio' && (
        <g stroke="#ffffff" strokeOpacity="0.28" fill="none" strokeWidth="4">
          <circle cx="48" cy="48" r="30" />
          <circle cx="48" cy="48" r="19" />
          <circle cx="48" cy="48" r="7" fill="#ffffff" fillOpacity="0.35" stroke="none" />
        </g>
      )}
      {glyph === 'orbit' && (
        <g stroke="#ffffff" strokeOpacity="0.32" fill="none" strokeWidth="3.5">
          <ellipse cx="48" cy="48" rx="34" ry="15" transform="rotate(-24 48 48)" />
          <ellipse cx="48" cy="48" rx="34" ry="15" transform="rotate(24 48 48)" />
          <circle cx="72" cy="34" r="4.5" fill="#ffffff" fillOpacity="0.65" stroke="none" />
        </g>
      )}
      {glyph === 'lattice' && (
        <g stroke="#ffffff" strokeOpacity="0.25" fill="none" strokeWidth="3">
          <rect x="20" y="20" width="56" height="56" rx="10" />
          <line x1="48" y1="20" x2="48" y2="76" />
          <line x1="20" y1="48" x2="76" y2="48" />
        </g>
      )}
      {glyph === 'compass' && (
        <g stroke="#ffffff" strokeOpacity="0.28" fill="none" strokeWidth="3.5">
          <circle cx="48" cy="48" r="29" />
          <polygon points="48,22 56,48 48,74 40,48" fill="#ffffff" fillOpacity="0.22" />
        </g>
      )}
      {glyph === 'rss' && (
        <g stroke="#ffffff" strokeOpacity="0.34" fill="none" strokeWidth="5" strokeLinecap="round">
          <path d="M 26 68 A 42 42 0 0 1 68 26" />
          <path d="M 26 52 A 26 26 0 0 1 52 26" />
          <circle cx="30" cy="66" r="5" fill="#ffffff" fillOpacity="0.45" stroke="none" />
        </g>
      )}
      {glyph === 'audio' && (
        <g stroke="#ffffff" strokeOpacity="0.36" strokeWidth="5" strokeLinecap="round">
          <line x1="24" y1="54" x2="24" y2="42" />
          <line x1="36" y1="64" x2="36" y2="32" />
          <line x1="48" y1="70" x2="48" y2="26" />
          <line x1="60" y1="62" x2="60" y2="34" />
          <line x1="72" y1="54" x2="72" y2="42" />
        </g>
      )}
      <text
        x="48"
        y="55"
        textAnchor="middle"
        fill="#ffffff"
        fontSize="24"
        fontWeight="700"
        letterSpacing="1"
        style={{ fontFamily: 'Inter, system-ui, sans-serif' }}
      >
        {initials}
      </text>
    </svg>
  );
}
