"use client";

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import {
  AlertCircle,
  Bookmark,
  BookmarkCheck,
  Check,
  CopyPlus,
  Disc3,
  Link2,
  Pencil,
  Plus,
  QrCode,
  X,
} from "lucide-react";
import { DiscPlateSwitcher } from "@/components/disc/DiscPlateSwitcher";
import {
  CdCoverArtwork,
  extractDiscArtworks,
} from "@/components/gallery/CdCoverArtwork";
import { UserAvatar } from "@/components/ui/UserAvatar";
import { MAX_DISC_GROOVES } from "@/constants/presets";
import { useAnimatedPresence } from "@/hooks/useAnimatedPresence";
import { copyTextToClipboard } from "@/lib/clipboard";
import {
  getNodesForPlate,
  getVisibleDiscPlateIndices,
} from "@/lib/discPlates";
import {
  CASE_COLOR_IDS,
  CASE_COLOR_SPECS,
  COVER_STYLE_IDS,
  COVER_STYLE_SPECS,
  resolveCaseColor,
  resolveCoverStyle,
  type CaseColorId,
  type CoverStyleId,
} from "@/lib/discTheme";
import { getFeaturedTrack } from "@/lib/featuredTrack";
import {
  formatProfileQrPath,
  formatQrHref,
  formatSharedDiscPath,
  formatSharedQrPath,
  normalizeUsernameHandle,
  type DiscRouteRef,
} from "@/lib/handle";
import { encodePortableDiscPayload, toPortableDisc } from "@/lib/portableDisc";
import { createShortShareUrl } from "@/lib/shareApi";
import { formatDisplayYear } from "@/lib/trackYear";
import { sanitizeHttpsUrl } from "@/lib/urlSafety";
import { getYoutubeSquareCropClass } from "@/lib/youtube";
import { useDiscStore } from "@/store/useDiscStore";
import type { DiscPlateIndex } from "@/types/lacquer";
import { usePlayerStore } from "@/store/usePlayerStore";

interface ProfileModalProps {
  open: boolean;
  onClose: () => void;
  readOnly?: boolean;
  onSelectTrack: (nodeId: string) => void;
  onAddTrack?: (plateIndex: DiscPlateIndex) => void;
  onForkDisc?: () => void;
  onUsernameChanged?: (nextUsername: string) => void;
  /** Explicit route target for QR links */
  routeRef?: DiscRouteRef;
  /** Save / unsave control for shared or saved external discs */
  isSaved?: boolean;
  onToggleSave?: () => void;
  /** Optional encoded payload when viewing a shared portable disc */
  sharedPayload?: string;
}

const HOLD_ACTION_MS = 900;

interface HoldActionButtonProps {
  icon: ReactNode;
  ariaLabel: string;
  title: string;
  durationMs?: number;
  onHoldStart?: () => void;
  onConfirm: () => void;
  onShortCancel?: () => void;
}

/** Square 1:1 press-and-hold icon button with horizontal progress fill. */
function HoldActionButton({
  icon,
  ariaLabel,
  title,
  durationMs = HOLD_ACTION_MS,
  onHoldStart,
  onConfirm,
  onShortCancel,
}: HoldActionButtonProps) {
  const [isHolding, setIsHolding] = useState(false);
  const holdTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (holdTimerRef.current !== null) {
        window.clearTimeout(holdTimerRef.current);
      }
    };
  }, []);

  const cancelHold = (notifyShort = false) => {
    const wasPending = holdTimerRef.current !== null;
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    setIsHolding(false);
    if (notifyShort && wasPending) {
      onShortCancel?.();
    }
  };

  const startHold = () => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
    }
    onHoldStart?.();
    setIsHolding(true);
    holdTimerRef.current = window.setTimeout(() => {
      holdTimerRef.current = null;
      setIsHolding(false);
      onConfirm();
    }, durationMs);
  };

  return (
    <button
      type="button"
      aria-label={ariaLabel}
      title={title}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        startHold();
      }}
      onPointerUp={() => cancelHold(true)}
      onPointerLeave={() => cancelHold(false)}
      onPointerCancel={() => cancelHold(false)}
      onKeyDown={(e) => {
        if ((e.key === "Enter" || e.key === " ") && !e.repeat) {
          e.preventDefault();
          startHold();
        }
      }}
      onKeyUp={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          cancelHold(true);
        }
      }}
      onBlur={() => cancelHold(false)}
      onContextMenu={(e) => e.preventDefault()}
      className="relative isolate overflow-hidden touch-none select-none w-7 h-7 border border-[#111111] bg-white hover:bg-[#F5F5F5] shrink-0 inline-flex items-center justify-center cursor-pointer transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111]"
    >
      <span
        aria-hidden="true"
        className="absolute inset-0 bg-[#111111] origin-left pointer-events-none"
        style={{
          transform: isHolding ? "scaleX(1)" : "scaleX(0)",
          transition: isHolding
            ? `transform ${durationMs}ms linear`
            : "transform 150ms ease-out",
        }}
      />
      <span className="relative z-10 inline-flex items-center justify-center text-white mix-blend-difference pointer-events-none">
        {icon}
      </span>
    </button>
  );
}

