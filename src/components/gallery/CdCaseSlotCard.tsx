"use client";

import Link from "next/link";

const SPINDLE_TEETH_ANGLES = Array.from({ length: 12 }, (_, idx) => idx * 30);

function BlueprintTraySvg({ interactive }: { interactive: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 160 160"
      className={`w-[68%] h-[68%] max-w-[164px] max-h-[164px] pointer-events-none select-none transition-colors ${
        interactive
          ? "text-[#8C8C8C]/60 group-hover:text-[#111111]/45"
          : "text-[#8C8C8C]/55"
      }`}
    >
      {/* Outer CD disc perimeter */}
      <circle
        cx="80"
        cy="80"
        r="70"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
      />
      {/* Subtle data-groove dashed guide */}
      <circle
        cx="80"
        cy="80"
        r="58"
        fill="none"
        stroke="currentColor"
        strokeWidth="1"
        strokeDasharray="4 4"
      />
      {/* Inner mirror band */}
      <circle
        cx="80"
        cy="80"
        r="27"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.2"
      />
      {/* 12-tooth center spindle rosette */}
      {SPINDLE_TEETH_ANGLES.map((deg) => (
        <line
          key={deg}
          x1="80"
          y1="57"
          x2="80"
          y2="67"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          transform={`rotate(${deg} 80 80)`}
        />
      ))}
      {/* Center spindle hole */}
      <circle
        cx="80"
        cy="80"
        r="9"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.3"
      />
    </svg>
  );
}

/**
 * Architectural CD jewel-case wireframe matching CdJewelCaseCard's exact 142:125
 * proportion, 13.5% ribbed spine, hinge knuckles, 4 booklet tabs, and tray spindle.
 */
function BlueprintCaseLayout({
  slotNumber,
  interactive,
}: {
  slotNumber: number;
  interactive: boolean;
}) {
  const spineLabel = String(slotNumber).padStart(2, "0");

  const spineBorderClass = interactive
    ? "border-[#A3A3A3] group-hover:border-[#111111]/60"
    : "border-[#A3A3A3]";

  const detailBorderClass = interactive
    ? "border-[#ADADAD] group-hover:border-[#111111]/65"
    : "border-[#ADADAD]";

  const spineRibStyle = {
    backgroundImage:
      "repeating-linear-gradient(to bottom, transparent 0px, transparent 4px, rgba(17, 17, 17, 0.06) 4px, rgba(17, 17, 17, 0.06) 5.2px)",
  };

  return (
    <div className="w-full h-full p-[3px] flex overflow-hidden">
      {/* Left 13.5% Ribbed Spine Wireframe + Hinges + Vertical Slot Tag */}
      <div
        aria-hidden="true"
        style={spineRibStyle}
        className={`w-[13.5%] shrink-0 border-r ${spineBorderClass} flex flex-col items-center justify-between py-1.5 px-1 relative transition-colors`}
      >
        <span
          className={`w-full h-3 border ${detailBorderClass} bg-white/90 transition-colors`}
        />
        <span
          className={`px-0.5 py-1 border ${detailBorderClass} bg-white/95 font-mono text-[8.5px] font-bold tracking-wider [writing-mode:vertical-rl] rotate-180 tabular-nums transition-colors ${
            interactive
              ? "text-[#767676] group-hover:text-[#111111]"
              : "text-[#767676]"
          }`}
        >
          {spineLabel}
        </span>
        <span
          className={`w-full h-3 border ${detailBorderClass} bg-white/90 transition-colors`}
        />
      </div>

      {/* Right 86.5% Booklet / Tray Cavity Wireframe */}
      <div className="flex-1 min-w-0 relative flex items-center justify-center overflow-hidden">
        {/* 4 Molded Booklet Retainer Tab Outlines */}
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute top-0 left-[17%] w-5 h-[5px] border-x border-b ${detailBorderClass} bg-white/90 transition-colors`}
        />
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute top-0 right-[17%] w-5 h-[5px] border-x border-b ${detailBorderClass} bg-white/90 transition-colors`}
        />
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute bottom-0 left-[17%] w-5 h-[5px] border-x border-t ${detailBorderClass} bg-white/90 transition-colors`}
        />
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute bottom-0 right-[17%] w-5 h-[5px] border-x border-t ${detailBorderClass} bg-white/90 transition-colors`}
        />

        {/* Right Thumb-Opening Notch Outline */}
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute right-0 top-1/2 -translate-y-1/2 w-[4px] h-10 border-y border-l ${detailBorderClass} bg-white/90 transition-colors`}
        />

        {/* Centered Wireframe CD Tray & Spindle */}
        <div
          aria-hidden="true"
          className="absolute inset-0 flex items-center justify-center pointer-events-none"
        >
          <BlueprintTraySvg interactive={interactive} />
        </div>
      </div>
    </div>
  );
}

const INTERACTIVE_SLOT_CLASS =
  "group aspect-[142/125] w-full text-left border-[1.5px] border-[#969696] hover:border-[#111111] bg-white/75 hover:bg-white hover:shadow-[3px_3px_0px_#111111] cursor-pointer transition-[border-color,background-color,box-shadow,transform] duration-150 active:scale-[0.985] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#111111]";

interface EmptyDiscSlotCardProps {
  slotNumber: number;
  /** Keep visible on mobile (e.g. slot 01 when a shelf has 0 discs) */
  showOnMobile?: boolean;
  /** Optional link action when clicking this empty slot */
  href?: string;
  /** Optional button action when clicking this empty slot */
  onClick?: () => void;
  /** Accessible name when interactive */
  actionLabel?: string;
}

export function EmptyDiscSlotCard({
  slotNumber,
  showOnMobile = false,
  href,
  onClick,
  actionLabel,
}: EmptyDiscSlotCardProps) {
  const visibilityClass = showOnMobile ? "block" : "hidden md:block";

  if (href) {
    return (
      <Link
        href={href}
        aria-label={actionLabel}
        title={actionLabel}
        className={`${visibilityClass} ${INTERACTIVE_SLOT_CLASS}`}
      >
        <BlueprintCaseLayout slotNumber={slotNumber} interactive={true} />
      </Link>
    );
  }

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={actionLabel}
        title={actionLabel}
        className={`${visibilityClass} ${INTERACTIVE_SLOT_CLASS}`}
      >
        <BlueprintCaseLayout slotNumber={slotNumber} interactive={true} />
      </button>
    );
  }

  return (
    <div
      aria-hidden="true"
      className={`${visibilityClass} aspect-[142/125] w-full border-[1.5px] border-[#969696] bg-white/75 select-none`}
    >
      <BlueprintCaseLayout slotNumber={slotNumber} interactive={false} />
    </div>
  );
}
