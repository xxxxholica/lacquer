"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import {
  Check,
  Eject,
  FastForward,
  Link2,
  Pause,
  Play,
  Rewind,
} from "lucide-react";
import {
  CdCoverArtwork,
  extractDiscArtworks,
} from "@/components/gallery/CdCoverArtwork";
import { UserAvatar } from "@/components/ui/UserAvatar";
import { MAX_DISC_GROOVES } from "@/constants/presets";
import { formatProfilePath } from "@/lib/handle";
import { buildQrSvgModel } from "@/lib/qrSvg";
import {
  getMyDiscStorageSnapshot,
  hasSubstantiveDisc,
  localStorageDiscRepository,
  subscribeToMyDiscStorage,
} from "@/lib/repository/discRepository";
import type { LacquerDisc } from "@/types/lacquer";

interface ShareCdPageProps {
  routeUsername: string;
  initialCatalogDisc: LacquerDisc | null;
}

type CdFace = "front" | "back";

const AUTO_SPIN_DEG_PER_SEC = 18;
const FAST_SPIN_DEG_PER_SEC = 180;
const HOLD_THRESHOLD_MS = 160;
const REST_TILT_X = 6;
const IDLE_RESTORE_DELAY_MS = 1500;
const RX_RESTORE_RATE = 1.6;
const EDGE_SWIPE_GUARD_PX = 24;

function getNearestCoterminalAngle(current: number, targetMod: 0 | 180): number {
  const baseTurns = Math.round((current - targetMod) / 360);
  return baseTurns * 360 + targetMod;
}

const subscribeNoop = () => () => {};
const getClientOrigin = () => window.location.origin;
const getServerOrigin = () => "";

