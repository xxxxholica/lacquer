import { CdSpindleSvg } from "@/components/ui/CdSpindleSvg";

interface DiscLoadingScreenProps {
  label?: string;
  /** Cover the parent container ("absolute" / true) or full viewport ("fixed") instead of occupying normal flow */
  overlay?: boolean | "fixed";
  /** Trigger fade-out transition before unmounting */
  fadingOut?: boolean;
}

/**
 * Pure CSS 3D spinning CD jewel case loading screen (Server Component compatible).
 */
export function DiscLoadingScreen({
  label = "LOADING DISC...",
  overlay = false,
  fadingOut = false,
}: DiscLoadingScreenProps) {
  const positionClass =
    overlay === "fixed"
      ? "fixed inset-0 z-50"
      : overlay
        ? "absolute inset-0 z-50"
        : "h-dvh w-full";

  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-hidden={fadingOut ? true : undefined}
      data-fading={fadingOut ? "true" : undefined}
      className={`${positionClass} lacquer-loading-overlay lacquer-grid-bg flex flex-col items-center justify-center overflow-hidden select-none px-4`}
    >
      <div
        aria-hidden="true"
        className="lacquer-cd3d-loading-stage flex flex-col items-center"
      >
        <div className="lacquer-cd3d-scene w-[144px] sm:w-[172px]">
          <div className="lacquer-cd3d-box lacquer-cd3d-loading-box aspect-[142/125] w-full">
            {/* FRONT FACE */}
            <div className="lacquer-cd3d-front p-[2px] lacquer-jewel-shell flex overflow-hidden">
              <div className="w-[13.5%] shrink-0 lacquer-jewel-spine border-r border-[#111111]/35 flex flex-col items-center justify-between py-1.5 px-0.5">
                <span className="w-full h-2.5 lacquer-jewel-hinge" />
                <span className="w-full h-2.5 lacquer-jewel-hinge" />
              </div>

              <div className="flex-1 min-w-0 relative lacquer-jewel-cavity bg-[#1a1d22] flex flex-col justify-end overflow-hidden">
                <div className="absolute inset-0 bottom-5 flex items-center justify-center">
                  <CdSpindleSvg className="w-12 h-12 sm:w-14 sm:h-14 opacity-85" />
                </div>

                <div className="relative z-10 mt-auto bg-white/94 border-t border-[#111111]/85 px-2 py-1.5 flex items-center justify-between gap-1">
                  <span className="font-mono text-[8px] sm:text-[9px] font-bold tracking-wider text-[#111111]">
                    LACQUER
                  </span>
                  <span className="font-mono text-[7px] sm:text-[8px] text-[#666666]">
                    12&quot;
                  </span>
                </div>

                <div className="pointer-events-none absolute left-0 inset-y-0 w-1 z-30 lacquer-jewel-seam" />
                <div className="pointer-events-none absolute inset-0 z-30 lacquer-jewel-glare" />
                <div className="pointer-events-none absolute right-0 top-1/2 -translate-y-1/2 w-[2px] h-7 z-30 lacquer-jewel-notch" />
              </div>
            </div>

            {/* BACK FACE */}
            <div className="lacquer-cd3d-back p-[2px] lacquer-jewel-shell flex overflow-hidden">
              <div className="flex-1 min-w-0 relative lacquer-jewel-cavity bg-[#FAFAFA] flex flex-col items-center justify-between p-2 sm:p-2.5 overflow-hidden">
                <div className="w-full border-b border-[#E5E5E5] pb-1 text-center">
                  <span className="font-mono text-[7px] tracking-[0.16em] text-[#666666] uppercase block">
                    LACQUER
                  </span>
                </div>

                <svg
                  aria-hidden="true"
                  viewBox="0 0 64 64"
                  className="w-9 h-9 sm:w-11 sm:h-11 my-auto"
                >
                  <circle cx="32" cy="32" r="28" fill="#111111" />
                  <circle
                    cx="32"
                    cy="32"
                    r="22"
                    fill="none"
                    stroke="rgba(255,255,255,0.22)"
                    strokeWidth="1"
                  />
                  <circle
                    cx="32"
                    cy="32"
                    r="15"
                    fill="none"
                    stroke="rgba(255,255,255,0.32)"
                    strokeWidth="1"
                  />
                  <circle cx="32" cy="32" r="7" fill="#FAFAFA" />
                  <circle cx="32" cy="32" r="2.2" fill="#111111" />
                </svg>

                <div className="w-full border-t border-[#E5E5E5] pt-1 text-center">
                  <span className="font-mono text-[7px] tracking-widest text-[#666666] uppercase block">
                    MASTER DISC
                  </span>
                </div>
              </div>

              <div className="w-[8.5%] shrink-0 lacquer-jewel-spine border-l border-[#111111]/30 flex flex-col items-center justify-between py-1.5 px-0.5">
                <span className="w-full h-2.5 lacquer-jewel-hinge" />
                <span className="w-full h-2.5 lacquer-jewel-hinge" />
              </div>
            </div>

            {/* 3D SIDES */}
            <div className="lacquer-cd3d-left flex items-center justify-center overflow-hidden pointer-events-none">
              <span className="font-mono text-[7px] font-bold tracking-[0.16em] text-[#666666] [writing-mode:vertical-rl] rotate-180 uppercase">
                LACQUER
              </span>
            </div>
            <div className="lacquer-cd3d-right pointer-events-none" />
            <div className="lacquer-cd3d-top pointer-events-none" />
            <div className="lacquer-cd3d-bottom pointer-events-none" />
          </div>
        </div>

        <div
          aria-hidden="true"
          className="lacquer-cd3d-shadow lacquer-cd3d-loading-shadow mt-5 sm:mt-6 w-[108px] sm:w-[130px] h-3"
        />
      </div>

      <span className="sr-only">{label}</span>
    </div>
  );
}
