// Bespoke 24x24 architectural studio icon set for gemAI studio
// Crisp 1.85px precision strokes + subtle solid mercury nuclei

const base = (size) => ({
  width: size || 16,
  height: size || 16,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.85,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
});

// Live animated 4x4 ferrofluid dot-matrix emblem for gemAI studio
const MATRIX_COORDS = [3.5, 7.83, 12.17, 16.5];

export function GemLogoIcon({ size = 18, className = 'ico' }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      {MATRIX_COORDS.map((cy, r) =>
        MATRIX_COORDS.map((cx, c) => {
          // Organic diagonal + radial phase wave
          const delay = ((r * 0.22 + c * 0.18 + ((r + c) % 2) * 0.14) % 2.4).toFixed(2);
          return (
            <circle
              key={`${r}-${c}`}
              cx={cx}
              cy={cy}
              r="1.35"
              fill="currentColor"
              className="gem-matrix-dot"
              style={{
                transformOrigin: `${cx}px ${cy}px`,
                animationDelay: `-${delay}s`,
              }}
            />
          );
        })
      )}
    </svg>
  );
}

// Generate: precision optical frame + central synthesis nucleus
export function GenerateIcon({ size = 16, className = 'ico' }) {
  return (
    <svg {...base(size)} className={className} aria-hidden="true">
      <path d="M4 9V6.5A2.5 2.5 0 0 1 6.5 4H9" />
      <path d="M15 4h2.5A2.5 2.5 0 0 1 20 6.5V9" />
      <path d="M20 15v2.5a2.5 2.5 0 0 1-2.5 2.5H15" />
      <path d="M9 20H6.5A2.5 2.5 0 0 1 4 17.5V15" />
      <circle cx="12" cy="12" r="3" fill="currentColor" stroke="none" />
    </svg>
  );
}

// Continue Scene: sequential frame-to-frame flow
export function ContinueIcon({ size = 16, className = 'ico' }) {
  return (
    <svg {...base(size)} className={className} aria-hidden="true">
      <rect x="3" y="5.5" width="9" height="13" rx="2" />
      <path d="M15.5 7.5H19a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-3.5" />
      <path d="M12 12h6" />
      <path d="m15.5 9.5 2.5 2.5-2.5 2.5" />
    </svg>
  );
}

// Restyle: overlapping style-transfer spheres (outline + solid mercury fill)
export function RestyleIcon({ size = 16, className = 'ico' }) {
  return (
    <svg {...base(size)} className={className} aria-hidden="true">
      <circle cx="9.5" cy="12" r="5.5" />
      <path
        d="M14.5 6.5a5.5 5.5 0 1 1 0 11 5.5 5.5 0 0 1 0-11Z"
        fill="currentColor"
        fillOpacity="0.22"
      />
      <circle cx="14.5" cy="12" r="2.1" fill="currentColor" stroke="none" />
    </svg>
  );
}

// Relight: studio key-light emitter + 3D lit sphere
export function RelightIcon({ size = 16, className = 'ico' }) {
  return (
    <svg {...base(size)} className={className} aria-hidden="true">
      <circle cx="12" cy="13.5" r="5.5" />
      <path d="M12 3v2.2" />
      <path d="M6.2 5.4l1.5 1.5" />
      <path d="M17.8 5.4l-1.5 1.5" />
      <path
        d="M12 8a5.5 5.5 0 0 1 5.5 5.5A5.5 5.5 0 0 1 12 19V8Z"
        fill="currentColor"
        fillOpacity="0.22"
        stroke="none"
      />
    </svg>
  );
}

// Stage: layered scene decomposition & object repositioning
export function StageIcon({ size = 16, className = 'ico' }) {
  return (
    <svg {...base(size)} className={className} aria-hidden="true">
      <path d="m12 3 8 4.5-8 4.5-8-4.5L12 3Z" fill="currentColor" fillOpacity="0.16" />
      <path d="m4 12 8 4.5 8-4.5" />
      <path d="m4 16.5 8 4.5 8-4.5" />
    </svg>
  );
}

// Character Sheet: turnaround subject frame
export function CharacterIcon({ size = 16, className = 'ico' }) {
  return (
    <svg {...base(size)} className={className} aria-hidden="true">
      <rect x="4" y="3.5" width="16" height="17" rx="3" />
      <circle cx="12" cy="9.5" r="2.4" />
      <path d="M7.5 17.5a4.5 4.5 0 0 1 9 0" />
    </svg>
  );
}

// Stitcher: regional mask & layered seam composition
export function StitcherIcon({ size = 16, className = 'ico' }) {
  return (
    <svg {...base(size)} className={className} aria-hidden="true">
      <rect x="3.5" y="4" width="12.5" height="12.5" rx="2.5" />
      <path d="M9.5 10.5h9a2 2 0 0 1 2 2v5.5a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-5.5a2 2 0 0 1 2-2Z" fill="currentColor" fillOpacity="0.16" />
      <path d="M12 15h4M14 13v4" />
    </svg>
  );
}

