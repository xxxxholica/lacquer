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
import { useRouter } from "next/navigation";
import {
  Check,
  Download,
  Eject,
  FastForward,
  Link2,
  Loader2,
  Pause,
  Play,
  Rewind,
} from "lucide-react";
import {
  CdCoverArtwork,
  extractDiscArtworks,
} from "@/components/gallery/CdCoverArtwork";
import { DiscNotFoundView } from "@/components/disc/DiscNotFoundView";
import { HeaderBar } from "@/components/layout/HeaderBar";
import { DiscLoadingScreen } from "@/components/ui/DiscLoadingScreen";
import { UserAvatar } from "@/components/ui/UserAvatar";
import { MAX_DISC_GROOVES } from "@/constants/presets";
import { useIsDesktop } from "@/hooks/useIsDesktop";
import { copyTextToClipboard } from "@/lib/clipboard";
import { markSkipDiscIntro, setActiveQrUsername } from "@/lib/discIntroState";
import { formatDiscSpineCountLabel } from "@/lib/discPlates";
import {
  COVER_STYLE_SPECS,
  resolveCaseColor,
  resolveCoverStyle,
} from "@/lib/discTheme";
import { formatFeaturedTrackLine } from "@/lib/featuredTrack";
import {
  formatDiscHref,
  formatProfileQrPath,
  formatSharedDiscPath,
  formatSharedQrPath,
  type DiscRouteRef,
} from "@/lib/handle";
import { setCachedHydratedDisc } from "@/lib/hydratedDiscCache";
import { generateJacketPng } from "@/lib/jacketExport";
import { encodePortableDiscPayload, toPortableDisc } from "@/lib/portableDisc";
import { buildQrSvgModel } from "@/lib/qrSvg";
import {
  getMyDiscStorageSnapshot,
  localStorageDiscRepository,
  subscribeToMyDiscStorage,
} from "@/lib/repository/discRepository";
import { createShortShareUrl, type ShortShareRecord } from "@/lib/shareApi";
import type { LacquerDisc } from "@/types/lacquer";

interface ShareCdPageProps {
  routeRef: DiscRouteRef;
  routeUsername?: string;
  createdDiscId?: string;
  savedDiscId?: string;
  isNewDraft?: boolean;
  initialCatalogDisc?: LacquerDisc | null;
  sharedDisc?: LacquerDisc | null;
  sharedPayload?: string;
}

type CdFace = "front" | "back";

type ShortShareResult =
  | { key: string; status: "ready"; record: ShortShareRecord }
  | { key: string; status: "unavailable"; error: string };

const AUTO_SPIN_DEG_PER_SEC = 18;
const FAST_SPIN_DEG_PER_SEC = 180;
const HOLD_THRESHOLD_MS = 160;
const REST_TILT_X = 6;
const INITIAL_QR_RY = 166;
const IDLE_RESTORE_DELAY_MS = 1500;
const RX_RESTORE_RATE = 1.6;
const EDGE_SWIPE_GUARD_PX = 24;
const CLEAR_FACE_NZ_THRESHOLD = 0.35;

function getNearestCoterminalAngle(current: number, targetMod: 0 | 180): number {
  const baseTurns = Math.round((current - targetMod) / 360);
  return baseTurns * 360 + targetMod;
}

function getFaceNormalZ(rx: number, ry: number): number {
  return Math.cos((rx * Math.PI) / 180) * Math.cos((ry * Math.PI) / 180);
}

/**
 * Resolves the target face on a single tap/click:
 * - If a face is clearly visible (|nz| >= 0.35), flip to the opposite face.
 * - If the case is currently nearly edge-on while rotating, finish turning to
 *   the opposite of the last clearly visible face instead of snapping back.
 */
function resolveTapTargetFace(
  rx: number,
  ry: number,
  lastStableFace: CdFace
): CdFace {
  const nz = getFaceNormalZ(rx, ry);
  if (Math.abs(nz) >= CLEAR_FACE_NZ_THRESHOLD) {
    return nz < 0 ? "front" : "back";
  }
  return lastStableFace === "front" ? "back" : "front";
}