function ShareCdShowcase({ disc }: { disc: LacquerDisc }) {
  const origin = useSyncExternalStore(
    subscribeNoop,
    getClientOrigin,
    getServerOrigin
  );

  const [reducedMotion] = useState(() =>
    typeof window !== "undefined"
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
      : false
  );
  const [isAutoRotating, setIsAutoRotating] = useState(() => !reducedMotion);
  const [shuttleDir, setShuttleDir] = useState<-1 | 0 | 1>(0);
  const [activeFace, setActiveFace] = useState<CdFace>("front");
  const [copyState, setCopyState] = useState<"idle" | "copied" | "error">("idle");
  const [statusMessage, setStatusMessage] = useState("");

  const boxRef = useRef<HTMLDivElement | null>(null);
  const shadowRef = useRef<HTMLDivElement | null>(null);
  const lastFaceRef = useRef<CdFace>("front");
  const lastDragAtRef = useRef(0);
  const angleRef = useRef({
    rx: reducedMotion ? 0 : REST_TILT_X,
    ry: reducedMotion ? 0 : -14,
  });
  const dragRef = useRef<{
    pointerId: number;
    lastX: number;
    lastY: number;
    moved: number;
  } | null>(null);
  const shuttleMetaRef = useRef<{
    dir: -1 | 1;
    startedAt: number;
    didHoldSpin: boolean;
  } | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const lastAnnouncementRef = useRef("");

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const profilePath = formatProfilePath(disc.username);
  const shareUrl = origin ? `${origin}${profilePath}` : "";
  const qrModel = useMemo(
    () => (shareUrl ? buildQrSvgModel(shareUrl) : null),
    [shareUrl]
  );
  const artworks = useMemo(
    () => extractDiscArtworks(disc.nodes, 4),
    [disc.nodes]
  );
  const countFormatted = String(disc.nodes.length).padStart(2, "0");
  const bioLine =
    disc.bio?.trim() ||
    (disc.nodes.length === 0
      ? "まだ曲が刻まれていません"
      : `${disc.nodes.length}曲の系譜原盤`);

  const applyTransform = useCallback(
    (rx: number, ry: number, instant: boolean) => {
      angleRef.current = { rx, ry };
      const rxRad = (rx * Math.PI) / 180;
      const ryRad = (ry * Math.PI) / 180;
      const nz = Math.cos(rxRad) * Math.cos(ryRad);
      const nextFace: CdFace = nz < 0 ? "back" : "front";
      if (nextFace !== lastFaceRef.current) {
        lastFaceRef.current = nextFace;
        setActiveFace(nextFace);
      }

      const box = boxRef.current;
      if (box) {
        if (instant) {
          box.dataset.instant = "true";
        } else {
          delete box.dataset.instant;
        }
        box.style.setProperty("--cd-rx", `${rx.toFixed(2)}deg`);
        box.style.setProperty("--cd-ry", `${ry.toFixed(2)}deg`);
        const glareX = Math.max(
          5,
          Math.min(
            95,
            50 + Math.sin(ryRad) * 38 - Math.sin(rxRad) * 14
          )
        );
        box.style.setProperty("--cd-glare-x", `${glareX.toFixed(1)}%`);
      }

      const shadow = shadowRef.current;
      if (shadow) {
        if (instant) {
          shadow.dataset.instant = "true";
        } else {
          delete shadow.dataset.instant;
        }
        const faceWidthRatio = 0.35 + 0.65 * Math.abs(Math.cos(ryRad));
        shadow.style.transform = `scaleX(${faceWidthRatio.toFixed(3)})`;
      }
    },
    []
  );

  // Continuous turntable auto-rotation (with gradual X-axis self-righting) & shuttle hold
  useEffect(() => {
    if (!isAutoRotating && shuttleDir === 0) return;

    let rafId = 0;
    let lastTime = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;

      const shuttle = shuttleMetaRef.current;
      if (shuttleDir !== 0 && shuttle) {
        if (now - shuttle.startedAt >= HOLD_THRESHOLD_MS) {
          shuttle.didHoldSpin = true;
          const { rx, ry } = angleRef.current;
          const nextRy = ry + shuttle.dir * FAST_SPIN_DEG_PER_SEC * dt;
          applyTransform(rx, nextRy, true);
        }
      } else if (isAutoRotating && !dragRef.current) {
        const { rx, ry } = angleRef.current;
        const nextRy = ry + AUTO_SPIN_DEG_PER_SEC * dt;
        let nextRx = rx;

        if (now - lastDragAtRef.current >= IDLE_RESTORE_DELAY_MS) {
          const targetRx = getNearestCoterminalAngle(rx, 0) + REST_TILT_X;
          const diff = targetRx - rx;
          nextRx =
            Math.abs(diff) < 0.08
              ? targetRx
              : rx + diff * (1 - Math.exp(-dt * RX_RESTORE_RATE));
        }

        applyTransform(nextRx, nextRy, true);
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [isAutoRotating, shuttleDir, applyTransform]);

  const snapToFace = (face: CdFace) => {
    const nextRx = getNearestCoterminalAngle(angleRef.current.rx, 0);
    const targetMod = face === "front" ? 0 : 180;
    const nextRy = getNearestCoterminalAngle(angleRef.current.ry, targetMod);
    applyTransform(nextRx, nextRy, false);
  };

  const stepRotate = (dir: -1 | 1) => {
    if (isAutoRotating) {
      applyTransform(
        angleRef.current.rx,
        angleRef.current.ry + dir * 180,
        true
      );
      return;
    }

    const nextRx = getNearestCoterminalAngle(angleRef.current.rx, 0);
    const targetMod = lastFaceRef.current === "front" ? 180 : 0;
    let nextRy = getNearestCoterminalAngle(angleRef.current.ry, targetMod);
    if (dir > 0 && nextRy <= angleRef.current.ry) {
      nextRy += 360;
    } else if (dir < 0 && nextRy >= angleRef.current.ry) {
      nextRy -= 360;
    }
    applyTransform(nextRx, nextRy, false);
  };

  const handleShuttlePointerDown = (
    dir: -1 | 1,
    e: React.PointerEvent<HTMLButtonElement>
  ) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    shuttleMetaRef.current = {
      dir,
      startedAt: performance.now(),
      didHoldSpin: false,
    };
    setShuttleDir(dir);
  };

  const handleShuttlePointerUp = () => {
    const meta = shuttleMetaRef.current;
    shuttleMetaRef.current = null;
    setShuttleDir(0);
    if (meta && !meta.didHoldSpin) {
      stepRotate(meta.dir);
    }
  };

  const handleShuttlePointerCancel = () => {
    shuttleMetaRef.current = null;
    setShuttleDir(0);
  };

  const handleShuttleKeyDown = (
    dir: -1 | 1,
    e: React.KeyboardEvent<HTMLButtonElement>
  ) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      stepRotate(dir);
    }
  };

  const announceStatus = (baseMessage: string) => {
    let nextMessage = baseMessage;
    if (nextMessage === lastAnnouncementRef.current) {
      nextMessage += "\u00A0";
    }
    lastAnnouncementRef.current = nextMessage;
    setStatusMessage("");
    window.requestAnimationFrame(() => {
      setStatusMessage(nextMessage);
    });
  };

  const handleCopyUrl = async () => {
    const targetUrl =
      shareUrl ||
      (typeof window !== "undefined"
        ? `${window.location.origin}${profilePath}`
        : profilePath);
    if (!targetUrl) return;

    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }

    try {
      await navigator.clipboard.writeText(targetUrl);
      setCopyState("copied");
      announceStatus("コピーしました");
    } catch {
      setCopyState("error");
      announceStatus("コピーに失敗しました");
    }

    copyTimerRef.current = window.setTimeout(() => {
      copyTimerRef.current = null;
      setCopyState("idle");
      setStatusMessage("");
    }, 2000);
  };

  return (
    <div className="h-dvh w-full flex flex-col overflow-hidden bg-[#FAFAFA]">
      {/* Unified Header matching HeaderBar: LACQUER / @username .... QR */}
      <header className="h-11 px-3 lg:px-4 bg-white border-b border-[#111111] flex items-center justify-between gap-2.5 shrink-0 z-30">
        <div className="flex items-center gap-2 min-w-0">
          <Link
            href="/"
            className="font-mono text-xs font-bold tracking-wider text-[#111111] hover:underline whitespace-nowrap shrink-0"
          >
            LACQUER
          </Link>
          <span
            aria-hidden="true"
            className="font-mono text-xs text-[#888888] shrink-0"
          >
            /
          </span>
          <h1 className="min-w-0 flex items-center">
            <Link
              href={profilePath}
              aria-label={`@${disc.username} の原盤に戻る`}
              className="px-1.5 py-0.5 border border-transparent hover:border-[#111111] bg-white text-[#111111] inline-flex items-center gap-1.5 min-w-0 font-mono text-xs font-bold tracking-wider transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111]"
            >
              <UserAvatar
                username={disc.username}
                avatarUrl={disc.avatarUrl}
                sizeClass="w-5 h-5"
                decorative={true}
              />
              <span className="whitespace-nowrap truncate">@{disc.username}</span>
            </Link>
          </h1>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="font-mono text-[11px] font-semibold tracking-wider text-[#111111]">
            QR
          </span>
        </div>
      </header>

      {/* Full-Screen 3D Interactive Canvas */}
      <main
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          // Preserve OS left/right edge swipe-back gestures on touch devices
          if (
            e.pointerType === "touch" &&
            (e.clientX < EDGE_SWIPE_GUARD_PX ||
              e.clientX > window.innerWidth - EDGE_SWIPE_GUARD_PX)
          ) {
            return;
          }
          e.currentTarget.setPointerCapture(e.pointerId);
          dragRef.current = {
            pointerId: e.pointerId,
            lastX: e.clientX,
            lastY: e.clientY,
            moved: 0,
          };
        }}
        onPointerMove={(e) => {
          const drag = dragRef.current;
          if (!drag || drag.pointerId !== e.pointerId) return;
          const stepDx = e.clientX - drag.lastX;
          const stepDy = e.clientY - drag.lastY;
          drag.lastX = e.clientX;
          drag.lastY = e.clientY;
          drag.moved += Math.hypot(stepDx, stepDy);
          lastDragAtRef.current = performance.now();
          const nextRx = angleRef.current.rx - stepDy * 0.55;
          const ySign = Math.cos((nextRx * Math.PI) / 180) >= 0 ? 1 : -1;
          const nextRy = angleRef.current.ry + stepDx * 0.55 * ySign;
          applyTransform(nextRx, nextRy, true);
        }}
        onPointerUp={(e) => {
          const drag = dragRef.current;
          if (!drag || drag.pointerId !== e.pointerId) return;
          const wasTap = drag.moved < 6;
          dragRef.current = null;
          if (wasTap) {
            setIsAutoRotating(false);
            snapToFace(lastFaceRef.current === "front" ? "back" : "front");
          } else {
            lastDragAtRef.current = performance.now();
            applyTransform(angleRef.current.rx, angleRef.current.ry, false);
          }
        }}
        onPointerCancel={(e) => {
          const drag = dragRef.current;
          if (!drag || drag.pointerId !== e.pointerId) return;
          dragRef.current = null;
          lastDragAtRef.current = performance.now();
          applyTransform(angleRef.current.rx, angleRef.current.ry, false);
        }}
        className="relative flex-1 min-h-0 lacquer-grid-bg px-4 pt-4 pb-16 sm:px-8 sm:pt-6 sm:pb-20 flex flex-col items-center justify-center overflow-hidden touch-none select-none cursor-grab active:cursor-grabbing"
      >
        <div className="lacquer-cd3d-scene w-[min(540px,88vw,calc((100dvh-150px)*1.136))]">
          <div
            ref={boxRef}
            role="group"
            tabIndex={0}
            aria-label={`@${disc.username} の3D CDケース。ドラッグまたは矢印キーで360度回転、タップまたはEnterで自動回転を止めて表裏を切り替えます。現在${activeFace === "front" ? "ジャケット面" : "QRコード面"}`}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                setIsAutoRotating(false);
                snapToFace(lastFaceRef.current === "front" ? "back" : "front");
                return;
              }
              if (e.key === "ArrowLeft") {
                e.preventDefault();
                setIsAutoRotating(false);
                applyTransform(
                  angleRef.current.rx,
                  angleRef.current.ry - 30,
                  false
                );
                return;
              }
              if (e.key === "ArrowRight") {
                e.preventDefault();
                setIsAutoRotating(false);
                applyTransform(
                  angleRef.current.rx,
                  angleRef.current.ry + 30,
                  false
                );
                return;
              }
              if (e.key === "ArrowUp") {
                e.preventDefault();
                setIsAutoRotating(false);
                applyTransform(
                  angleRef.current.rx + 30,
                  angleRef.current.ry,
                  false
                );
                return;
              }
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setIsAutoRotating(false);
                applyTransform(
                  angleRef.current.rx - 30,
                  angleRef.current.ry,
                  false
                );
              }
            }}
            className="lacquer-cd3d-box aspect-[142/125] w-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-6 focus-visible:outline-[#111111]"
          >
            {/* FRONT FACE: CD Jewel Case Cover (mirrors Home Gallery card) */}
            <div
              aria-hidden={activeFace !== "front" ? true : undefined}
              className="lacquer-cd3d-front p-[3px] lacquer-jewel-shell flex overflow-hidden"
            >
              {/* Ribbed Plastic Spine + Hinges */}
              <div
                aria-hidden="true"
                className="w-[13.5%] shrink-0 lacquer-jewel-spine border-r border-[#111111]/35 flex flex-col items-center justify-between py-2.5 px-1 relative"
              >
                <span className="w-full h-4 lacquer-jewel-hinge" />
                <span className="px-0.5 py-1 bg-white/85 border border-[#111111]/25 font-mono text-[9px] sm:text-[10px] font-bold tracking-wider text-[#111111] [writing-mode:vertical-rl] rotate-180 tabular-nums">
                  {countFormatted}/{MAX_DISC_GROOVES}
                </span>
                <span className="w-full h-4 lacquer-jewel-hinge" />
              </div>

              {/* Front Booklet Cavity + Artwork + Obi Strip + Glare */}
              <div className="flex-1 min-w-0 relative lacquer-jewel-cavity bg-[#14161a] flex flex-col justify-end overflow-hidden">
                <div className="absolute inset-0">
                  <CdCoverArtwork artworks={artworks} grayscaleHover={false} />
                </div>

                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-0 left-[17%] w-6 h-[5px] z-20 lacquer-jewel-tab-top"
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-0 right-[17%] w-6 h-[5px] z-20 lacquer-jewel-tab-top"
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute bottom-0 left-[17%] w-6 h-[5px] z-20 lacquer-jewel-tab-bottom"
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute bottom-0 right-[17%] w-6 h-[5px] z-20 lacquer-jewel-tab-bottom"
                />

                <div className="relative z-10 mt-auto bg-white/94 border-t border-[#111111]/85 px-3 sm:px-3.5 py-2.5 sm:py-3 flex items-center gap-3">
                  <UserAvatar
                    username={disc.username}
                    avatarUrl={disc.avatarUrl}
                    sizeClass="w-10 h-10 sm:w-12 sm:h-12"
                    decorative={true}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="font-mono text-xs sm:text-sm font-bold text-[#111111] truncate">
                      @{disc.username}
                    </p>
                    <p className="text-[11px] sm:text-xs text-[#444444] leading-snug truncate mt-0.5">
                      {bioLine}
                    </p>
                  </div>
                </div>

                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute left-0 inset-y-0 w-1.5 z-30 lacquer-jewel-seam"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 z-30 lacquer-jewel-glare"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 z-30 lacquer-cd3d-dynamic-glare"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute right-0 top-1/2 -translate-y-1/2 w-[3px] h-14 z-30 lacquer-jewel-notch"
                />
              </div>
            </div>

            {/* BACK FACE: Scannable QR Code Back Inlay */}
            <div
              aria-hidden={activeFace !== "back" ? true : undefined}
              className="lacquer-cd3d-back p-[3px] lacquer-jewel-shell flex overflow-hidden"
            >
              <div className="flex-1 min-w-0 relative lacquer-jewel-cavity bg-[#FAFAFA] flex flex-col justify-between p-3.5 sm:p-5 overflow-hidden">
                {/* Back Inlay Header */}
                <div className="flex items-center justify-between gap-2 border-b border-[#E5E5E5] pb-1.5 sm:pb-2">
                  <span className="font-mono text-[8px] sm:text-[10px] font-semibold tracking-[0.16em] text-[#666666] uppercase">
                    LACQUER // MASTER DISC
                  </span>
                  <span className="font-mono text-[9px] sm:text-[11px] font-bold text-[#111111] tabular-nums">
                    {countFormatted}/{MAX_DISC_GROOVES}
                  </span>
                </div>

                {/* High-Contrast QR Code Card (no washing glare over finder patterns) */}
                <div className="my-auto mx-auto bg-white border border-[#111111] p-2 sm:p-2.5 shadow-[2px_2px_0px_#111111]">
                  {qrModel ? (
                    <svg
                      role="img"
                      aria-label={`@${disc.username} の共有QRコード`}
                      viewBox={qrModel.viewBox}
                      shapeRendering="crispEdges"
                      className="w-[156px] h-[156px] sm:w-[228px] sm:h-[228px] block"
                    >
                      <rect
                        x="-4"
                        y="-4"
                        width={qrModel.size + 8}
                        height={qrModel.size + 8}
                        fill="#FFFFFF"
                      />
                      <path d={qrModel.pathData} fill="#111111" />
                    </svg>
                  ) : (
                    <div className="w-[156px] h-[156px] sm:w-[228px] sm:h-[228px] flex items-center justify-center font-mono text-[10px] text-[#666666]">
                      QR
                    </div>
                  )}
                </div>

                {/* Back Inlay Footer */}
                <div className="flex items-center justify-between gap-2 border-t border-[#E5E5E5] pt-1.5 sm:pt-2">
                  <span className="font-mono text-[11px] sm:text-xs font-bold text-[#111111] truncate">
                    @{disc.username}
                  </span>
                  <span className="font-mono text-[8px] sm:text-[10px] font-semibold tracking-widest text-[#666666] uppercase shrink-0">
                    SCAN TO PLAY
                  </span>
                </div>

                {/* Subtle edge-only polycarbonate rim reflection */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 shadow-[inset_1px_1px_0_rgba(255,255,255,0.85),inset_-1px_-1px_0_rgba(15,23,42,0.18)]"
                />
              </div>

              {/* Matching Right-Side Plastic Spine Edge when flipped 180deg */}
              <div
                aria-hidden="true"
                className="w-[8.5%] shrink-0 lacquer-jewel-spine border-l border-[#111111]/30 flex flex-col items-center justify-between py-2.5 px-0.5"
              >
                <span className="w-full h-3.5 lacquer-jewel-hinge" />
                <span className="w-full h-3.5 lacquer-jewel-hinge" />
              </div>
            </div>

            {/* LEFT 3D SPINE: Printed Paper Insert inside Clear Shell */}
            <div
              aria-hidden="true"
              className="lacquer-cd3d-left flex flex-col items-center justify-between py-4 px-0.5 overflow-hidden select-none pointer-events-none"
            >
              <span className="font-mono text-[8px] sm:text-[9px] font-bold tracking-[0.2em] text-[#666666] [writing-mode:vertical-rl] rotate-180 uppercase">
                LACQUER
              </span>
              <span className="font-mono text-[8px] sm:text-[10px] font-bold tracking-wider text-[#111111] [writing-mode:vertical-rl] rotate-180 truncate max-h-[58%]">
                @{disc.username}
              </span>
              <span className="font-mono text-[8px] sm:text-[9px] font-semibold text-[#666666] [writing-mode:vertical-rl] rotate-180 tabular-nums">
                {countFormatted}/{MAX_DISC_GROOVES}
              </span>
            </div>

            {/* RIGHT / TOP / BOTTOM 3D POLYCARBONATE EDGES */}
            <div
              aria-hidden="true"
              className="lacquer-cd3d-right pointer-events-none"
            />
            <div
              aria-hidden="true"
              className="lacquer-cd3d-top pointer-events-none"
            />
            <div
              aria-hidden="true"
              className="lacquer-cd3d-bottom pointer-events-none"
            />
          </div>
        </div>

        {/* Dynamic Contact Shadow beneath Floating CD */}
        <div
          ref={shadowRef}
          aria-hidden="true"
          className="lacquer-cd3d-shadow mt-6 sm:mt-8 w-[260px] sm:w-[400px] h-4"
        />

        {/* On-Canvas Controls: [Play/Pause | RW | FF | Eject] + Standalone [Copy Link] */}
        <div
          onPointerDown={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
          className="absolute bottom-5 sm:bottom-7 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2.5"
        >
          <div
            role="toolbar"
            aria-label="3D CDコントロール"
            className="inline-flex items-center border border-[#111111] bg-white shadow-[3px_3px_0px_#111111]"
          >
            <button
              type="button"
              onClick={() => {
                if (!isAutoRotating) {
                  lastDragAtRef.current = 0;
                }
                setIsAutoRotating((v) => !v);
              }}
              aria-label={
                isAutoRotating ? "自動回転を一時停止" : "自動回転を再生"
              }
              title={isAutoRotating ? "一時停止" : "再生"}
              className={`w-10 h-9 inline-flex items-center justify-center transition-colors active:scale-[0.96] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#111111] ${
                isAutoRotating
                  ? "bg-[#DC2626] text-white hover:bg-[#B91C1C]"
                  : "bg-[#15803D] text-white hover:bg-[#166534]"
              }`}
            >
              {isAutoRotating ? (
                <Pause className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Play className="w-4 h-4 ml-0.5" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onPointerDown={(e) => handleShuttlePointerDown(-1, e)}
              onPointerUp={handleShuttlePointerUp}
              onPointerCancel={handleShuttlePointerCancel}
              onKeyDown={(e) => handleShuttleKeyDown(-1, e)}
              aria-label="早戻し回転"
              title="クリックで反転 / 長押しで早戻し"
              className={`w-10 h-9 border-l border-[#111111] inline-flex items-center justify-center transition-colors active:scale-[0.96] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#111111] ${
                shuttleDir === -1
                  ? "bg-[#111111] text-white"
                  : "bg-white text-[#111111] hover:bg-[#F5F5F5]"
              }`}
            >
              <Rewind className="w-4 h-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onPointerDown={(e) => handleShuttlePointerDown(1, e)}
              onPointerUp={handleShuttlePointerUp}
              onPointerCancel={handleShuttlePointerCancel}
              onKeyDown={(e) => handleShuttleKeyDown(1, e)}
              aria-label="早送り回転"
              title="クリックで反転 / 長押しで早送り"
              className={`w-10 h-9 border-l border-[#111111] inline-flex items-center justify-center transition-colors active:scale-[0.96] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#111111] ${
                shuttleDir === 1
                  ? "bg-[#111111] text-white"
                  : "bg-white text-[#111111] hover:bg-[#F5F5F5]"
              }`}
            >
              <FastForward className="w-4 h-4" aria-hidden="true" />
            </button>

            <Link
              href={profilePath}
              aria-label={`元のページへ戻る (/@${disc.username})`}
              title="EJECT / 元のページへ戻る"
              className="w-10 h-9 border-l border-[#111111] bg-white text-[#111111] hover:bg-[#111111] hover:text-white inline-flex items-center justify-center transition-colors active:scale-[0.96] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#111111]"
            >
              <Eject className="w-4 h-4" aria-hidden="true" />
            </Link>
          </div>

          <div className="relative">
            <button
              type="button"
              onClick={handleCopyUrl}
              aria-label={`ページURLをコピー (${profilePath})`}
              title="URLをコピー"
              className={`w-10 h-9 border border-[#111111] shadow-[3px_3px_0px_#111111] inline-flex items-center justify-center transition-colors active:scale-[0.96] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111] ${
                copyState === "copied"
                  ? "bg-[#111111] text-white"
                  : copyState === "error"
                    ? "bg-[#DC2626] text-white"
                    : "bg-white text-[#111111] hover:bg-[#111111] hover:text-white"
              }`}
            >
              {copyState === "copied" ? (
                <Check className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Link2 className="w-4 h-4" aria-hidden="true" />
              )}
            </button>

            <span
              role="status"
              aria-live="polite"
              className={`pointer-events-none absolute left-1/2 -translate-x-1/2 -top-8 px-2 py-0.5 border border-[#111111] bg-[#111111] text-white font-mono text-[10px] whitespace-nowrap transition-opacity duration-150 ${
                statusMessage ? "opacity-100" : "opacity-0"
              }`}
            >
              {statusMessage}
            </span>
          </div>
        </div>
      </main>
    </div>
  );
}

export function ShareCdPage({
  routeUsername,
  initialCatalogDisc,
}: ShareCdPageProps) {
  const storageSnapshot = useSyncExternalStore(
    subscribeToMyDiscStorage,
    getMyDiscStorageSnapshot,
    () => null
  );
  const isClient = storageSnapshot !== null;

  const { hasOwnDisc, resolvedDisc, notFound } = useMemo(() => {
    if (!isClient) {
      return {
        hasOwnDisc: false,
        resolvedDisc: initialCatalogDisc,
        notFound: false,
      };
    }

    void storageSnapshot;
    const savedMine = localStorageDiscRepository.loadMyDisc();
    const hasOwn = hasSubstantiveDisc(savedMine);
    const found = localStorageDiscRepository.findDiscByUsername(routeUsername);
    const disc = found?.disc ?? initialCatalogDisc ?? null;

    return {
      hasOwnDisc: hasOwn,
      resolvedDisc: disc,
      notFound: disc === null,
    };
  }, [isClient, storageSnapshot, routeUsername, initialCatalogDisc]);

  if (!isClient && !initialCatalogDisc) {
    return (
      <div className="h-dvh w-full bg-[#FAFAFA] flex items-center justify-center font-mono text-xs text-[#666666]">
        LOADING DISC...
      </div>
    );
  }

  if (notFound || !resolvedDisc) {
    return (
      <div className="min-h-dvh w-full flex flex-col bg-[#FAFAFA] text-[#111111]">
        <header className="h-11 px-3 lg:px-4 bg-white border-b border-[#111111] flex items-center justify-between gap-2.5">
          <Link
            href="/"
            className="font-mono text-xs font-bold tracking-wider text-[#111111] hover:underline"
          >
            LACQUER
          </Link>
          <Link
            href="/studio"
            className="px-2.5 py-1 border border-[#111111] bg-[#111111] text-white font-mono text-[10px] tracking-wider"
          >
            {hasOwnDisc ? "自分の原盤" : "新規作成"}
          </Link>
        </header>

        <main className="flex-1 lacquer-grid-bg flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white border-2 border-[#111111] shadow-[6px_6px_0px_#111111] p-6">
            <p className="font-mono text-[10px] tracking-widest text-[#666666] uppercase">
              404 / DISC NOT FOUND
            </p>
            <h1 className="text-lg font-bold text-[#111111] mt-1">
              @{routeUsername} の原盤が見つかりません
            </h1>
            <p className="text-xs text-[#555555] leading-relaxed mt-2">
              URLに誤りがあるか、まだこのユーザー名の原盤が登録されていません。
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <Link
                href="/"
                className="px-4 py-2 bg-[#111111] text-white text-xs font-bold tracking-wider hover:bg-[#333333]"
              >
                トップギャラリーへ
              </Link>
              <Link
                href="/studio"
                className="px-4 py-2 border border-[#111111] bg-white text-[#111111] text-xs font-bold tracking-wider hover:bg-[#FAFAFA]"
              >
                {hasOwnDisc ? "自分の原盤を開く" : "新規作成"}
              </Link>
            </div>
          </div>
        </main>
      </div>
    );
  }

  return <ShareCdShowcase disc={resolvedDisc} />;
}
