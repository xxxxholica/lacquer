"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import Link from "next/link";
import {
  AlertCircle,
  Bookmark,
  BookmarkCheck,
  Check,
  Disc3,
  Eye,
  FilePlus,
  GitFork,
  ImagePlus,
  Link2,
  QrCode,
  Settings,
  Trash2,
  X,
} from "lucide-react";
import {
  CdCoverArtwork,
  extractDiscArtworks,
} from "@/components/gallery/CdCoverArtwork";
import { ModalDialog } from "@/components/modals/ModalDialog";
import { UserAvatar } from "@/components/ui/UserAvatar";
import { MAX_DISC_GROOVES } from "@/constants/presets";
import { resizeAvatarFile } from "@/lib/avatarImage";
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
import {
  formatDiscHref,
  formatProfilePath,
  formatProfileQrPath,
  formatQrHref,
  formatSharedDiscPath,
  formatSharedQrPath,
  normalizeUsernameHandle,
  type DiscRouteRef,
} from "@/lib/handle";
import { encodePortableDiscPayload, toPortableDisc } from "@/lib/portableDisc";
import { createShortShareUrl } from "@/lib/shareApi";
import {
  addAvatarToStock,
  loadSyncedAvatarStock,
  MAX_AVATAR_STOCK,
  removeAvatarFromStock,
} from "@/lib/repository/avatarStock";
import {
  AVATAR_PRESET_IDS,
  sanitizeHttpsUrl,
  type AvatarPresetId,
} from "@/lib/urlSafety";
import { useDiscStore } from "@/store/useDiscStore";
import type { LacquerDisc } from "@/types/lacquer";
import { usePlayerStore } from "@/store/usePlayerStore";

const PRESET_LABELS: Record<AvatarPresetId, string> = {
  vinyl: "レコード",
  wave: "ウェーブ",
  grid: "グリッド",
  prism: "プリズム",
  needle: "トーンアーム",
  ring: "フレーム",
};

interface ProfileModalProps {
  open: boolean;
  onClose: () => void;
  readOnly?: boolean;
  onSelectTrack: (nodeId: string) => void;
  onForkDisc?: () => void;
  onDeleteDisc?: () => void;
  onUsernameChanged?: (nextUsername: string) => void;
  /** Explicit route target for Open / QR links */
  routeRef?: DiscRouteRef;
  /** Save / unsave control for shared or saved external discs */
  isSaved?: boolean;
  onToggleSave?: () => void;
  /** Show this disc (view-only) instead of the editor store disc, e.g. on the home gallery */
  discOverride?: LacquerDisc;
  /** Optional encoded payload when viewing a shared portable disc */
  sharedPayload?: string;
  /** Show the black "開く" link to the CD page (used outside the CD view) */
  showOpenLink?: boolean;
}

const SLOT_INDICES = Array.from({ length: MAX_DISC_GROOVES }, (_, idx) => idx);
const STOCK_SLOT_INDICES = Array.from(
  { length: MAX_AVATAR_STOCK },
  (_, idx) => idx
);
const HOLD_ACTION_MS = 900;

interface HoldActionButtonProps {
  icon: ReactNode;
  label: string;
  ariaLabel: string;
  title: string;
  durationMs?: number;
  onConfirm: () => void;
}

/** Width-stable press-and-hold confirmation button with progress fill. */
function HoldActionButton({
  icon,
  label,
  ariaLabel,
  title,
  durationMs = HOLD_ACTION_MS,
  onConfirm,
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

  const cancelHold = () => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    setIsHolding(false);
  };

  const startHold = () => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
    }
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
      onPointerUp={cancelHold}
      onPointerLeave={cancelHold}
      onPointerCancel={cancelHold}
      onKeyDown={(e) => {
        if ((e.key === "Enter" || e.key === " ") && !e.repeat) {
          e.preventDefault();
          startHold();
        }
      }}
      onKeyUp={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          cancelHold();
        }
      }}
      onBlur={cancelHold}
      onContextMenu={(e) => e.preventDefault()}
      className="relative isolate overflow-hidden touch-none select-none h-7 px-1.5 sm:px-2.5 border border-[#111111] bg-white hover:bg-[#F5F5F5] text-[10px] sm:text-[11px] font-medium tracking-wider whitespace-nowrap shrink-0 inline-flex items-center justify-center transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111]"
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
      <span className="relative z-10 inline-flex items-center justify-center gap-1 sm:gap-1.5 text-white mix-blend-difference pointer-events-none">
        {icon}
        <span>{label}</span>
      </span>
    </button>
  );
}