function ShareCdShowcase({
  disc,
  routeRef,
  sharedPayload,
  isSaved = false,
  onToggleSave,
  saveStatusMessage = "",
}: {
  disc: LacquerDisc;
  routeRef: DiscRouteRef;
  sharedPayload?: string;
  isSaved?: boolean;
  onToggleSave?: () => void;
  saveStatusMessage?: string;
}) {
  const isDesktop = useIsDesktop();
  const [reducedMotion] = useState(() =>
    typeof window !== "undefined"
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
      : false
  );
  const [isAutoRotating, setIsAutoRotating] = useState(() => !reducedMotion);
  const isAutoRotatingRef = useRef(!reducedMotion);
  const [shuttleDir, setShuttleDir] = useState<-1 | 0 | 1>(0);
  const [activeFace, setActiveFace] = useState<CdFace>("back");
  const [copyState, setCopyState] = useState<"idle" | "copied" | "error">("idle");
  const [statusMessage, setStatusMessage] = useState("");
  const [exportingPng, setExportingPng] = useState(false);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [shortResult, setShortResult] = useState<ShortShareResult | null>(null);

  const router = useRouter();
  const sceneRef = useRef<HTMLDivElement | null>(null);
  const isEjectingRef = useRef(false);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const shadowRef = useRef<HTMLDivElement | null>(null);
  const lastFaceRef = useRef<CdFace>("back");
  const stableFaceRef = useRef<CdFace>("back");
  const lastDragAtRef = useRef(0);
  const angleRef = useRef({
    rx: reducedMotion ? 0 : REST_TILT_X,
    ry: reducedMotion ? 180 : INITIAL_QR_RY,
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
  const noticeTimerRef = useRef<number | null>(null);
  const lastAnnouncementRef = useRef("");

  const portableDisc = useMemo(() => toPortableDisc(disc), [disc]);
  const requestKey = useMemo(() => JSON.stringify(portableDisc), [portableDisc]);
  const shortState =
    shortResult && shortResult.key === requestKey
      ? shortResult
      : ({ status: "loading" } as const);

  const skipIntroKey =
    routeRef.kind === "created" || routeRef.kind === "saved"
      ? routeRef.id
      : disc.username;

  useEffect(() => {
    setActiveQrUsername(skipIntroKey);
    return () => {
      markSkipDiscIntro(skipIntroKey);
      setActiveQrUsername(null);
    };
  }, [skipIntroKey]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
    };
  }, []);

  // Issue (or reuse cached) 8-char short URL for the back-face QR and jacket export
  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();

    void (async () => {
      try {
        const record = await createShortShareUrl(portableDisc, controller.signal);
        if (!cancelled) {
          setShortResult({ key: requestKey, status: "ready", record });
        }
      } catch (err) {
        if (cancelled || controller.signal.aborted) return;
        setShortResult({
          key: requestKey,
          status: "unavailable",
          error:
            err instanceof Error
              ? err.message
              : "短縮URLの発行に失敗しました",
        });
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [requestKey, portableDisc]);

  const backHref = formatDiscHref(routeRef);

  const shortUrl =
    shortState.status === "ready" ? shortState.record.url : null;
  const qrModel = useMemo(
    () => (shortUrl ? buildQrSvgModel(shortUrl, "Q") : null),
    [shortUrl]
  );
  const artworks = useMemo(
    () => extractDiscArtworks(disc.nodes, 4, disc.featuredNodeId),
    [disc.nodes, disc.featuredNodeId]
  );
  const caseColor = resolveCaseColor(disc.caseColor);
  const coverStyle = resolveCoverStyle(disc.coverStyle);
  const isVerticalObi = COVER_STYLE_SPECS[coverStyle].usesVerticalObi;
  const spineCountLabel = formatDiscSpineCountLabel(
    disc.nodes,
    MAX_DISC_GROOVES
  );
  const featuredLine = formatFeaturedTrackLine(disc);
  const subtitleLine = featuredLine || "まだ曲が刻まれていません";

  const setAutoRotatingSync = useCallback((next: boolean) => {
    isAutoRotatingRef.current = next;
    setIsAutoRotating(next);
  }, []);

  const applyTransform = useCallback(
    (rx: number, ry: number, instant: boolean) => {
      angleRef.current = { rx, ry };
      const rxRad = (rx * Math.PI) / 180;
      const ryRad = (ry * Math.PI) / 180;
      const nz = Math.cos(rxRad) * Math.cos(ryRad);
      const nextFace: CdFace = nz < 0 ? "back" : "front";
      if (Math.abs(nz) >= CLEAR_FACE_NZ_THRESHOLD) {
        stableFaceRef.current = nextFace;
      }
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

  // Continuous turntable auto-rotation & shuttle hold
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
      } else if (isAutoRotatingRef.current && !dragRef.current) {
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

  const handleTapFlip = () => {
    setAutoRotatingSync(false);
    const targetFace = resolveTapTargetFace(
      angleRef.current.rx,
      angleRef.current.ry,
      stableFaceRef.current
    );
    snapToFace(targetFace);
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

  // Drop-in entrance animation
  useEffect(() => {
    const initialRx = reducedMotion ? 0 : REST_TILT_X;
    const initialRy = reducedMotion ? 180 : INITIAL_QR_RY;
    applyTransform(initialRx, initialRy, true);

    const scene = sceneRef.current;
    const shadow = shadowRef.current;
    isEjectingRef.current = false;

    const anims: Animation[] = [];
    if (scene && !reducedMotion && typeof scene.animate === "function") {
      const dropDistance = scene.getBoundingClientRect().bottom + 40;
      anims.push(
        scene.animate(
          [
            { transform: `translateY(-${dropDistance}px)`, offset: 0, easing: "cubic-bezier(0.5, 0, 0.9, 0.5)" },
            { transform: "translateY(14px) scaleY(0.97)", offset: 0.62, easing: "cubic-bezier(0.2, 0.6, 0.4, 1)" },
            { transform: "translateY(0)", offset: 1 },
          ],
          { duration: 760 }
        )
      );
      if (shadow) {
        anims.push(
          shadow.animate(
            [
              { opacity: 0, offset: 0 },
              { opacity: 0, offset: 0.3 },
              { opacity: 1, offset: 0.62 },
            ],
            { duration: 760 }
          )
        );
      }
    }

    return () => {
      anims.forEach((a) => a.cancel());
      scene?.getAnimations().forEach((a) => a.cancel());
      shadow?.getAnimations().forEach((a) => a.cancel());
      isEjectingRef.current = false;
      setAutoRotatingSync(!reducedMotion);
    };
  }, [reducedMotion, applyTransform, setAutoRotatingSync]);

  const handleEject = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
      return;
    }
    e.preventDefault();
    if (isEjectingRef.current) return;

    const scene = sceneRef.current;
    if (reducedMotion || !scene || typeof scene.animate !== "function") {
      router.push(backHref);
      return;
    }

    isEjectingRef.current = true;
    router.prefetch(backHref);

    const exitDistance = scene.getBoundingClientRect().bottom + 40;
    const sceneAnim = scene.animate(
      [
        { transform: "translateY(0)", offset: 0, easing: "cubic-bezier(0.3, 0, 0.4, 1)" },
        { transform: "translateY(18px) scaleY(0.97)", offset: 0.35, easing: "cubic-bezier(0.5, 0, 0.9, 0.4)" },
        { transform: `translateY(-${exitDistance}px)`, offset: 1 },
      ],
      { duration: 720, fill: "forwards" }
    );
    shadowRef.current?.animate(
      [
        { opacity: 1, offset: 0 },
        { opacity: 1, offset: 0.35 },
        { opacity: 0, offset: 0.7 },
        { opacity: 0, offset: 1 },
      ],
      { duration: 720, fill: "forwards" }
    );

    sceneAnim.finished
      .catch(() => undefined)
      .then(() => {
        markSkipDiscIntro(skipIntroKey);
        router.push(backHref);
      });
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

  const showTemporaryNotice = (message: string) => {
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    setExportNotice(message);
    announceStatus(message);
    noticeTimerRef.current = window.setTimeout(() => {
      noticeTimerRef.current = null;
      setExportNotice(null);
    }, 4000);
  };

  const handleCopyUrl = async () => {
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }

    try {
      let targetUrl = shortUrl;
      if (!targetUrl) {
        const encoded =
          sharedPayload ?? (await encodePortableDiscPayload(portableDisc));
        targetUrl = `${window.location.origin}${formatSharedDiscPath(encoded)}`;
      }
      const copied = await copyTextToClipboard(targetUrl);
      if (!copied) {
        throw new Error("Clipboard copy unavailable");
      }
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

  const handleExportPng = async () => {
    if (exportingPng) return;
    setExportingPng(true);
    try {
      let resolvedShortUrl = shortUrl;
      if (!resolvedShortUrl) {
        try {
          const record = await createShortShareUrl(portableDisc);
          resolvedShortUrl = record.url;
          setShortResult({ key: requestKey, status: "ready", record });
        } catch {
          resolvedShortUrl = null;
        }
      }

      const exported = await generateJacketPng(disc, {
        shortUrl: resolvedShortUrl,
      });

      const downloadUrl = URL.createObjectURL(exported.blob);
      const anchor = document.createElement("a");
      anchor.href = downloadUrl;
      anchor.download = exported.filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 5000);

      showTemporaryNotice(
        "PNGを保存しました ・ トップの「PNGを読み込む」から復元できます"
      );
    } catch (err) {
      showTemporaryNotice(
        err instanceof Error ? err.message : "PNG画像の書き出しに失敗しました"
      );
    } finally {
      setExportingPng(false);
    }
  };

  return (
    <div className="h-dvh w-full flex flex-col overflow-hidden bg-[#FAFAFA]">
      <HeaderBar
        username={disc.username}
        avatarUrl={disc.avatarUrl}
        activeView="qr"
        readOnly={true}
        routeRef={routeRef}
        sharedPayload={sharedPayload}
        isSaved={isSaved}
        onToggleSave={onToggleSave}
        saveStatusMessage={saveStatusMessage}
      />

      {/* Full-Screen 3D Interactive Canvas */}
      <main
        onPointerDown={(e) => {
          if (e.button !== 0) return;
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
            handleTapFlip();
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
        className="[--cd-w:max(120px,min(520px,84vw,calc(100dvh-310px)))] sm:[--cd-w:max(120px,min(520px,78vw,calc(100dvh-330px)))] [@media(max-height:480px)]:[--cd-w:max(120px,min(520px,58vw,calc(100dvh-210px)))] relative z-0 isolate flex-1 min-h-0 lacquer-grid-bg px-4 pt-12 pb-24 sm:px-8 sm:pt-14 sm:pb-24 [@media(max-height:480px)]:pt-11 [@media(max-height:480px)]:pb-16 flex flex-col items-center justify-center overflow-hidden touch-none select-none cursor-grab active:cursor-grabbing"
      >
        {/* Top-Right Share Actions: [URLコピー | PNG保存] */}
        <div
          onPointerDown={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
          className="absolute top-2.5 right-2.5 sm:top-3 sm:right-3 z-20 inline-grid grid-cols-2 gap-1.5 cursor-auto"
        >
          <button
            type="button"
            onClick={() => void handleCopyUrl()}
            aria-label={
              copyState === "copied"
                ? "共有URLをコピーしました"
                : "共有URLをコピー"
            }
            title={shortUrl ? `${shortUrl} ・ 90日間有効` : "共有URLをコピー"}
            className={`w-full min-w-[96px] h-8 px-2.5 border shadow-[2px_2px_0px_#111111] inline-flex items-center justify-center gap-1.5 font-mono text-[10.5px] sm:text-[11px] font-bold tracking-wide whitespace-nowrap cursor-pointer transition-colors active:scale-[0.97] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111] ${
              copyState === "error"
                ? "border-[#DC2626] bg-white text-[#DC2626]"
                : copyState === "copied"
                  ? "border-[#111111] bg-[#111111] text-white"
                  : "border-[#111111] bg-white text-[#111111] hover:bg-[#111111] hover:text-white"
            }`}
          >
            {copyState === "copied" ? (
              <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <Link2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            )}
            <span>
              {copyState === "copied"
                ? "コピー完了"
                : copyState === "error"
                  ? "失敗"
                  : "URLコピー"}
            </span>
          </button>

          <button
            type="button"
            disabled={exportingPng}
            onClick={() => void handleExportPng()}
            title="ジャケットPNGを保存"
            className="w-full h-8 px-2.5 border border-[#111111] bg-[#111111] text-white hover:bg-[#333333] disabled:opacity-60 shadow-[2px_2px_0px_#111111] inline-flex items-center justify-center gap-1.5 font-mono text-[10.5px] sm:text-[11px] font-bold tracking-wide whitespace-nowrap cursor-pointer transition-colors active:scale-[0.97] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111]"
          >
            {exportingPng ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
            ) : (
              <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            )}
            <span>{exportingPng ? "書き出し中" : "PNG保存"}</span>
          </button>
        </div>
        <div ref={sceneRef} className="lacquer-cd3d-scene w-[var(--cd-w)]">
          <div
            ref={boxRef}
            data-case-color={caseColor}
            role="group"
            tabIndex={0}
            aria-label={`@${disc.username} の3D CDケース。ドラッグまたは矢印キーで360度回転、${isDesktop ? "クリック" : "タップ"}またはEnterで自動回転を止めて表裏を切り替えます。現在${activeFace === "front" ? "ジャケット面" : "QRコード面"}`}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                handleTapFlip();
                return;
              }
              if (e.key === "ArrowLeft") {
                e.preventDefault();
                setAutoRotatingSync(false);
                applyTransform(
                  angleRef.current.rx,
                  angleRef.current.ry - 30,
                  false
                );
                return;
              }
              if (e.key === "ArrowRight") {
                e.preventDefault();
                setAutoRotatingSync(false);
                applyTransform(
                  angleRef.current.rx,
                  angleRef.current.ry + 30,
                  false
                );
                return;
              }
              if (e.key === "ArrowUp") {
                e.preventDefault();
                setAutoRotatingSync(false);
                applyTransform(
                  angleRef.current.rx + 30,
                  angleRef.current.ry,
                  false
                );
                return;
              }
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setAutoRotatingSync(false);
                applyTransform(
                  angleRef.current.rx - 30,
                  angleRef.current.ry,
                  false
                );
              }
            }}
            className="lacquer-cd3d-box lacquer-cd3d-qr-box aspect-[142/125] w-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-6 focus-visible:outline-[#111111]"
          >
            {/* FRONT FACE: CD Jewel Case Cover */}
            <div
              aria-hidden={activeFace !== "front" ? true : undefined}
              className="lacquer-cd3d-front p-[3px] lacquer-jewel-shell flex overflow-hidden"
            >
              <div
                aria-hidden="true"
                className="w-[13.5%] shrink-0 lacquer-jewel-spine border-r border-[#111111]/35 flex flex-col items-center justify-between py-2.5 px-1 relative"
              >
                <span className="w-full h-4 lacquer-jewel-hinge" />
                <span className="px-0.5 py-1 lacquer-jewel-badge font-mono text-[9px] sm:text-[10px] font-bold tracking-wider [writing-mode:vertical-rl] rotate-180 tabular-nums">
                  {spineCountLabel}
                </span>
                <span className="w-full h-4 lacquer-jewel-hinge" />
              </div>

              <div className="flex-1 min-w-0 relative lacquer-jewel-cavity bg-[#14161a] flex flex-col justify-end overflow-hidden">
                <div className="absolute inset-0">
                  <CdCoverArtwork
                    artworks={artworks}
                    coverStyle={coverStyle}
                    nodes={disc.nodes}
                    username={disc.username}
                    grayscaleHover={false}
                  />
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

                {isVerticalObi ? (
                  <div className="absolute inset-y-0 left-0 z-10 w-[30%] bg-[#FAF7F0]/95 border-r border-[#111111]/85 flex flex-col items-center overflow-hidden">
                    <span
                      aria-hidden="true"
                      className="w-full h-2 shrink-0"
                      style={{ backgroundColor: "var(--jewel-accent, #a63429)" }}
                    />
                    <div className="flex-1 min-h-0 w-full px-2 pt-3.5 pb-2.5 sm:pb-3 flex flex-col items-center justify-between gap-2.5 overflow-hidden">
                      <div className="flex-1 min-h-0 flex items-center justify-center gap-1.5 overflow-hidden">
                        <span className="font-mono text-xs sm:text-sm font-bold text-[#111111] [writing-mode:vertical-rl] max-h-full truncate">
                          @{disc.username}
                        </span>
                        <span className="font-serif text-[10px] sm:text-xs text-[#444444] [writing-mode:vertical-rl] max-h-full truncate">
                          {subtitleLine}
                        </span>
                      </div>
                      <UserAvatar
                        username={disc.username}
                        avatarUrl={disc.avatarUrl}
                        sizeClass="w-10 h-10 sm:w-12 sm:h-12"
                        decorative={true}
                      />
                    </div>
                  </div>
                ) : (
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
                        {subtitleLine}
                      </p>
                    </div>
                  </div>
                )}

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

            {/* BACK FACE: Scannable Short-URL QR Code Back Inlay */}
            <div
              aria-hidden={activeFace !== "back" ? true : undefined}
              className="lacquer-cd3d-back p-[3px] lacquer-jewel-shell flex overflow-hidden"
            >
              <div className="flex-1 min-w-0 relative lacquer-jewel-cavity bg-[#FAFAFA] flex flex-col justify-between p-3.5 sm:p-5 overflow-hidden">
                <div className="flex items-center justify-between gap-2 border-b border-[#E5E5E5] pb-1.5 sm:pb-2">
                  <span className="font-mono text-[8px] sm:text-[10px] font-semibold tracking-[0.16em] text-[#666666] uppercase">
                    LACQUER // MASTER DISC
                  </span>
                  <span className="font-mono text-[9px] sm:text-[11px] font-bold text-[#111111] tabular-nums">
                    {spineCountLabel}
                  </span>
                </div>

                {/* High-Contrast QR Code Card (Short URL ONLY) */}
                <div className="my-auto mx-auto bg-white border border-[#111111] p-2 sm:p-2.5 shadow-[2px_2px_0px_#111111]">
                  {qrModel ? (
                    <svg
                      role="img"
                      aria-label={`@${disc.username} の短縮URL共有QRコード`}
                      viewBox={qrModel.viewBox}
                      shapeRendering="crispEdges"
                      className="w-[calc(var(--cd-w)*0.42)] h-[calc(var(--cd-w)*0.42)] block"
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
                    <div className="w-[calc(var(--cd-w)*0.42)] h-[calc(var(--cd-w)*0.42)] flex flex-col items-center justify-center text-center px-2 gap-1.5">
                      {shortState.status === "loading" ? (
                        <>
                          <Loader2
                            className="w-5 h-5 animate-spin text-[#444444]"
                            aria-hidden="true"
                          />
                          <span className="font-mono text-[9px] tracking-widest text-[#666666]">
                            ISSUING URL...
                          </span>
                        </>
                      ) : (
                        <>
                          <span className="text-[9.5px] font-bold tracking-wide text-[#111111]">
                            QRはサーバー接続時に表示
                          </span>
                          <span className="text-[9px] leading-snug text-[#666666]">
                            URLコピー・PNG保存で共有できます
                          </span>
                        </>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-[#E5E5E5] pt-1.5 sm:pt-2">
                  <span className="font-mono text-[11px] sm:text-xs font-bold text-[#111111] truncate">
                    @{disc.username}
                  </span>
                  <span className="font-mono text-[8px] sm:text-[10px] font-semibold tracking-widest text-[#666666] uppercase shrink-0">
                    {shortUrl ? "90D SHORT LINK" : "PNG MASTER"}
                  </span>
                </div>

                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 shadow-[inset_1px_1px_0_rgba(255,255,255,0.85),inset_-1px_-1px_0_rgba(15,23,42,0.18)]"
                />
              </div>

              <div
                aria-hidden="true"
                className="w-[8.5%] shrink-0 lacquer-jewel-spine border-l border-[#111111]/30 flex flex-col items-center justify-between py-2.5 px-0.5"
              >
                <span className="w-full h-3.5 lacquer-jewel-hinge" />
                <span className="w-full h-3.5 lacquer-jewel-hinge" />
              </div>
            </div>

            {/* LEFT 3D SPINE */}
            <div
              aria-hidden="true"
              className="lacquer-cd3d-left flex flex-col items-center justify-between py-4 px-0.5 overflow-hidden select-none pointer-events-none"
            >
              <span className="font-mono text-[8px] sm:text-[9px] font-bold tracking-[0.2em] text-[var(--cd-edge-muted,#666666)] [writing-mode:vertical-rl] rotate-180 uppercase">
                LACQUER
              </span>
              <span className="font-mono text-[8px] sm:text-[10px] font-bold tracking-wider text-[var(--cd-edge-ink,#111111)] [writing-mode:vertical-rl] rotate-180 truncate max-h-[58%]">
                @{disc.username}
              </span>
              <span className="font-mono text-[8px] sm:text-[9px] font-semibold text-[var(--cd-edge-muted,#666666)] [writing-mode:vertical-rl] rotate-180 tabular-nums">
                {spineCountLabel}
              </span>
            </div>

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
          className="lacquer-cd3d-shadow mt-6 sm:mt-8 [@media(max-height:480px)]:mt-3 w-[calc(var(--cd-w)*0.74)] h-4"
        />

        {/* On-Canvas Guide Only beneath Floating CD */}
        <div
          onPointerDown={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
          className="relative z-20 mt-4 sm:mt-5 [@media(max-height:480px)]:mt-1 max-w-full flex flex-col items-center cursor-auto"
        >
          {exportNotice ? (
            <p className="lacquer-chip-enter px-2.5 py-1 bg-[#111111] text-white font-mono text-[10px] tracking-wider">
              {exportNotice}
            </p>
          ) : (
            <p className="text-[11px] text-[#767676] [@media(max-height:480px)]:hidden">
              ドラッグで回転 ・ {isDesktop ? "クリック" : "タップ"}で表裏を切替
            </p>
          )}

          <span role="status" aria-live="polite" className="sr-only">
            {statusMessage}
          </span>
        </div>

        {/* Bottom-Center CD Player Transport Deck: [RW | Play/Pause | FF | Eject] */}
        <div
          onPointerDown={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
          className="absolute bottom-5 sm:bottom-7 [@media(max-height:480px)]:bottom-3 left-1/2 -translate-x-1/2 z-20 cursor-auto"
        >
          <div
            role="toolbar"
            aria-label="3D CDコントロール"
            className="h-11 inline-flex items-center bg-white shadow-[3px_3px_0px_#111111]"
          >
            <button
              type="button"
              onPointerDown={(e) => handleShuttlePointerDown(-1, e)}
              onPointerUp={handleShuttlePointerUp}
              onPointerCancel={handleShuttlePointerCancel}
              onKeyDown={(e) => handleShuttleKeyDown(-1, e)}
              aria-label="早戻し回転"
              title="クリックで反転 / 長押しで早戻し"
              className={`w-11 h-11 aspect-square border border-[#111111] inline-flex items-center justify-center cursor-pointer transition-colors active:scale-[0.96] focus-visible:relative focus-visible:z-10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#111111] ${
                shuttleDir === -1
                  ? "bg-[#111111] text-white"
                  : "bg-white text-[#111111] hover:bg-[#F0F0F0]"
              }`}
            >
              <Rewind className="w-4 h-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => {
                if (!isAutoRotatingRef.current) {
                  lastDragAtRef.current = 0;
                }
                setAutoRotatingSync(!isAutoRotatingRef.current);
              }}
              aria-label={
                isAutoRotating ? "自動回転を一時停止" : "自動回転を再生"
              }
              title={isAutoRotating ? "一時停止" : "再生"}
              className={`w-11 h-11 aspect-square -ml-px border border-[#111111] inline-flex items-center justify-center cursor-pointer transition-colors active:scale-[0.96] focus-visible:relative focus-visible:z-10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#111111] ${
                isAutoRotating
                  ? "bg-[#111111] text-white hover:bg-[#333333]"
                  : "bg-white text-[#111111] hover:bg-[#F0F0F0]"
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
              onPointerDown={(e) => handleShuttlePointerDown(1, e)}
              onPointerUp={handleShuttlePointerUp}
              onPointerCancel={handleShuttlePointerCancel}
              onKeyDown={(e) => handleShuttleKeyDown(1, e)}
              aria-label="早送り回転"
              title="クリックで反転 / 長押しで早送り"
              className={`w-11 h-11 aspect-square -ml-px border border-[#111111] inline-flex items-center justify-center cursor-pointer transition-colors active:scale-[0.96] focus-visible:relative focus-visible:z-10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#111111] ${
                shuttleDir === 1
                  ? "bg-[#111111] text-white"
                  : "bg-white text-[#111111] hover:bg-[#F0F0F0]"
              }`}
            >
              <FastForward className="w-4 h-4" aria-hidden="true" />
            </button>

            <Link
              href={backHref}
              onClick={handleEject}
              aria-label={`@${disc.username} の盤面へ戻る`}
              title="盤面へ戻る"
              className="w-11 h-11 aspect-square -ml-px border border-[#111111] bg-white text-[#111111] hover:bg-[#111111] hover:text-white inline-flex items-center justify-center transition-colors active:scale-[0.96] focus-visible:relative focus-visible:z-10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#111111]"
            >
              <Eject className="w-4 h-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}

export function ShareCdPage({
  routeRef,
  routeUsername = "",
  createdDiscId,
  savedDiscId,
  isNewDraft = false,
  initialCatalogDisc = null,
  sharedDisc = null,
  sharedPayload,
}: ShareCdPageProps) {
  const router = useRouter();
  const [saveStatusMessage, setSaveStatusMessage] = useState("");
  const storageSnapshot = useSyncExternalStore(
    subscribeToMyDiscStorage,
    getMyDiscStorageSnapshot,
    () => null
  );
  const isClient = storageSnapshot !== null;

  const {
    hasOwnDisc,
    resolvedDisc,
    resolvedRouteRef,
    resolvedPayload,
    resolvedSampleUsername,
    resolvedSavedId,
    notFound,
  } = useMemo(() => {
    if (sharedDisc && sharedPayload) {
      const hasOwn = isClient
        ? localStorageDiscRepository.listCreatedDiscs().length > 0
        : false;
      const savedMatch = isClient
        ? localStorageDiscRepository.findSavedDiscByPayload(sharedPayload)
        : null;
      return {
        hasOwnDisc: hasOwn,
        resolvedDisc: sharedDisc,
        resolvedRouteRef: routeRef,
        resolvedPayload: sharedPayload,
        resolvedSampleUsername: undefined as string | undefined,
        resolvedSavedId: savedMatch?.id ?? null,
        notFound: false,
      };
    }

    if (!isClient) {
      return {
        hasOwnDisc: false,
        resolvedDisc: initialCatalogDisc,
        resolvedRouteRef: routeRef,
        resolvedPayload: undefined as string | undefined,
        resolvedSampleUsername: initialCatalogDisc?.username,
        resolvedSavedId: null as string | null,
        notFound: false,
      };
    }

    void storageSnapshot;
    const createdList = localStorageDiscRepository.listCreatedDiscs();
    const hasOwn = createdList.length > 0;

    if (isNewDraft) {
      const draft = localStorageDiscRepository.createDraftDisc();
      return {
        hasOwnDisc: hasOwn,
        resolvedDisc: draft.disc,
        resolvedRouteRef: { kind: "new" } as DiscRouteRef,
        resolvedPayload: undefined,
        resolvedSampleUsername: undefined,
        resolvedSavedId: null,
        notFound: false,
      };
    }

    if (createdDiscId) {
      const found = localStorageDiscRepository.findCreatedDiscById(createdDiscId);
      return {
        hasOwnDisc: hasOwn,
        resolvedDisc: found?.disc ?? null,
        resolvedRouteRef: found
          ? ({ kind: "created", id: found.id } as DiscRouteRef)
          : routeRef,
        resolvedPayload: undefined,
        resolvedSampleUsername: undefined,
        resolvedSavedId: null,
        notFound: !found,
      };
    }

    if (savedDiscId) {
      const foundSaved = localStorageDiscRepository.findSavedDiscById(savedDiscId);
      return {
        hasOwnDisc: hasOwn,
        resolvedDisc: foundSaved?.disc ?? null,
        resolvedRouteRef: foundSaved
          ? ({ kind: "saved", id: foundSaved.id } as DiscRouteRef)
          : routeRef,
        resolvedPayload: foundSaved?.encodedPayload,
        resolvedSampleUsername: foundSaved?.sampleUsername,
        resolvedSavedId: foundSaved?.id ?? null,
        notFound: !foundSaved,
      };
    }

    if (initialCatalogDisc) {
      const savedSampleMatch =
        localStorageDiscRepository.findSavedDiscBySampleUsername(
          initialCatalogDisc.username
        );
      return {
        hasOwnDisc: hasOwn,
        resolvedDisc: initialCatalogDisc,
        resolvedRouteRef: {
          kind: "sample",
          username: initialCatalogDisc.username,
        } as DiscRouteRef,
        resolvedPayload: undefined,
        resolvedSampleUsername: initialCatalogDisc.username,
        resolvedSavedId: savedSampleMatch?.id ?? null,
        notFound: false,
      };
    }

    if (!routeUsername) {
      const firstCreated = createdList[0];
      if (firstCreated) {
        return {
          hasOwnDisc: hasOwn,
          resolvedDisc: firstCreated.disc,
          resolvedRouteRef: { kind: "created", id: firstCreated.id } as DiscRouteRef,
          resolvedPayload: undefined,
          resolvedSampleUsername: undefined,
          resolvedSavedId: null,
          notFound: false,
        };
      }
      const draft = localStorageDiscRepository.createDraftDisc();
      return {
        hasOwnDisc: hasOwn,
        resolvedDisc: draft.disc,
        resolvedRouteRef: { kind: "new" } as DiscRouteRef,
        resolvedPayload: undefined,
        resolvedSampleUsername: undefined,
        resolvedSavedId: null,
        notFound: false,
      };
    }

    const found = localStorageDiscRepository.findDiscByUsername(routeUsername);
    const savedSampleMatch =
      found && !found.isOwner
        ? localStorageDiscRepository.findSavedDiscBySampleUsername(
            found.disc.username
          )
        : null;
    return {
      hasOwnDisc: hasOwn,
      resolvedDisc: found?.disc ?? null,
      resolvedRouteRef: found
        ? found.isOwner && found.id
          ? ({ kind: "created", id: found.id } as DiscRouteRef)
          : ({ kind: "sample", username: found.disc.username } as DiscRouteRef)
        : routeRef,
      resolvedPayload: undefined,
      resolvedSampleUsername:
        found && !found.isOwner ? found.disc.username : undefined,
      resolvedSavedId: savedSampleMatch?.id ?? null,
      notFound: !found,
    };
  }, [
    isClient,
    storageSnapshot,
    routeRef,
    routeUsername,
    createdDiscId,
    savedDiscId,
    isNewDraft,
    initialCatalogDisc,
    sharedDisc,
    sharedPayload,
  ]);

  const canSaveExternal = Boolean(
    resolvedDisc && (resolvedPayload || resolvedSampleUsername)
  );
  const handleToggleSave = useCallback(() => {
    if (!resolvedDisc) return;
    if (resolvedSavedId) {
      if (resolvedPayload) {
        setCachedHydratedDisc(resolvedPayload, resolvedDisc);
      }
      localStorageDiscRepository.removeSavedDisc(resolvedSavedId);
      setSaveStatusMessage("SAVEDから外しました");
      if (savedDiscId) {
        if (resolvedPayload) {
          router.replace(formatSharedQrPath(resolvedPayload), { scroll: false });
        } else if (resolvedSampleUsername) {
          router.replace(formatProfileQrPath(resolvedSampleUsername), {
            scroll: false,
          });
        }
      }
      return;
    }
    if (resolvedPayload) {
      localStorageDiscRepository.saveExternalDisc({
        disc: resolvedDisc,
        encodedPayload: resolvedPayload,
      });
      setSaveStatusMessage("SAVEDに保存しました");
    } else if (resolvedSampleUsername) {
      localStorageDiscRepository.saveSampleDisc(resolvedDisc);
      setSaveStatusMessage("SAVEDに保存しました");
    }
  }, [
    resolvedDisc,
    resolvedPayload,
    resolvedSampleUsername,
    resolvedSavedId,
    savedDiscId,
    router,
  ]);

  if (!sharedDisc && !isClient && !initialCatalogDisc) {
    return <DiscLoadingScreen />;
  }

  if (notFound || !resolvedDisc) {
    return (
      <DiscNotFoundView routeUsername={routeUsername} hasOwnDisc={hasOwnDisc} />
    );
  }

  return (
    <ShareCdShowcase
      disc={resolvedDisc}
      routeRef={resolvedRouteRef}
      sharedPayload={resolvedPayload}
      isSaved={Boolean(resolvedSavedId)}
      onToggleSave={canSaveExternal ? handleToggleSave : undefined}
      saveStatusMessage={saveStatusMessage}
    />
  );
}
