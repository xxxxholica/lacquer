const SPINDLE_TEETH_ANGLES = Array.from({ length: 12 }, (_, idx) => idx * 30);

interface CdSpindleSvgProps {
  className?: string;
}

/**
 * Recessed 12-tooth CD tray center spindle rosette SVG (Server Component compatible).
 */
export function CdSpindleSvg({ className = "w-20 h-20 opacity-85" }: CdSpindleSvgProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 120 120" className={className}>
      <circle
        cx="60"
        cy="60"
        r="52"
        fill="#14171c"
        stroke="rgba(255,255,255,0.16)"
        strokeWidth="1.2"
      />
      <circle
        cx="60"
        cy="60"
        r="46"
        fill="none"
        stroke="rgba(255,255,255,0.08)"
        strokeWidth="1"
        strokeDasharray="3 2"
      />
      <circle
        cx="60"
        cy="60"
        r="20"
        fill="#22262e"
        stroke="rgba(255,255,255,0.22)"
        strokeWidth="1.2"
      />
      {SPINDLE_TEETH_ANGLES.map((deg) => (
        <line
          key={deg}
          x1="60"
          y1="44"
          x2="60"
          y2="53"
          stroke="rgba(255,255,255,0.55)"
          strokeWidth="1.8"
          strokeLinecap="round"
          transform={`rotate(${deg} 60 60)`}
        />
      ))}
      <circle
        cx="60"
        cy="60"
        r="6.5"
        fill="#111317"
        stroke="rgba(255,255,255,0.35)"
        strokeWidth="1"
      />
    </svg>
  );
}