function SelectedTileBadge() {
  return (
    <span className="absolute top-1 right-1 w-5 h-5 bg-[#111111] text-white border border-white flex items-center justify-center pointer-events-none">
      <Check className="w-3 h-3" />
    </span>
  );
}

function ProfileModalContent({
  readOnly,
  onClose,
  onSelectTrack,
  onForkDisc,
  onDeleteDisc,
  onUsernameChanged,
  onBeforeNavigate,
  commitBeforeCloseRef,
  routeRef,
  isSaved = false,
  onToggleSave,
  discOverride,
  sharedPayload,
  showOpenLink,
}: Omit<ProfileModalProps, "open"> & {
  onBeforeNavigate: () => void;
  commitBeforeCloseRef: RefObject<(() => void) | null>;
}) {
  const storeDisc = useDiscStore((s) => s.disc);
  const storeSelectedNodeId = useDiscStore((s) => s.selectedNodeId);
  const disc = discOverride ?? storeDisc;
  const selectedNodeId = discOverride ? null : storeSelectedNodeId;
  const updateDiscMeta = useDiscStore((s) => s.updateDiscMeta);
  const resetToBlank = useDiscStore((s) => s.resetToBlank);
  const deleteCurrentDisc = useDiscStore((s) => s.deleteCurrentDisc);

  const storePlayingNodeId = usePlayerStore((s) => s.playingNodeId);
  const storeIsPlaying = usePlayerStore((s) => s.isPlaying);
  const playingNodeId = discOverride ? null : storePlayingNodeId;
  const isPlaying = discOverride ? false : storeIsPlaying;
  const stopPlayback = usePlayerStore((s) => s.stopPlayback);

  const [isEditing, setIsEditing] = useState(false);
  const [editTab, setEditTab] = useState<"case" | "icons">("case");
  const [urlCopied, setUrlCopied] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  const [draftUsername, setDraftUsername] = useState(disc.username);
  const [draftBio, setDraftBio] = useState(disc.bio ?? "");
  const [avatarStock, setAvatarStock] = useState<string[]>(() =>
    loadSyncedAvatarStock(disc.avatarUrl)
  );
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [metaError, setMetaError] = useState<string | null>(null);

  const usernameInputRef = useRef<HTMLInputElement | null>(null);
  const avatarFileId = useId();
  const usernameId = useId();
  const bioId = useId();

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    commitBeforeCloseRef.current = () => {
      if (readOnly || !isEditing) return;
      if (draftUsername === disc.username) return;
      const result = updateDiscMeta({
        username: draftUsername,
        bio: draftBio,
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
    draftBio,
    draftUsername,
    isEditing,
    onUsernameChanged,
    readOnly,
    updateDiscMeta,
  ]);

  const countFormatted = String(disc.nodes.length).padStart(2, "0");
  const totalIconSlots = AVATAR_PRESET_IDS.length + 1 + MAX_AVATAR_STOCK;
  const iconCountFormatted = String(
    AVATAR_PRESET_IDS.length + 1 + avatarStock.length
  ).padStart(2, "0");
  const bioText = disc.bio?.trim() ?? "";

  const blankResetButton =
    !readOnly && disc.nodes.length > 0 ? (
      <HoldActionButton
        icon={<FilePlus className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />}
        label="白紙にする"
        ariaLabel="長押しで白紙にする"
        title="長押しで白紙にする"
        onConfirm={() => {
          stopPlayback();
          resetToBlank();
          onClose();
        }}
      />
    ) : null;

  const deleteDiscButton =
    !readOnly && onDeleteDisc ? (
      <HoldActionButton
        icon={<Trash2 className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />}
        label="削除"
        ariaLabel="長押しでこのCDを削除"
        title="長押しでこのCDをCREATEDから削除"
        onConfirm={() => {
          stopPlayback();
          deleteCurrentDisc();
          onDeleteDisc();
        }}
      />
    ) : null;

  const openHref = routeRef
    ? formatDiscHref(routeRef)
    : sharedPayload
      ? formatSharedDiscPath(sharedPayload)
      : formatProfilePath(disc.username);
  const qrHref = routeRef
    ? formatQrHref(routeRef)
    : sharedPayload
      ? formatSharedQrPath(sharedPayload)
      : formatProfileQrPath(disc.username);
  const previewUsername =
    normalizeUsernameHandle(draftUsername) || disc.username;
  const isDefaultAvatar = !disc.avatarUrl;

  const handleCopyUrl = async () => {
    setCopyError(null);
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
      await navigator.clipboard.writeText(shareUrl);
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

  const commitUsernameIfChanged = (): boolean => {
    if (draftUsername === disc.username) {
      setMetaError(null);
      return true;
    }

    const previousUsername = disc.username;
    const result = updateDiscMeta({
      username: draftUsername,
      bio: draftBio,
      avatarUrl: disc.avatarUrl,
    });

    if (!result.ok) {
      setMetaError(result.error ?? "ユーザー名の保存に失敗しました。");
      usernameInputRef.current?.focus();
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

  const handleEnterEditMode = () => {
    if (readOnly) return;
    setAvatarStock(loadSyncedAvatarStock(disc.avatarUrl));
    setDraftUsername(disc.username);
    setDraftBio(disc.bio ?? "");
    setAvatarError(null);
    setMetaError(null);
    setIsEditing(true);
  };

  const handleExitEditMode = () => {
    setAvatarError(null);
    if (!commitUsernameIfChanged()) return;
    setIsEditing(false);
  };

  const applyAvatar = (nextAvatarUrl: string) => {
    setAvatarError(null);
    setMetaError(null);
    updateDiscMeta({
      username: disc.username,
      bio: draftBio,
      avatarUrl: nextAvatarUrl,
    });
  };

  const applyCaseTheme = (patch: {
    caseColor?: CaseColorId;
    coverStyle?: CoverStyleId;
  }) => {
    setAvatarError(null);
    setMetaError(null);
    updateDiscMeta({
      username: disc.username,
      bio: draftBio,
      avatarUrl: disc.avatarUrl,
      ...patch,
    });
  };

  const activeCaseColor = resolveCaseColor(disc.caseColor);
  const activeCoverStyle = resolveCoverStyle(disc.coverStyle);
  const discArtworks = extractDiscArtworks(disc.nodes, 4);
  const isPreviewVerticalObi = COVER_STYLE_SPECS[activeCoverStyle].usesVerticalObi;

  const handleAvatarFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setAvatarError(null);
    setMetaError(null);
    try {
      const resized = await resizeAvatarFile(file);
      const nextStock = addAvatarToStock(resized, avatarStock);
      setAvatarStock(nextStock);
      applyAvatar(resized);
    } catch (err) {
      setAvatarError(
        err instanceof Error
          ? err.message
          : "アイコン画像の処理に失敗しました。"
      );
    }
  };

  const handleRemoveFromStock = (dataUrl: string) => {
    setAvatarStock(removeAvatarFromStock(dataUrl, avatarStock));
    if (disc.avatarUrl === dataUrl) {
      applyAvatar("");
      return;
    }
    setAvatarError(null);
    setMetaError(null);
  };

  const handleSubmitMeta = (e: React.FormEvent) => {
    e.preventDefault();
    handleExitEditMode();
  };

  return (
    <div>
      {/* Top Profile Band: Seamless View <-> Inline Settings Cross-Fade */}
      <div className="p-3.5 sm:p-4 border-b border-[#E5E5E5] bg-white">
        <div className="flex gap-3.5 sm:gap-4 items-stretch">
          <UserAvatar
            username={isEditing && !readOnly ? previewUsername : disc.username}
            avatarUrl={disc.avatarUrl}
            sizeClass="w-[108px] h-[108px] sm:w-28 sm:h-28"
            className="self-start"
            monogramClassName="text-2xl sm:text-3xl"
            decorative={true}
          />

          <div className="min-w-0 flex-1 min-h-[108px] sm:min-h-28 flex flex-col justify-between gap-1.5">
            <div className="lacquer-panel-stage">
              <div
                data-side="profile-view"
                data-active={!(isEditing && !readOnly)}
                aria-hidden={isEditing && !readOnly ? true : undefined}
                inert={isEditing && !readOnly}
                className="lacquer-panel-pane"
              >
                <h3 className="font-mono text-[15px] sm:text-base font-bold text-[#111111] leading-snug break-all">
                  @{disc.username}
                </h3>

                {bioText ? (
                  <p className="mt-1 text-[12px] sm:text-[13px] leading-relaxed text-[#222222] whitespace-pre-line break-words">
                    {bioText}
                  </p>
                ) : (
                  <p className="mt-1 text-xs text-[#666666]">
                    この盤のコメントはまだ設定されていません。
                  </p>
                )}
              </div>

              {!readOnly ? (
                <form
                  onSubmit={handleSubmitMeta}
                  data-side="profile-edit"
                  data-active={isEditing}
                  aria-hidden={!isEditing ? true : undefined}
                  inert={!isEditing}
                  className="lacquer-panel-pane flex flex-col gap-1.5"
                >
                  <div>
                    <label htmlFor={usernameId} className="sr-only">
                      @ユーザー名
                    </label>
                    <div className="h-6 flex items-center border border-[#111111] bg-white focus-within:outline focus-within:outline-2 focus-within:outline-[#111111] focus-within:outline-offset-[-1px]">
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
                        className="w-full h-full px-1.5 bg-transparent font-mono text-xs leading-tight font-bold text-[#111111] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor={bioId} className="sr-only">
                      この盤のコメント
                    </label>
                    <div
                      className="lacquer-growable-textarea"
                      data-replicated-value={draftBio}
                    >
                      <textarea
                        id={bioId}
                        name="bio"
                        rows={2}
                        maxLength={160}
                        value={draftBio}
                        onChange={(e) => {
                          const nextBio = e.target.value;
                          setDraftBio(nextBio);
                          updateDiscMeta({
                            username: disc.username,
                            bio: nextBio,
                            avatarUrl: disc.avatarUrl,
                          });
                        }}
                        placeholder="この盤のコメント・説明（最大160文字）"
                        className="block w-full px-2 py-1 border border-[#111111] text-[12px] leading-[1.33] placeholder:text-[#888888] resize-none"
                      />
                    </div>
                  </div>
                </form>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-1 sm:gap-1.5">
              {showOpenLink ? (
                <Link
                  href={openHref}
                  onClick={onBeforeNavigate}
                  aria-label={`@${disc.username} の原盤を開く`}
                  className="h-7 px-3 border border-[#111111] bg-[#111111] text-white hover:bg-[#333333] inline-flex items-center justify-center shrink-0 text-[11px] font-bold tracking-wider transition-colors active:scale-[0.95] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111]"
                >
                  開く
                </Link>
              ) : null}
              <button
                type="button"
                onClick={handleCopyUrl}
                aria-label={
                  urlCopied
                    ? "共有URLをコピーしました"
                    : `共有URLをコピー (@${disc.username})`
                }
                title={
                  urlCopied
                    ? "共有URLをコピーしました"
                    : `共有URLをコピー (@${disc.username})`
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
                aria-label={`共有QRカードを開く (@${disc.username})`}
                title="共有QRカード（3D CD / PNG書き出し）"
                className="w-7 h-7 border border-[#111111] bg-white text-[#111111] hover:bg-[#111111] hover:text-white inline-flex items-center justify-center shrink-0 transition-colors active:scale-[0.95] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111]"
              >
                <QrCode className="w-3.5 h-3.5" />
              </Link>

              {readOnly && onToggleSave ? (
                <button
                  type="button"
                  onClick={onToggleSave}
                  title={
                    isSaved
                      ? "SAVEDに保存済み（クリックで外す）"
                      : "このCDをSAVEDにローカル保存"
                  }
                  className={`h-7 px-2 sm:px-2.5 border border-[#111111] text-[10px] sm:text-[11px] font-medium tracking-wider whitespace-nowrap shrink-0 inline-flex items-center justify-center gap-1 sm:gap-1.5 transition-colors active:scale-[0.95] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111] ${
                    isSaved
                      ? "bg-[#111111] text-white hover:bg-[#333333]"
                      : "bg-white text-[#111111] hover:bg-[#111111] hover:text-white"
                  }`}
                >
                  {isSaved ? (
                    <BookmarkCheck className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" aria-hidden="true" />
                  ) : (
                    <Bookmark className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" aria-hidden="true" />
                  )}
                  <span>{isSaved ? "保存済み" : "保存"}</span>
                </button>
              ) : null}

              {readOnly && onForkDisc ? (
                <HoldActionButton
                  icon={
                    <GitFork className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
                  }
                  label="フォークする"
                  ariaLabel="長押しでこの盤を新しいCDとしてフォーク"
                  title="長押しでCREATEDに新しいCDとしてコピー"
                  onConfirm={onForkDisc}
                />
              ) : !readOnly ? (
                <>
                  <button
                    type="button"
                    onClick={
                      isEditing ? handleExitEditMode : handleEnterEditMode
                    }
                    title={
                      isEditing
                        ? "プレビューに切り替え"
                        : "編集モードに切り替え"
                    }
                    className={`h-7 px-1.5 sm:px-2.5 border border-[#111111] text-[10px] sm:text-[11px] font-medium tracking-wider whitespace-nowrap shrink-0 inline-flex items-center justify-center gap-1 sm:gap-1.5 transition-colors active:scale-[0.95] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111] ${
                      isEditing
                        ? "bg-[#111111] text-white hover:bg-[#333333]"
                        : "bg-white text-[#111111] hover:bg-[#111111] hover:text-white"
                    }`}
                  >
                    {isEditing ? (
                      <>
                        <Eye className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
                        <span>プレビュー</span>
                      </>
                    ) : (
                      <>
                        <Settings className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
                        <span>編集モード</span>
                      </>
                    )}
                  </button>
                  {blankResetButton}
                  {deleteDiscButton}
                </>
              ) : null}
            </div>
          </div>
        </div>

        <span role="status" aria-live="polite" className="sr-only">
          {urlCopied ? "ページURLをコピーしました" : ""}
        </span>

        {avatarError || metaError || copyError ? (
          <p
            role="status"
            aria-live="polite"
            className="mt-3 px-2.5 py-1.5 bg-[#111111] text-white text-xs flex items-center gap-1.5"
          >
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{avatarError ?? metaError ?? copyError}</span>
          </p>
        ) : null}
      </div>

      {/* Middle Grid Area: 12-Track Grid (View) <-> Case & Icon Editor (Settings) */}
      <div className="lacquer-panel-stage bg-[#FAFAFA]">
        {!readOnly ? (
          <div
            data-side="icons"
            data-active={isEditing}
            aria-hidden={!isEditing ? true : undefined}
            inert={!isEditing}
            className="lacquer-panel-pane p-3.5 sm:p-4"
          >
            {/* Editor Sub-Tabs: CASE / ICONS */}
            <div className="mb-3 flex items-center justify-between gap-2">
              <div
                role="tablist"
                aria-label="編集項目"
                className="inline-flex items-stretch border border-[#111111] bg-white font-mono text-[10px] font-bold tracking-wider"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={editTab === "case"}
                  onClick={() => setEditTab("case")}
                  className={`px-2.5 h-6 inline-flex items-center justify-center transition-colors cursor-pointer ${
                    editTab === "case"
                      ? "bg-[#111111] text-white"
                      : "text-[#111111] hover:bg-[#F0F0F0]"
                  }`}
                >
                  CASE
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={editTab === "icons"}
                  onClick={() => setEditTab("icons")}
                  className={`px-2.5 h-6 border-l border-[#111111] inline-flex items-center justify-center transition-colors cursor-pointer ${
                    editTab === "icons"
                      ? "bg-[#111111] text-white"
                      : "text-[#111111] hover:bg-[#F0F0F0]"
                  }`}
                >
                  ICONS ({iconCountFormatted}/{totalIconSlots})
                </button>
              </div>
              <span className="font-mono text-[10px] text-[#666666] truncate">
                {editTab === "case"
                  ? `${CASE_COLOR_SPECS[activeCaseColor].label} / ${COVER_STYLE_SPECS[activeCoverStyle].label}`
                  : "プロフィール共通アイコン"}
              </span>
            </div>

            {editTab === "case" ? (
              <div className="flex flex-col gap-3.5">
                {/* Compact Live Jewel Case Preview */}
                <div className="flex items-center gap-3.5 border border-[#E5E5E5] bg-white p-2.5">
                  <div className="w-32 sm:w-36 shrink-0">
                    <div
                      data-case-color={activeCaseColor}
                      className="relative aspect-[142/125] w-full p-[2px] lacquer-jewel-shell flex overflow-hidden pointer-events-none select-none"
                    >
                      <div
                        aria-hidden="true"
                        className="w-[13.5%] shrink-0 lacquer-jewel-spine border-r border-[#111111]/35 flex flex-col items-center justify-between py-1 px-0.5"
                      >
                        <span className="w-full h-1.5 lacquer-jewel-hinge" />
                        <span className="px-0.5 py-0.5 lacquer-jewel-badge font-mono text-[6px] font-bold [writing-mode:vertical-rl] rotate-180 tabular-nums">
                          {countFormatted}/{MAX_DISC_GROOVES}
                        </span>
                        <span className="w-full h-1.5 lacquer-jewel-hinge" />
                      </div>
                      <div className="flex-1 min-w-0 relative lacquer-jewel-cavity bg-[#14161a] flex flex-col justify-end overflow-hidden">
                        <div className="absolute inset-0">
                          <CdCoverArtwork
                            artworks={discArtworks}
                            coverStyle={activeCoverStyle}
                            nodes={disc.nodes}
                            username={previewUsername}
                            grayscaleHover={false}
                          />
                        </div>
                        {isPreviewVerticalObi ? (
                          <div className="absolute inset-y-0 left-0 z-10 w-[30%] bg-[#FAF7F0]/95 border-r border-[#111111]/80 flex flex-col items-center overflow-hidden">
                            <span
                              className="w-full h-1 shrink-0"
                              style={{
                                backgroundColor: "var(--jewel-accent, #a63429)",
                              }}
                            />
                            <span className="my-auto font-mono text-[6px] font-bold text-[#111111] [writing-mode:vertical-rl] truncate max-h-[70%]">
                              @{previewUsername}
                            </span>
                          </div>
                        ) : (
                          <div className="relative z-10 mt-auto bg-white/94 border-t border-[#111111]/80 px-1.5 py-1 flex items-center gap-1">
                            <span className="font-mono text-[7px] font-bold text-[#111111] truncate">
                              @{previewUsername}
                            </span>
                          </div>
                        )}
                        <div className="pointer-events-none absolute inset-0 z-20 lacquer-jewel-glare" />
                      </div>
                    </div>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-mono text-[10px] font-bold tracking-widest uppercase text-[#666666]">
                      DISC JACKET PREVIEW
                    </p>
                    <p className="text-xs font-bold text-[#111111] mt-1">
                      {CASE_COLOR_SPECS[activeCaseColor].label}ケース ×{" "}
                      {COVER_STYLE_SPECS[activeCoverStyle].label}
                    </p>
                    <p className="text-[11px] text-[#666666] leading-snug mt-0.5">
                      {COVER_STYLE_SPECS[activeCoverStyle].description}。この盤の棚・3D表示・PNG書き出し・共有URLに反映されます。
                    </p>
                  </div>
                </div>

                {/* Case Color Swatches (7 colors) */}
                <fieldset className="border-0 p-0 m-0">
                  <legend className="font-mono text-[10px] font-semibold uppercase tracking-widest text-[#666666] mb-1.5">
                    CASE COLOR
                  </legend>
                  <div className="grid grid-cols-7 gap-1.5">
                    {CASE_COLOR_IDS.map((colorId) => {
                      const spec = CASE_COLOR_SPECS[colorId];
                      const selected = activeCaseColor === colorId;
                      return (
                        <button
                          key={colorId}
                          type="button"
                          aria-pressed={selected}
                          aria-label={`ケースカラー: ${spec.label}`}
                          title={spec.label}
                          onClick={() => applyCaseTheme({ caseColor: colorId })}
                          className={`flex flex-col items-center gap-1 p-1 bg-white cursor-pointer transition-[border-color,transform] duration-150 active:scale-[0.96] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111] ${
                            selected
                              ? "border-2 border-[#111111]"
                              : "border border-[#CCCCCC] hover:border-[#111111]"
                          }`}
                        >
                          <span
                            className="relative w-full aspect-square border border-[#111111]/35 flex items-center justify-center"
                            style={{ backgroundColor: spec.swatch }}
                          >
                            {selected ? (
                              <Check
                                className={`w-3.5 h-3.5 ${
                                  spec.isDark ? "text-white" : "text-[#111111]"
                                }`}
                                aria-hidden="true"
                              />
                            ) : null}
                          </span>
                          <span className="text-[9px] font-bold text-[#222222] leading-none truncate max-w-full">
                            {spec.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </fieldset>

                {/* Cover Design Grid (8 styles) */}
                <fieldset className="border-0 p-0 m-0">
                  <legend className="font-mono text-[10px] font-semibold uppercase tracking-widest text-[#666666] mb-1.5">
                    COVER DESIGN
                  </legend>
                  <div className="grid grid-cols-4 gap-2">
                    {COVER_STYLE_IDS.map((styleId) => {
                      const spec = COVER_STYLE_SPECS[styleId];
                      const selected = activeCoverStyle === styleId;
                      return (
                        <button
                          key={styleId}
                          type="button"
                          aria-pressed={selected}
                          aria-label={`カバーデザイン: ${spec.label}`}
                          title={`${spec.label} — ${spec.description}`}
                          onClick={() => applyCaseTheme({ coverStyle: styleId })}
                          className={`group relative flex flex-col overflow-hidden bg-white text-left cursor-pointer transition-[border-color,transform] duration-150 active:scale-[0.97] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111] ${
                            selected
                              ? "border-2 border-[#111111]"
                              : "border border-[#CCCCCC] hover:border-[#111111]"
                          }`}
                        >
                          <div className="relative aspect-square w-full overflow-hidden bg-[#14161a]">
                            <CdCoverArtwork
                              artworks={discArtworks}
                              coverStyle={styleId}
                              nodes={disc.nodes}
                              username={previewUsername}
                              grayscaleHover={false}
                              showThumbnailObi={true}
                            />
                            {selected ? <SelectedTileBadge /> : null}
                          </div>
                          <span
                            className={`w-full px-1.5 py-1 text-[9.5px] font-bold text-center truncate border-t ${
                              selected
                                ? "bg-[#111111] text-white border-[#111111]"
                                : "bg-white text-[#111111] border-[#E5E5E5]"
                            }`}
                          >
                            {spec.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </fieldset>
              </div>
            ) : (
              <fieldset className="border-0 p-0 m-0">
                <legend className="sr-only">アイコンを選択</legend>
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 sm:gap-2.5">
            {/* Tile 1: Image Upload */}
            <div className="relative aspect-square w-full">
              <input
                id={avatarFileId}
                name="avatarFile"
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                onChange={handleAvatarFileChange}
                className="peer sr-only"
              />
              <label
                htmlFor={avatarFileId}
                className="w-full h-full border border-dashed border-[#111111] bg-white text-[#111111] hover:bg-[#F0F0F0] flex flex-col items-center justify-center gap-1.5 cursor-pointer select-none transition-colors peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[#111111]"
              >
                <ImagePlus className="w-5 h-5" />
                <span className="font-mono text-[10px] font-bold tracking-wider">
                  アップロード
                </span>
              </label>
            </div>

            {/* Tiles 2-7: Geometric Presets */}
            {AVATAR_PRESET_IDS.map((presetId) => {
              const value = `preset:${presetId}`;
              const selected = disc.avatarUrl === value;
              return (
                <button
                  key={presetId}
                  type="button"
                  aria-pressed={selected}
                  aria-label={`アイコンプリセット: ${PRESET_LABELS[presetId]}`}
                  title={PRESET_LABELS[presetId]}
                  onClick={() => applyAvatar(`preset:${presetId}`)}
                  className={`relative aspect-square w-full overflow-hidden cursor-pointer transition-[border-color,transform] duration-150 active:scale-[0.97] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111] ${
                    selected
                      ? "border-2 border-[#111111]"
                      : "border border-[#CCCCCC] hover:border-[#111111]"
                  }`}
                >
                  <UserAvatar
                    username={previewUsername}
                    avatarUrl={value}
                    sizeClass="w-full h-full"
                    className="!border-0"
                    decorative={true}
                  />
                  {selected ? <SelectedTileBadge /> : null}
                </button>
              );
            })}

            {/* Tile 8: Monogram Initials */}
            <button
              type="button"
              aria-pressed={isDefaultAvatar}
              aria-label="イニシャルアイコン"
              title="イニシャル"
              onClick={() => applyAvatar("")}
              className={`relative aspect-square w-full overflow-hidden cursor-pointer transition-[border-color,transform] duration-150 active:scale-[0.97] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111] ${
                isDefaultAvatar
                  ? "border-2 border-[#111111]"
                  : "border border-[#CCCCCC] hover:border-[#111111]"
              }`}
            >
              <UserAvatar
                username={previewUsername}
                avatarUrl=""
                sizeClass="w-full h-full"
                className="!border-0"
                monogramClassName="text-2xl"
                decorative={true}
              />
              {isDefaultAvatar ? <SelectedTileBadge /> : null}
            </button>

            {/* Tiles 9-12: Uploaded Avatar Stock (4 slots) */}
            {STOCK_SLOT_INDICES.map((stockIdx) => {
              const stockUrl = avatarStock[stockIdx];
              if (!stockUrl) {
                return (
                  <div
                    key={`stock-empty-${stockIdx}`}
                    aria-hidden="true"
                    className="aspect-square w-full border border-dashed border-[#CCCCCC] bg-[#FAFAFA]"
                  />
                );
              }

              const selected = disc.avatarUrl === stockUrl;
              return (
                <div
                  key={`stock-${stockUrl.slice(0, 48)}-${stockIdx}`}
                  className="relative aspect-square w-full group"
                >
                  <button
                    type="button"
                    aria-pressed={selected}
                    aria-label={`ストックアイコン ${stockIdx + 1}`}
                    title={`ストックアイコン ${stockIdx + 1}`}
                    onClick={() => applyAvatar(stockUrl)}
                    className={`relative w-full h-full overflow-hidden cursor-pointer transition-[border-color,transform] duration-150 active:scale-[0.97] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111] ${
                      selected
                        ? "border-2 border-[#111111]"
                        : "border border-[#CCCCCC] hover:border-[#111111]"
                    }`}
                  >
                    <UserAvatar
                      username={previewUsername}
                      avatarUrl={stockUrl}
                      sizeClass="w-full h-full"
                      className="!border-0"
                      decorative={true}
                    />
                    {selected ? <SelectedTileBadge /> : null}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleRemoveFromStock(stockUrl)}
                    aria-label={`ストックアイコン ${stockIdx + 1} を削除`}
                    title="ストックから削除"
                    className="absolute top-1 left-1 w-5 h-5 border border-[#111111] bg-white/95 text-[#111111] hover:bg-[#111111] hover:text-white inline-flex items-center justify-center transition-opacity opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#111111]"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
                </div>
              </fieldset>
            )}
          </div>
        ) : null}

        <div
          data-side="tracks"
          data-active={!(isEditing && !readOnly)}
          aria-hidden={isEditing && !readOnly ? true : undefined}
          inert={isEditing && !readOnly}
          className="lacquer-panel-pane p-3.5 sm:p-4"
        >
          <div className="h-6 mb-2.5 flex items-center justify-between gap-2">
            <h3 className="font-mono text-[10px] font-semibold uppercase tracking-widest text-[#666666] whitespace-nowrap shrink-0">
              TRACKS — {countFormatted} / {MAX_DISC_GROOVES}
            </h3>
          </div>

          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 sm:gap-2.5">
            {SLOT_INDICES.map((slotIndex) => {
              const node = disc.nodes[slotIndex];
              const slotNumber = String(slotIndex + 1).padStart(2, "0");

              if (!node) {
                return (
                  <div
                    key={`empty-${slotNumber}`}
                    aria-hidden="true"
                    className="aspect-square w-full border border-dashed border-[#CCCCCC] bg-[#FAFAFA] flex items-center justify-center select-none"
                  >
                    <span className="font-mono text-[10px] text-[#BBBBBB] tabular-nums">
                      {slotNumber}
                    </span>
                  </div>
                );
              }

              const safeArtworkUrl = sanitizeHttpsUrl(node.artworkUrl);
              const isActive =
                selectedNodeId === node.id ||
                (isPlaying && playingNodeId === node.id);

              return (
                <button
                  key={node.id}
                  type="button"
                  onClick={() => onSelectTrack(node.id)}
                  aria-label={`${slotNumber}: ${node.title} — ${node.artist}`}
                  title={`${node.title} — ${node.artist} (${node.year})`}
                  className={`group relative aspect-square w-full bg-[#111111] overflow-hidden text-left cursor-pointer transition-[border-color,transform] duration-150 active:scale-[0.97] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111] ${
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
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-white/60">
                      <Disc3 className="w-6 h-6" />
                    </div>
                  )}

                  {/* Slot Number Badge */}
                  <span
                    className={`absolute top-1 left-1 px-1 py-0.5 font-mono text-[9px] leading-none tabular-nums border border-[#111111] ${
                      isActive
                        ? "bg-[#111111] text-white"
                        : "bg-white/90 text-[#111111]"
                    }`}
                  >
                    {slotNumber}
                  </span>

                  {/* Bottom Gradient Caption */}
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/65 to-transparent px-1.5 pt-4 pb-1.5">
                    <p className="text-[10px] font-bold text-white leading-tight truncate">
                      {node.title}
                    </p>
                    <p className="text-[9px] text-white/80 leading-tight truncate mt-0.5">
                      {node.artist}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

        </div>
      </div>
    </div>
  );
}

export function ProfileModal({
  open,
  onClose,
  readOnly = false,
  onSelectTrack,
  onForkDisc,
  onDeleteDisc,
  onUsernameChanged,
  routeRef,
  isSaved,
  onToggleSave,
  discOverride,
  sharedPayload,
  showOpenLink,
}: ProfileModalProps) {
  const commitBeforeCloseRef = useRef<(() => void) | null>(null);

  const handleDialogClose = () => {
    commitBeforeCloseRef.current?.();
    onClose();
  };

  return (
    <ModalDialog
      open={open}
      onClose={handleDialogClose}
      title="PROFILE"
      maxWidthClass="max-w-xl"
    >
      {open ? (
        <ProfileModalContent
          readOnly={discOverride ? true : readOnly}
          discOverride={discOverride}
          routeRef={routeRef}
          isSaved={isSaved}
          onToggleSave={onToggleSave}
          sharedPayload={sharedPayload}
          showOpenLink={showOpenLink}
          onClose={onClose}
          onSelectTrack={onSelectTrack}
          onForkDisc={onForkDisc}
          onDeleteDisc={onDeleteDisc}
          onUsernameChanged={onUsernameChanged}
          onBeforeNavigate={handleDialogClose}
          commitBeforeCloseRef={commitBeforeCloseRef}
        />
      ) : null}
    </ModalDialog>
  );
}