function SelectedTileBadge() {
  return (
    <span className="absolute bottom-1 right-1 z-30 w-4 h-4 bg-[#111111] text-white border border-white flex items-center justify-center pointer-events-none">
      <Check className="w-2.5 h-2.5" />
    </span>
  );
}

function ProfileModalContent({
  readOnly,
  isExiting,
  onSelectTrack,
  onAddTrack,
  onForkDisc,
  onUsernameChanged,
  onBeforeNavigate,
  onRequestClose,
  commitBeforeCloseRef,
  routeRef,
  isSaved = false,
  onToggleSave,
  sharedPayload,
}: Omit<ProfileModalProps, "open" | "onClose"> & {
  isExiting: boolean;
  onBeforeNavigate: () => void;
  onRequestClose: () => void;
  commitBeforeCloseRef: RefObject<(() => void) | null>;
}) {
  const disc = useDiscStore((s) => s.disc);
  const activePlateIndex = useDiscStore((s) => s.activePlateIndex);
  const selectedNodeId = useDiscStore((s) => s.selectedNodeId);
  const updateDiscMeta = useDiscStore((s) => s.updateDiscMeta);
  const setFeaturedTrack = useDiscStore((s) => s.setFeaturedTrack);

  const playingNodeId = usePlayerStore((s) => s.playingNodeId);
  const isPlaying = usePlayerStore((s) => s.isPlaying);

  const [activeTab, setActiveTab] = useState<"track" | "design">("track");
  const [isEditingUsername, setIsEditingUsername] = useState(false);
  const [urlCopied, setUrlCopied] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);
  const [forkHint, setForkHint] = useState(false);
  const copyTimerRef = useRef<number | null>(null);
  const forkHintTimerRef = useRef<number | null>(null);
  const cancelUsernameEditRef = useRef(false);

  const [draftUsername, setDraftUsername] = useState(disc.username);
  const [metaError, setMetaError] = useState<string | null>(null);

  const usernameInputRef = useRef<HTMLInputElement | null>(null);
  const usernameId = useId();
  const tabBaseId = useId();

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      if (forkHintTimerRef.current !== null) {
        window.clearTimeout(forkHintTimerRef.current);
      }
    };
  }, []);

  const showForkHoldHint = () => {
    setCopyError(null);
    setForkHint(true);
    if (forkHintTimerRef.current !== null) {
      window.clearTimeout(forkHintTimerRef.current);
    }
    forkHintTimerRef.current = window.setTimeout(() => {
      forkHintTimerRef.current = null;
      setForkHint(false);
    }, 3500);
  };

  useEffect(() => {
    if (isEditingUsername) {
      usernameInputRef.current?.focus();
      usernameInputRef.current?.select();
    }
  }, [isEditingUsername]);

  useEffect(() => {
    commitBeforeCloseRef.current = () => {
      if (readOnly || !isEditingUsername) return;
      if (draftUsername === disc.username) return;
      const result = updateDiscMeta({
        username: draftUsername,
        avatarUrl: disc.avatarUrl,
      });
      if (
        result.ok &&
        result.username &&
        result.username.toLowerCase() !== disc.username.toLowerCase()
      ) {
        onUsernameChanged?.(result.username);
      }
    };
    return () => {
      commitBeforeCloseRef.current = null;
    };
  }, [
    commitBeforeCloseRef,
    disc.avatarUrl,
    disc.username,
    draftUsername,
    isEditingUsername,
    onUsernameChanged,
    readOnly,
    updateDiscMeta,
  ]);

  const featuredTrack = getFeaturedTrack(disc);

  const qrHref = routeRef
    ? formatQrHref(routeRef)
    : sharedPayload
      ? formatSharedQrPath(sharedPayload)
      : formatProfileQrPath(disc.username);
  const previewUsername =
    normalizeUsernameHandle(draftUsername) || disc.username;

  const handleCopyUrl = async () => {
    setCopyError(null);
    setForkHint(false);
    try {
      const portable = toPortableDisc(disc);
      let shareUrl: string;
      try {
        const shortRecord = await createShortShareUrl(portable);
        shareUrl = shortRecord.url;
      } catch {
        const payload =
          sharedPayload ?? (await encodePortableDiscPayload(portable));
        shareUrl = `${window.location.origin}${formatSharedDiscPath(payload)}`;
      }
      const copied = await copyTextToClipboard(shareUrl);
      if (!copied) {
        throw new Error("Clipboard copy unavailable");
      }
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      setUrlCopied(true);
      copyTimerRef.current = window.setTimeout(() => {
        copyTimerRef.current = null;
        setUrlCopied(false);
      }, 2000);
    } catch {
      setCopyError("共有URLのコピーに失敗しました。");
    }
  };

  const commitUsernameIfChanged = (focusOnError = true): boolean => {
    if (draftUsername === disc.username) {
      setMetaError(null);
      return true;
    }

    const previousUsername = disc.username;
    const result = updateDiscMeta({
      username: draftUsername,
      avatarUrl: disc.avatarUrl,
    });

    if (!result.ok) {
      setMetaError(result.error ?? "ユーザー名の保存に失敗しました。");
      if (focusOnError) {
        usernameInputRef.current?.focus();
      }
      return false;
    }

    setMetaError(null);
    if (result.username) {
      setDraftUsername(result.username);
    }
    if (
      result.username &&
      result.username.toLowerCase() !== previousUsername.toLowerCase()
    ) {
      onUsernameChanged?.(result.username);
    }
    return true;
  };

  const handleStartEditUsername = () => {
    if (readOnly) return;
    cancelUsernameEditRef.current = false;
    setDraftUsername(disc.username);
    setMetaError(null);
    setIsEditingUsername(true);
  };

  const handleCancelEditUsername = () => {
    cancelUsernameEditRef.current = true;
    setDraftUsername(disc.username);
    setMetaError(null);
    setIsEditingUsername(false);
  };

  const handleFinishEditUsername = (focusOnError = true) => {
    if (!commitUsernameIfChanged(focusOnError)) return;
    setIsEditingUsername(false);
  };

  const handleSelectTab = (next: "track" | "design") => {
    setActiveTab(next);
  };

  const applyCaseTheme = (patch: {
    caseColor?: CaseColorId;
    coverStyle?: CoverStyleId;
  }) => {
    setMetaError(null);
    updateDiscMeta({
      username: disc.username,
      avatarUrl: disc.avatarUrl,
      ...patch,
    });
  };

  const effectiveTab = readOnly ? "track" : activeTab;
  const activeCaseColor = resolveCaseColor(disc.caseColor);
  const activeCoverStyle = resolveCoverStyle(disc.coverStyle);
  const discArtworks = extractDiscArtworks(
    disc.nodes,
    4,
    disc.featuredNodeId
  );

  useEffect(() => {
    if (isExiting) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) {
        e.preventDefault();
        onRequestClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isExiting, onRequestClose]);

  const handleSubmitMeta = (e: React.FormEvent) => {
    e.preventDefault();
    handleFinishEditUsername(true);
  };

  return (
    <div className="flex flex-col flex-1 min-h-0">
      {/* Top Profile Band (sticky header above scrollable TRACK / DESIGN body) */}
      <div className="relative z-20 shrink-0 p-3 sm:p-3.5 border-b border-[#E5E5E5] bg-white">
        {/* Compact Avatar (64px) aligned 1:1 with Username (28px) + Action Row (28px) */}
        <div className="flex gap-3 sm:gap-3.5 items-start">
          <UserAvatar
            username={
              isEditingUsername && !readOnly ? previewUsername : disc.username
            }
            avatarUrl={disc.avatarUrl}
            sizeClass="w-16 h-16"
            className="shrink-0"
            monogramClassName="text-xl"
            decorative={true}
          />

          <div className="min-w-0 flex-1 min-h-16 flex flex-col justify-between gap-2">
            <div className="h-7 flex items-center justify-between gap-2 min-w-0">
              {isEditingUsername && !readOnly ? (
                <form
                  onSubmit={handleSubmitMeta}
                  className="flex-1 min-w-0 h-7 flex items-center gap-1.5"
                >
                  <label htmlFor={usernameId} className="sr-only">
                    @ユーザー名
                  </label>
                  <div className="flex-1 min-w-0 h-7 flex items-center border border-[#111111] bg-white focus-within:outline focus-within:outline-2 focus-within:outline-[#111111] focus-within:outline-offset-[-1px]">
                    <span
                      aria-hidden="true"
                      className="pl-2 font-mono text-xs font-bold text-[#666666] select-none"
                    >
                      @
                    </span>
                    <input
                      ref={usernameInputRef}
                      id={usernameId}
                      name="username"
                      type="text"
                      aria-label="ユーザー名"
                      maxLength={32}
                      required
                      aria-invalid={metaError ? "true" : undefined}
                      autoComplete="username"
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      value={draftUsername}
                      onChange={(e) => {
                        setDraftUsername(e.target.value);
                        setMetaError(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Escape") {
                          e.preventDefault();
                          e.stopPropagation();
                          handleCancelEditUsername();
                        }
                      }}
                      onBlur={() => {
                        if (cancelUsernameEditRef.current) {
                          cancelUsernameEditRef.current = false;
                          return;
                        }
                        handleFinishEditUsername(false);
                      }}
                      className="w-full h-full px-1.5 bg-transparent font-mono text-xs leading-tight font-bold text-[#111111] focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    onMouseDown={(e) => e.preventDefault()}
                    aria-label="ユーザー名を確定"
                    title="確定"
                    className="w-7 h-7 shrink-0 border border-[#111111] bg-[#111111] text-white hover:bg-[#333333] inline-flex items-center justify-center cursor-pointer transition-colors"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                </form>
              ) : (
                <div className="flex-1 min-w-0 h-7 flex items-center gap-1.5">
                  <h3
                    title={`@${disc.username}`}
                    className="font-mono text-[15px] sm:text-base font-bold text-[#111111] leading-none truncate"
                  >
                    @{disc.username}
                  </h3>
                  {!readOnly ? (
                    <button
                      type="button"
                      onClick={handleStartEditUsername}
                      aria-label="ユーザー名を編集"
                      title="ユーザー名を編集"
                      className="w-6 h-6 shrink-0 border border-transparent hover:border-[#111111] text-[#666666] hover:text-[#111111] hover:bg-[#F5F5F5] inline-flex items-center justify-center cursor-pointer transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#111111]"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  ) : null}
                </div>
              )}

              <button
                type="button"
                onClick={onRequestClose}
                aria-label="閉じる"
                className="w-7 h-7 shrink-0 border border-[#111111] bg-white hover:bg-[#111111] text-[#111111] hover:text-white flex items-center justify-center cursor-pointer transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1 sm:gap-1.5">
              <button
                type="button"
                onClick={handleCopyUrl}
                aria-label={
                  urlCopied
                    ? "共有URLをコピーしました"
                    : `@${disc.username} の共有URLをコピー`
                }
                title={
                  urlCopied
                    ? "共有URLをコピーしました"
                    : "共有URLをコピー"
                }
                className={`w-7 h-7 border border-[#111111] inline-flex items-center justify-center shrink-0 transition-colors active:scale-[0.95] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111] ${
                  urlCopied
                    ? "bg-[#111111] text-white"
                    : "bg-white text-[#111111] hover:bg-[#111111] hover:text-white"
                }`}
              >
                {urlCopied ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <Link2 className="w-3.5 h-3.5" />
                )}
              </button>

              <Link
                href={qrHref}
                onClick={onBeforeNavigate}
                aria-label={`@${disc.username} の共有QRカードを開く`}
                title="共有QRカードとPNG書き出し"
                className="w-7 h-7 border border-[#111111] bg-white text-[#111111] hover:bg-[#111111] hover:text-white inline-flex items-center justify-center shrink-0 transition-colors active:scale-[0.95] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111]"
              >
                <QrCode className="w-3.5 h-3.5" />
              </Link>

              {readOnly && onToggleSave ? (
                <button
                  type="button"
                  onClick={onToggleSave}
                  aria-label={isSaved ? "保存済み・SAVEDから外す" : "SAVEDに保存"}
                  title={
                    isSaved
                      ? "SAVEDから外す"
                      : "このCDをSAVEDにローカル保存"
                  }
                  className={`w-7 h-7 border border-[#111111] shrink-0 inline-flex items-center justify-center cursor-pointer transition-colors active:scale-[0.95] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111] ${
                    isSaved
                      ? "bg-[#111111] text-white hover:bg-[#333333]"
                      : "bg-white text-[#111111] hover:bg-[#F0F0F0]"
                  }`}
                >
                  {isSaved ? (
                    <BookmarkCheck
                      className="w-3.5 h-3.5 shrink-0"
                      aria-hidden="true"
                    />
                  ) : (
                    <Bookmark
                      className="w-3.5 h-3.5 shrink-0"
                      aria-hidden="true"
                    />
                  )}
                </button>
              ) : null}

              {readOnly && onForkDisc ? (
                <span className="relative inline-flex shrink-0">
                  <HoldActionButton
                    icon={<CopyPlus className="w-3.5 h-3.5 shrink-0" />}
                    ariaLabel="長押しで自分のCDとしてコピー"
                    title="長押しで自分のCDとしてコピー"
                    onHoldStart={() => {
                      setCopyError(null);
                      setForkHint(false);
                    }}
                    onConfirm={onForkDisc}
                    onShortCancel={showForkHoldHint}
                  />
                  {forkHint ? (
                    <span
                      role="status"
                      aria-live="polite"
                      className="lacquer-popover-enter pointer-events-none absolute top-[calc(100%+7px)] left-1/2 -translate-x-1/2 z-30 whitespace-nowrap bg-[#111111] text-white border border-white/80 px-2.5 py-1 text-[10.5px] font-medium tracking-wide shadow-[2px_2px_0px_rgba(17,17,17,0.25)]"
                    >
                      <span
                        aria-hidden="true"
                        className="absolute -top-1 left-1/2 -translate-x-1/2 w-2 h-2 rotate-45 bg-[#111111]"
                      />
                      <span className="relative z-10">
                        長押しで自分のCDにコピー
                      </span>
                    </span>
                  ) : null}
                </span>
              ) : null}
            </div>
          </div>
        </div>

        <span role="status" aria-live="polite" className="sr-only">
          {urlCopied ? "ページURLをコピーしました" : ""}
        </span>

        {metaError || copyError ? (
          <p
            role="status"
            aria-live="polite"
            className="lacquer-popover-enter mt-2.5 px-2.5 py-1.5 bg-[#111111] text-white text-xs flex items-center gap-1.5"
          >
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{metaError ?? copyError}</span>
          </p>
        ) : null}
      </div>

      {/* Middle Area: Scrollable TRACK / DESIGN Tabbed Stage */}
      <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain lacquer-thin-scroll p-3.5 sm:p-4 bg-[#FAFAFA]">
        {!readOnly ? (
          <div className="pb-3 mb-3 border-b border-[#E5E5E5] flex items-center justify-between gap-2">
            <div
              role="tablist"
              aria-label="DISC表示切替"
              className="h-7 inline-grid grid-cols-2 border border-[#111111] bg-white font-mono text-[10px] font-bold tracking-wider shrink-0"
            >
              {(
                [
                  { id: "track", label: "TRACK" },
                  { id: "design", label: "DESIGN" },
                ] as const
              ).map((tab, idx) => (
                <button
                  key={tab.id}
                  id={`${tabBaseId}-tab-${tab.id}`}
                  type="button"
                  role="tab"
                  aria-selected={effectiveTab === tab.id}
                  aria-controls={`${tabBaseId}-panel-${tab.id}`}
                  onClick={() => handleSelectTab(tab.id)}
                  className={`w-full px-3 sm:px-3.5 h-full inline-flex items-center justify-center transition-colors cursor-pointer ${
                    idx > 0 ? "border-l border-[#111111]" : ""
                  } ${
                    effectiveTab === tab.id
                      ? "bg-[#111111] text-white"
                      : "text-[#111111] hover:bg-[#F0F0F0]"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {!readOnly && effectiveTab === "design" ? (
          <div
            key="panel-design"
            id={`${tabBaseId}-panel-design`}
            role="tabpanel"
            aria-labelledby={`${tabBaseId}-tab-design`}
            className="lacquer-fade-enter"
          >
            <div className="flex flex-col gap-3.5 sm:gap-2.5 min-w-0">
              {/* 1. Cover Style Previews (unified 1:1 module size) */}
              <div
                role="group"
                aria-label="カバーデザインを選択"
                data-case-color={activeCaseColor}
                className="min-w-0"
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-[10.5px] font-bold text-[#666666] shrink-0">
                    カバー
                  </span>
                  <span className="text-[10.5px] font-bold text-[#111111] truncate">
                    {COVER_STYLE_SPECS[activeCoverStyle].label}
                  </span>
                </div>
                <div className="grid grid-cols-7 gap-1.5">
                  {COVER_STYLE_IDS.map((styleId) => {
                    const spec = COVER_STYLE_SPECS[styleId];
                    const selected = activeCoverStyle === styleId;
                    return (
                      <button
                        key={styleId}
                        type="button"
                        aria-pressed={selected}
                        aria-label={`カバー: ${spec.label}`}
                        title={`${spec.label} — ${spec.description}`}
                        onClick={() => applyCaseTheme({ coverStyle: styleId })}
                        className={`group relative aspect-square w-full p-[2px] lacquer-jewel-shell flex overflow-hidden cursor-pointer transition-[border-color,transform] duration-150 active:scale-[0.95] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111] ${
                          selected
                            ? "border-2 border-[#111111]"
                            : "border border-[#CCCCCC] hover:border-[#111111]"
                        }`}
                      >
                        <div
                          aria-hidden="true"
                          className="w-[15%] shrink-0 lacquer-jewel-spine border-r border-[#111111]/35 flex flex-col items-center justify-between py-1 px-[1px]"
                        >
                          <span className="w-full h-1 lacquer-jewel-hinge" />
                          <span className="w-full h-1 lacquer-jewel-hinge" />
                        </div>
                        <div className="relative flex-1 min-w-0 lacquer-jewel-cavity overflow-hidden bg-[#14161a]">
                          <CdCoverArtwork
                            artworks={discArtworks}
                            coverStyle={styleId}
                            nodes={disc.nodes}
                            username={previewUsername}
                            grayscaleHover={false}
                            compact={true}
                            showThumbnailObi={true}
                          />
                          <div className="pointer-events-none absolute inset-0 z-20 lacquer-jewel-glare" />
                        </div>
                        {selected ? <SelectedTileBadge /> : null}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 2. Case Color Swatch Tiles (unified 1:1 module size) */}
              <div
                role="group"
                aria-label="ケースカラーを選択"
                className="border-t border-[#E5E5E5] pt-3 sm:pt-2 min-w-0"
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-[10.5px] font-bold text-[#666666] shrink-0">
                    ケースカラー
                  </span>
                  <span className="text-[10.5px] font-bold text-[#111111] truncate">
                    {CASE_COLOR_SPECS[activeCaseColor].label}
                  </span>
                </div>
                <div className="grid grid-cols-7 gap-1.5">
                  {CASE_COLOR_IDS.map((colorId) => {
                    const spec = CASE_COLOR_SPECS[colorId];
                    const selected = activeCaseColor === colorId;
                    return (
                      <button
                        key={colorId}
                        type="button"
                        data-case-color={colorId}
                        aria-pressed={selected}
                        aria-label={`ケースカラー: ${spec.label}`}
                        title={`${spec.label}ケース`}
                        onClick={() => applyCaseTheme({ caseColor: colorId })}
                        className={`group relative aspect-square w-full p-[2px] lacquer-jewel-shell flex overflow-hidden cursor-pointer transition-[border-color,transform] duration-150 active:scale-[0.95] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111] ${
                          selected
                            ? "border-2 border-[#111111]"
                            : "border border-[#CCCCCC] hover:border-[#111111]"
                        }`}
                      >
                        <div
                          aria-hidden="true"
                          className="w-[22%] shrink-0 lacquer-jewel-spine border-r border-[#111111]/30 flex flex-col items-center justify-between py-1 px-[1px]"
                        >
                          <span className="w-full h-1 lacquer-jewel-hinge" />
                          <span className="w-full h-1 lacquer-jewel-hinge" />
                        </div>
                        <div
                          className="relative flex-1 min-w-0 overflow-hidden"
                          style={{ backgroundColor: spec.swatch }}
                        >
                          <div className="pointer-events-none absolute inset-0 lacquer-jewel-glare" />
                        </div>
                        {selected ? <SelectedTileBadge /> : null}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 3. Lead Cover Jacket Picker (unified 1:1 module size) */}
              {disc.nodes.length > 0 ? (
                <div
                  role="group"
                  aria-label="表紙のジャケットを選択"
                  className="border-t border-[#E5E5E5] pt-3 sm:pt-2 min-w-0"
                >
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="text-[10.5px] font-bold text-[#666666] shrink-0">
                      表紙のジャケット
                    </span>
                    {featuredTrack ? (
                      <span className="text-[10.5px] font-bold text-[#111111] truncate">
                        {featuredTrack.title}
                      </span>
                    ) : null}
                  </div>
                  <div className="grid grid-cols-7 gap-1.5">
                    {disc.nodes.map((node) => {
                      const safeArtworkUrl = sanitizeHttpsUrl(node.artworkUrl);
                      const selected = featuredTrack?.id === node.id;
                      return (
                        <button
                          key={node.id}
                          type="button"
                          aria-pressed={selected}
                          aria-label={`表紙のジャケット: ${node.title} — ${node.artist}`}
                          title={`${node.title} — ${node.artist}`}
                          onClick={() => setFeaturedTrack(node.id)}
                          className={`relative aspect-square w-full bg-[#111111] overflow-hidden cursor-pointer transition-[border-color,transform] duration-150 active:scale-[0.95] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-white ${
                            selected
                              ? "border-2 border-[#111111]"
                              : "border border-[#CCCCCC] hover:border-[#111111]"
                          }`}
                        >
                          {safeArtworkUrl ? (
                            <img
                              src={safeArtworkUrl}
                              alt=""
                              loading="lazy"
                              decoding="async"
                              referrerPolicy="no-referrer"
                              className={`w-full h-full object-cover ${getYoutubeSquareCropClass(safeArtworkUrl)}`.trim()}
                            />
                          ) : (
                            <span className="w-full h-full flex items-center justify-center text-white/60">
                              <Disc3 aria-hidden="true" className="w-4 h-4" />
                            </span>
                          )}
                          {selected ? <SelectedTileBadge /> : null}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        ) : (
          <div
            key="panel-track"
            id={!readOnly ? `${tabBaseId}-panel-track` : undefined}
            role={!readOnly ? "tabpanel" : undefined}
            aria-labelledby={!readOnly ? `${tabBaseId}-tab-track` : undefined}
            className="lacquer-fade-enter"
          >
            {(() => {
              const visiblePlates = getVisibleDiscPlateIndices(
                disc.nodes,
                activePlateIndex,
                Boolean(readOnly)
              );
              const currentPlateIndex: DiscPlateIndex = visiblePlates.includes(
                activePlateIndex
              )
                ? activePlateIndex
                : (visiblePlates[0] ?? 0);
              const plateNodes = getNodesForPlate(
                disc.nodes,
                currentPlateIndex
              );
              const plateCountFormatted = String(plateNodes.length).padStart(
                2,
                "0"
              );
              const canAddTrack =
                !readOnly &&
                Boolean(onAddTrack) &&
                plateNodes.length < MAX_DISC_GROOVES;
              const showPlateSwitcher = readOnly
                ? visiblePlates.length > 1
                : disc.nodes.length > 0 || activePlateIndex > 0;

              return (
                <div>
                  <div className="flex items-center justify-between gap-2 mb-3 min-h-7">
                    {showPlateSwitcher ? (
                      <DiscPlateSwitcher readOnly={readOnly} />
                    ) : (
                      <span className="font-mono text-[10px] font-bold tracking-widest uppercase text-[#111111]">
                        DISC {currentPlateIndex + 1}
                      </span>
                    )}
                    <span className="font-mono text-[10px] text-[#666666] tabular-nums shrink-0">
                      {plateCountFormatted} / {MAX_DISC_GROOVES}
                    </span>
                  </div>

                  <div
                    key={`profile-plate-${currentPlateIndex}`}
                    className="lacquer-view-enter"
                  >
                    {plateNodes.length === 0 && !canAddTrack ? (
                      <div className="border border-dashed border-[#CCCCCC] bg-white/70 py-5 text-center">
                        <p className="text-[11px] text-[#888888]">
                          まだ曲がありません
                        </p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-4 sm:grid-cols-6 gap-1.5 sm:gap-2">
                        {plateNodes.map((node, slotIndex) => {
                          const slotNumber = String(slotIndex + 1).padStart(
                            2,
                            "0"
                          );
                          const safeArtworkUrl = sanitizeHttpsUrl(
                            node.artworkUrl
                          );
                          const displayYear = formatDisplayYear(node.year);
                          const isActive =
                            selectedNodeId === node.id ||
                            (isPlaying && playingNodeId === node.id);

                          return (
                            <button
                              key={node.id}
                              type="button"
                              onClick={() => onSelectTrack(node.id)}
                              aria-label={`DISC ${currentPlateIndex + 1} ${slotNumber}: ${node.title} — ${node.artist}`}
                              title={
                                displayYear
                                  ? `${node.title} — ${node.artist} · ${displayYear}`
                                  : `${node.title} — ${node.artist}`
                              }
                              className={`group relative aspect-square w-full bg-[#111111] text-left overflow-hidden cursor-pointer active:scale-[0.98] transition-[border-color,transform] duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-white ${
                                isActive
                                  ? "border-2 border-[#111111]"
                                  : "border border-[#CCCCCC] hover:border-[#111111]"
                              }`}
                            >
                              {safeArtworkUrl ? (
                                <img
                                  src={safeArtworkUrl}
                                  alt=""
                                  loading="lazy"
                                  decoding="async"
                                  referrerPolicy="no-referrer"
                                  className={`w-full h-full object-cover ${getYoutubeSquareCropClass(safeArtworkUrl)}`.trim()}
                                />
                              ) : (
                                <div className="w-full h-full flex items-center justify-center text-white/60">
                                  <Disc3 className="w-5 h-5" />
                                </div>
                              )}

                              {/* Slot Number Badge */}
                              <span
                                className={`absolute top-1 left-1 px-1 py-0.5 font-mono text-[8.5px] sm:text-[9px] leading-none tabular-nums border border-[#111111] ${
                                  isActive
                                    ? "bg-[#111111] text-white"
                                    : "bg-white/90 text-[#111111]"
                                }`}
                              >
                                {slotNumber}
                              </span>

                              {/* Bottom Gradient Caption */}
                              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/65 to-transparent px-1 sm:px-1.5 pt-3 pb-1">
                                <p className="text-[9.5px] sm:text-[10px] font-bold text-white leading-tight truncate">
                                  {node.title}
                                </p>
                                <p className="text-[8.5px] sm:text-[9px] text-white/80 leading-tight truncate mt-[1px]">
                                  {node.artist}
                                </p>
                              </div>
                            </button>
                          );
                        })}
                        {canAddTrack && onAddTrack ? (
                          <button
                            type="button"
                            onClick={() => onAddTrack(currentPlateIndex)}
                            aria-label={`DISC ${currentPlateIndex + 1} に曲を追加`}
                            title={`DISC ${currentPlateIndex + 1} に曲を追加`}
                            className="aspect-square w-full border border-dashed border-[#999999] hover:border-solid hover:border-[#111111] bg-white hover:bg-[#111111] text-[#666666] hover:text-white flex items-center justify-center cursor-pointer transition-colors active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#111111]"
                          >
                            <Plus className="w-4 h-4 sm:w-5 sm:h-5" />
                          </button>
                        ) : null}
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}
          </div>
        )}
      </div>
    </div>
  );
}

export function ProfileModal({
  open,
  onClose,
  readOnly = false,
  onSelectTrack,
  onAddTrack,
  onForkDisc,
  onUsernameChanged,
  routeRef,
  isSaved,
  onToggleSave,
  sharedPayload,
}: ProfileModalProps) {
  const commitBeforeCloseRef = useRef<(() => void) | null>(null);
  const { rendered, isExiting } = useAnimatedPresence(open, 140);

  const handleClose = useCallback(() => {
    commitBeforeCloseRef.current?.();
    onClose();
  }, [onClose]);

  const handleAddTrack = useCallback(
    (plateIndex: DiscPlateIndex) => {
      commitBeforeCloseRef.current?.();
      onAddTrack?.(plateIndex);
    },
    [onAddTrack]
  );

  if (!rendered || typeof document === "undefined") {
    return null;
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="プロフィールとDISC"
      aria-hidden={isExiting ? true : undefined}
      inert={isExiting}
      onPointerDown={(e) => {
        if (!isExiting && e.target === e.currentTarget) {
          handleClose();
        }
      }}
      className={`${
        isExiting
          ? "lacquer-backdrop-exit pointer-events-none"
          : "lacquer-backdrop-enter"
      } fixed inset-0 z-50 bg-[#111111]/40 backdrop-blur-[1.5px] overscroll-contain flex items-start justify-center px-2.5 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-4 sm:pt-[10vh] sm:pb-8`}
    >
      <div
        className={`${
          isExiting ? "lacquer-palette-exit" : "lacquer-palette-enter"
        } w-full max-w-xl bg-white border-2 border-[#111111] shadow-[6px_6px_0px_#111111] flex flex-col max-h-[calc(100dvh-1.5rem)] sm:max-h-[80dvh] overflow-hidden`}
      >
        <ProfileModalContent
          readOnly={readOnly}
          isExiting={isExiting}
          routeRef={routeRef}
          isSaved={isSaved}
          onToggleSave={onToggleSave}
          sharedPayload={sharedPayload}
          onSelectTrack={onSelectTrack}
          onAddTrack={onAddTrack ? handleAddTrack : undefined}
          onForkDisc={onForkDisc}
          onUsernameChanged={onUsernameChanged}
          onBeforeNavigate={handleClose}
          onRequestClose={handleClose}
          commitBeforeCloseRef={commitBeforeCloseRef}
        />
      </div>
    </div>,
    document.body
  );
}