// History: visual archive contact-sheet grid
export function HistoryIcon({ size = 16, className = 'ico' }) {
  return (
    <svg {...base(size)} className={className} aria-hidden="true">
      <rect x="3.5" y="3.5" width="7" height="7" rx="1.8" />
      <rect x="13.5" y="3.5" width="7" height="7" rx="1.8" />
      <rect x="3.5" y="13.5" width="7" height="7" rx="1.8" />
      <rect x="13.5" y="13.5" width="7" height="7" rx="1.8" fill="currentColor" fillOpacity="0.22" />
    </svg>
  );
}

// Usage & Costs: precision telemetry pulse curve
export function UsageIcon({ size = 16, className = 'ico' }) {
  return (
    <svg {...base(size)} className={className} aria-hidden="true">
      <path d="M3.5 19.5h17" />
      <path d="M4.5 15.5 9 11l3.5 2.8L19.5 6.5" />
      <circle cx="19.5" cy="6.5" r="1.8" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function McpIcon({ size = 14, className = 'ico' }) {
  return (
    <svg {...base(size)} className={className} aria-hidden="true">
      <path d="M9 7V3M15 7V3" />
      <path d="M7 7h10v4a5 5 0 0 1-10 0V7Z" />
      <path d="M12 16v5" />
    </svg>
  );
}

export function ApiIcon({ size = 14, className = 'ico' }) {
  return (
    <svg {...base(size)} className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M3.6 9h16.8M3.6 15h16.8" />
      <ellipse cx="12" cy="12" rx="4" ry="9" />
    </svg>
  );
}

export function KeyIcon({ size = 14, className = 'ico' }) {
  return (
    <svg {...base(size)} className={className} aria-hidden="true">
      <circle cx="8" cy="12" r="4" />
      <path d="M12 12h9M18 12v3M21 12v2" />
    </svg>
  );
}

export function SunIcon({ size = 14, className = 'ico' }) {
  return (
    <svg {...base(size)} className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2.5M12 19.5V22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M2 12h2.5M19.5 12H22M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8" />
    </svg>
  );
}

export function MoonIcon({ size = 14, className = 'ico' }) {
  return (
    <svg {...base(size)} className={className} aria-hidden="true">
      <path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z" />
    </svg>
  );
}

export function ChevronLeftIcon({ size = 15, className = 'ico' }) {
  return (
    <svg {...base(size)} className={className} aria-hidden="true">
      <path d="m15 6-6 6 6 6" />
    </svg>
  );
}

export function CloseIcon({ size = 15, className = 'ico' }) {
  return (
    <svg {...base(size)} className={className} aria-hidden="true">
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}

export function CopyIcon({ size = 13, className = 'ico' }) {
  return (
    <svg {...base(size)} className={className} aria-hidden="true">
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  );
}

export function CheckIcon({ size = 13, className = 'ico' }) {
  return (
    <svg {...base(size)} className={className} aria-hidden="true">
      <path d="m5 12 5 5L20 7" />
    </svg>
  );
}

export function RotateIcon({ size = 13, className = 'ico' }) {
  return (
    <svg {...base(size)} className={className} aria-hidden="true">
      <path d="M20 11a8 8 0 1 0 2 5.3" />
      <path d="M20 4v7h-7" />
    </svg>
  );
}

export function EyeIcon({ size = 13, className = 'ico' }) {
  return (
    <svg {...base(size)} className={className} aria-hidden="true">
      <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z" />
      <circle cx="12" cy="12" r="2.8" />
    </svg>
  );
}

export function EyeOffIcon({ size = 13, className = 'ico' }) {
  return (
    <svg {...base(size)} className={className} aria-hidden="true">
      <path d="M3 3l18 18" />
      <path d="M10.6 10.6a2.8 2.8 0 0 0 3.8 3.8" />
      <path d="M9.9 5.2A10.7 10.7 0 0 1 12 5c6.5 0 10 7 10 7a16.8 16.8 0 0 1-3.3 4.1" />
      <path d="M6.6 6.6C3.7 8.4 2 12 2 12s3.5 7 10 7c1.6 0 3.1-.4 4.4-1" />
    </svg>
  );
}

export function DownloadIcon({ size = 13, className = 'ico' }) {
  return (
    <svg {...base(size)} className={className} aria-hidden="true">
      <path d="M12 3v12" />
      <path d="m8 11 4 4 4-4" />
      <path d="M4 19h16" />
    </svg>
  );
}

// Official solid monochrome GitHub Octocat mark (never use .ico which sets fill:none)
export function GitHubIcon({ size = 18, className = '' }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      stroke="none"
      className={className}
      style={{ fill: 'currentColor', stroke: 'none', display: 'block' }}
      aria-hidden="true"
    >
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
      />
    </svg>
  );
}

// Crisp solid silhouette banana icon (instantly legible at 12-14px)
export function BananaIcon({ size = 13, className = 'ico' }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
      aria-hidden="true"
    >
      <path d="M19.5 3.6c-.4-.3-1-.1-1.2.3l-.9 1.7c-.2.4-.3.8-.4 1.3-.9 4.5-4.7 8.1-9.4 8.7-1.2.2-2.4.1-3.5-.2-.6-.2-1.2.3-1.1.9.1.4.3.7.6 1 1.9 1.7 4.4 2.7 7.2 2.7 6.1 0 11-4.9 11-11 0-1.6-.3-3.1-1-4.5-.2-.4-.7-.7-1.3-.9Z" />
    </svg>
  );
}
