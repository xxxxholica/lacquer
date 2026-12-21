"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  Check,
  Pause,
  Pencil,
  Play,
  Plus,
} from "lucide-react";
import { MAX_DISC_GROOVES, MAX_NOTE_LENGTH } from "@/constants/presets";
import { getNodesForPlate } from "@/lib/discPlates";
import { formatTimecode } from "@/lib/playbackActions";
import { formatDisplayYear, PLACEHOLDER_YEAR } from "@/lib/trackYear";
import { sanitizeHttpsUrl } from "@/lib/urlSafety";
import { TrackArtwork } from "@/components/ui/TrackArtwork";
import { YouTubePlayerBox } from "@/components/player/YouTubePlayerBox";
import { useDiscStore } from "@/store/useDiscStore";
import { usePlayerStore } from "@/store/usePlayerStore";
import type { TrackNode } from "@/types/lacquer";

interface ContextPlayerPaneProps {
  readOnly?: boolean;
  onAddNextFromNode: (parentNodeId: string) => void;
  renderDesktopYouTube?: boolean;
}

const LETTER_LINE_HEIGHT_PX = 32;
const LETTER_MAX_LINES = 7;
const LETTER_MAX_HEIGHT_PX = LETTER_LINE_HEIGHT_PX * LETTER_MAX_LINES;
const NOTE_TEXT_TYPOGRAPHY_CLASS =
  "text-[13px] sm:text-[13.5px] leading-[32px] tracking-[0.015em]";

type StreamingServiceId = "apple-music" | "spotify" | "youtube";

function StreamingServiceIcon({
  service,
  className = "w-4 h-4",
}: {
  service: StreamingServiceId;
  className?: string;
}) {
  const spotifyMaskId = useId();

  if (service === "apple-music") {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="currentColor"
        aria-hidden="true"
        className={className}
      >
        <path d="M9.0 17.6 V6.6 Q9.0 5.6 10.0 5.38 L18.2 3.6 Q19.2 3.38 19.2 4.38 V15.9 H17.4 V7.4 L10.8 8.83 V17.6 Z" />
        <ellipse
          cx="7.9"
          cy="18.0"
          rx="3.0"
          ry="2.25"
          transform="rotate(-14 7.9 18.0)"
        />
        <ellipse
          cx="16.3"
          cy="16.2"
          rx="3.0"
          ry="2.25"
          transform="rotate(-14 16.3 16.2)"
        />
      </svg>
    );
  }

  if (service === "spotify") {
    return (
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        className={className}
      >
        <defs>
          <mask id={spotifyMaskId}>
            <rect width="24" height="24" fill="white" />
            <path
              d="M6.6 9.3 C10.3 8.2 14.9 8.5 17.9 10.3"
              fill="none"
              stroke="black"
              strokeWidth="1.9"
              strokeLinecap="round"
            />
            <path
              d="M7.4 12.6 C10.6 11.7 14.3 12.0 16.8 13.5"
              fill="none"
              stroke="black"
              strokeWidth="1.65"
              strokeLinecap="round"
            />
            <path
              d="M8.2 15.7 C10.8 15.0 13.8 15.2 15.8 16.4"
              fill="none"
              stroke="black"
              strokeWidth="1.4"
              strokeLinecap="round"
            />
          </mask>
        </defs>
        <circle
          cx="12"
          cy="12"
          r="10"
          fill="currentColor"
          mask={`url(#${spotifyMaskId})`}
        />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M21.6 7.2a2.5 2.5 0 0 0-1.76-1.77C18.28 5 12 5 12 5s-6.28 0-7.84.43A2.5 2.5 0 0 0 2.4 7.2C2 8.77 2 12 2 12s0 3.23.4 4.8a2.5 2.5 0 0 0 1.76 1.77C5.72 19 12 19 12 19s6.28 0 7.84-.43a2.5 2.5 0 0 0 1.76-1.77C22 15.23 22 12 22 12s0-3.23-.4-4.8ZM10 15.1V8.9L15.4 12 10 15.1Z"
      />
    </svg>
  );
}

/**
 * Always-live fixed-sheet letter NOTE editor keyed by `node.id`.
 * Pre-allocates 7 ruled lines (224px) across the sidebar width and prevents
 * input from overflowing beyond the sheet (while keeping IME composition smooth).
 */
function InlineNoteField({ node }: { node: TrackNode }) {
  const updateNodeMeta = useDiscStore((s) => s.updateNodeMeta);
  const [noteDraft, setNoteDraft] = useState(node.note);
  const measureRef = useRef<HTMLDivElement | null>(null);
  const isComposingRef = useRef(false);
  const noteInputId = useId();

  const fitsOnSheet = (text: string): boolean => {
    const mirror = measureRef.current;
    if (!mirror) return true;
    mirror.textContent = text.endsWith("\n") ? `${text} ` : text || " ";
    return mirror.scrollHeight <= LETTER_MAX_HEIGHT_PX + 2;
  };

  const clampToSheet = (rawText: string, previousText: string): string => {
    const maxClamped = rawText.slice(0, MAX_NOTE_LENGTH);
    if (fitsOnSheet(maxClamped)) {
      return maxClamped;
    }
    // Always allow deleting characters even if an older saved note exceeds the sheet
    if (maxClamped.length < previousText.length) {
      return maxClamped;
    }
    // Single-character or newline overflow: stop cleanly at the previous state
    if (maxClamped.length <= previousText.length + 1 && fitsOnSheet(previousText)) {
      return previousText;
    }
    // Paste or IME commit: binary-search the longest prefix that fits on the 7 lines
    const chars = Array.from(maxClamped);
    let lo = 0;
    let hi = chars.length;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (fitsOnSheet(chars.slice(0, mid).join(""))) {
        lo = mid;
      } else {
        hi = mid - 1;
      }
    }
    return chars.slice(0, lo).join("");
  };

  const commitNote = (nextValue: string) => {
    setNoteDraft(nextValue);
    updateNodeMeta(node.id, {
      title: node.title,
      artist: node.artist,
      year: node.year,
      note: nextValue,
    });
  };

  const handleNoteChange = (nextValue: string) => {
    if (isComposingRef.current) {
      setNoteDraft(nextValue.slice(0, MAX_NOTE_LENGTH));
      return;
    }
    const fitted = clampToSheet(nextValue, noteDraft);
    commitNote(fitted);
  };

  const handleCompositionEnd = (
    e: React.CompositionEvent<HTMLTextAreaElement>
  ) => {
    isComposingRef.current = false;
    const fitted = clampToSheet(e.currentTarget.value, node.note);
    commitNote(fitted);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== "Enter" || isComposingRef.current || e.nativeEvent.isComposing) {
      return;
    }
    const el = e.currentTarget;
    const start = el.selectionStart ?? noteDraft.length;
    const end = el.selectionEnd ?? noteDraft.length;
    const nextText = `${noteDraft.slice(0, start)}\n${noteDraft.slice(end)}`;
    if (!fitsOnSheet(nextText)) {
      e.preventDefault();
    }
  };

  return (
    <div className="w-full bg-[#FAF8F3] border border-[#181818]/35 focus-within:border-[#111111] shadow-[3px_3px_0px_rgba(24,24,24,0.1)] px-3.5 pt-3.5 pb-4 sm:px-4 sm:pt-3.5 sm:pb-4 flex flex-col transition-colors">
      <div className="pb-2 mb-1 border-b border-[#181818]/20 flex items-center justify-between gap-2">
        <label
          htmlFor={noteInputId}
          className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-[#57534E]"
        >
          NOTE
        </label>
      </div>

      <div className="relative">
        <div
          ref={measureRef}
          aria-hidden="true"
          className={`invisible pointer-events-none absolute inset-x-0 top-0 whitespace-pre-wrap break-words ${NOTE_TEXT_TYPOGRAPHY_CLASS}`}
        />
        <textarea
          id={noteInputId}
          rows={LETTER_MAX_LINES}
          maxLength={MAX_NOTE_LENGTH}
          value={noteDraft}
          onKeyDown={handleKeyDown}
          onCompositionStart={() => {
            isComposingRef.current = true;
          }}
          onCompositionEnd={handleCompositionEnd}
          onChange={(e) => handleNoteChange(e.target.value)}
          placeholder="この曲の聴きどころや思い出を記す"
          style={{ height: `${LETTER_MAX_HEIGHT_PX}px` }}
          className={`lacquer-letter-ruled block w-full resize-none overflow-hidden break-words bg-transparent border-0 p-0 ${NOTE_TEXT_TYPOGRAPHY_CLASS} text-[#1C1917] placeholder:text-[#A8A29E] !outline-none`}
        />
      </div>
    </div>
  );
}

/**
 * Auto-growing wrapped textarea for single-line metadata fields (track title
 * and artist) so long titles remain fully visible while editing in place.
 */
function AutoResizeLineTextarea({
  id,
  value,
  maxLength,
  placeholder,
  onChange,
  onBlur,
  onKeyDown,
  className,
}: {
  id: string;
  value: string;
  maxLength: number;
  placeholder: string;
  onChange: (value: string) => void;
  onBlur: () => void;
  onKeyDown: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void;
  className: string;
}) {
  const ref = useRef<HTMLTextAreaElement | null>(null);

  const syncHeight = () => {
    const el = ref.current;
    if (!el) return;
    const computed = window.getComputedStyle(el);
    const borderY =
      (parseFloat(computed.borderTopWidth) || 0) +
      (parseFloat(computed.borderBottomWidth) || 0);
    el.style.height = "0px";
    el.style.height = `${el.scrollHeight + borderY}px`;
  };

  useLayoutEffect(() => {
    syncHeight();
  }, [value]);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      syncHeight();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <textarea
      ref={ref}
      id={id}
      rows={1}
      maxLength={maxLength}
      value={value}
      enterKeyHint="done"
      onChange={(e) => onChange(e.target.value.replace(/[\r\n]+/g, " "))}
      onBlur={onBlur}
      onKeyDown={onKeyDown}
      placeholder={placeholder}
      className={`resize-none overflow-hidden break-words ${className}`}
    />
  );
}

/**
 * Track media (YouTube embed or square artwork) paired with in-place credit
 * viewing/editing. Keeping the media element in a stable position across view
 * and edit modes ensures YouTube playback continues uninterrupted while
 * editing.
 */
function TrackHeaderBlock({
  node,
  readOnly,
  atTrackLimit,
  renderDesktopYouTube,
  onAddNextFromNode,
}: {
  node: TrackNode;
  readOnly: boolean;
  atTrackLimit: boolean;
  renderDesktopYouTube: boolean;
  onAddNextFromNode: (parentNodeId: string) => void;
}) {
  const updateNodeMeta = useDiscStore((s) => s.updateNodeMeta);

  const [isEditing, setIsEditing] = useState(false);
  const [titleDraft, setTitleDraft] = useState(node.title);
  const [artistDraft, setArtistDraft] = useState(node.artist);
  const [yearDraft, setYearDraft] = useState(() => formatDisplayYear(node.year));

  const titleInputId = useId();
  const artistInputId = useId();
  const yearInputId = useId();

  const editingActive = !readOnly && isEditing;
  const displayYear = formatDisplayYear(node.year);

  const startEditing = () => {
    setTitleDraft(node.title);
    setArtistDraft(node.artist);
    setYearDraft(formatDisplayYear(node.year));
    setIsEditing(true);
  };

  const syncCredits = (next: {
    title?: string;
    artist?: string;
    year?: string;
  }) => {
    const rawTitle = next.title ?? titleDraft;
    const rawArtist = next.artist ?? artistDraft;
    const rawYear = next.year ?? yearDraft;

    const resolvedTitle = rawTitle.trim() || node.title;
    const resolvedArtist = rawArtist.trim() || node.artist;
    const resolvedYear = rawYear.trim() || PLACEHOLDER_YEAR;

    updateNodeMeta(node.id, {
      title: resolvedTitle,
      artist: resolvedArtist,
      year: resolvedYear,
      note: node.note,
    });
  };

  const handleTitleChange = (value: string) => {
    setTitleDraft(value);
    if (value.trim()) {
      syncCredits({ title: value });
    }
  };

  const handleArtistChange = (value: string) => {
    setArtistDraft(value);
    if (value.trim()) {
      syncCredits({ artist: value });
    }
  };

  const handleYearChange = (value: string) => {
    const digitsOnly = value.replace(/[^0-9]/g, "").slice(0, 4);
    setYearDraft(digitsOnly);
    syncCredits({ year: digitsOnly });
  };

  const restoreEmptyDrafts = () => {
    if (!titleDraft.trim()) setTitleDraft(node.title);
    if (!artistDraft.trim()) setArtistDraft(node.artist);
  };

  const finishEditing = () => {
    syncCredits({});
    setIsEditing(false);
  };

  const handleCreditsKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => {
    if (e.key === "Escape") {
      e.preventDefault();
      finishEditing();
      return;
    }
    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
      e.preventDefault();
      finishEditing();
    }
  };

  const actionButtons = !readOnly ? (
    <div className="flex items-center gap-1 shrink-0">
      {!atTrackLimit ? (
        <button
          type="button"
          onClick={() => onAddNextFromNode(node.id)}
          aria-label={`${node.title} から次の曲を繋げる`}
          title="次の曲を繋げる"
          className="w-6 h-6 border border-[#111111] bg-[#111111] text-white hover:bg-[#333333] inline-flex items-center justify-center transition-colors cursor-pointer"
        >
          <Plus className="w-3 h-3" />
        </button>
      ) : null}
      <button
        type="button"
        onClick={startEditing}
        aria-label={`${node.title} を編集`}
        title="編集"
        className="w-6 h-6 border border-[#111111] bg-white text-[#111111] hover:bg-[#111111] hover:text-white inline-flex items-center justify-center transition-colors cursor-pointer"
      >
        <Pencil className="w-3 h-3" />
      </button>
    </div>
  ) : null;

  const creditsContent = editingActive ? (
    <form onSubmit={(e) => e.preventDefault()} className="min-w-0 flex-1">
      <div className="h-6 flex items-center justify-between gap-2">
        <label htmlFor={yearInputId} className="sr-only">
          リリース年
        </label>
        <input
          id={yearInputId}
          type="text"
          inputMode="numeric"
          autoCorrect="off"
          spellCheck={false}
          maxLength={4}
          value={yearDraft}
          onChange={(e) => handleYearChange(e.target.value)}
          onKeyDown={handleCreditsKeyDown}
          placeholder="年"
          className="w-16 h-5 bg-transparent border-0 border-b border-[#111111]/35 focus:border-[#111111] px-0 font-mono text-[10.5px] leading-none text-[#111111] tracking-wider placeholder:text-[#A3A3A3] transition-colors !outline-none"
        />
        <button
          type="button"
          onClick={finishEditing}
          aria-label="編集を完了"
          title="編集を完了"
          className="w-6 h-6 shrink-0 border border-[#111111] bg-[#111111] text-white hover:bg-[#333333] inline-flex items-center justify-center transition-colors cursor-pointer"
        >
          <Check className="w-3.5 h-3.5" />
        </button>
      </div>

      <label htmlFor={titleInputId} className="sr-only">
        曲名
      </label>
      <AutoResizeLineTextarea
        id={titleInputId}
        maxLength={200}
        value={titleDraft}
        onChange={handleTitleChange}
        onBlur={restoreEmptyDrafts}
        onKeyDown={handleCreditsKeyDown}
        placeholder="曲名"
        className="mt-0.5 block w-full bg-transparent border-0 border-b border-[#111111]/35 focus:border-[#111111] px-0 py-0.5 text-[14px] sm:text-[15px] font-bold text-[#111111] leading-snug placeholder:text-[#A3A3A3] placeholder:font-normal transition-colors !outline-none"
      />

      <label htmlFor={artistInputId} className="sr-only">
        アーティスト
      </label>
      <AutoResizeLineTextarea
        id={artistInputId}
        maxLength={200}
        value={artistDraft}
        onChange={handleArtistChange}
        onBlur={restoreEmptyDrafts}
        onKeyDown={handleCreditsKeyDown}
        placeholder="アーティスト"
        className="mt-0.5 block w-full bg-transparent border-0 border-b border-[#111111]/35 focus:border-[#111111] px-0 py-0.5 text-[12px] text-[#555555] focus:text-[#111111] leading-snug placeholder:text-[#A3A3A3] transition-colors !outline-none"
      />
    </form>
  ) : displayYear ? (
    <div className="min-w-0 flex-1">
      <div className="h-6 flex items-center justify-between gap-1.5">
        <p className="font-mono text-[10px] leading-none text-[#666666] tracking-wider truncate">
          {displayYear}
        </p>
        {actionButtons}
      </div>
      <h2 className="text-[14px] sm:text-[15px] font-bold text-[#111111] leading-snug mt-0.5 break-words">
        {node.title}
      </h2>
      <p className="text-[12px] text-[#666666] leading-snug mt-0.5 break-words">
        {node.artist}
      </p>
    </div>
  ) : (
    <div className="min-w-0 flex-1">
      <div className="flex items-start justify-between gap-2">
        <h2 className="min-w-0 flex-1 text-[14px] sm:text-[15px] font-bold text-[#111111] leading-snug break-words">
          {node.title}
        </h2>
        {actionButtons}
      </div>
      <p className="text-[12px] text-[#666666] leading-snug mt-0.5 break-words">
        {node.artist}
      </p>
    </div>
  );

  if (renderDesktopYouTube && node.sourceType === "youtube") {
    return (
      <div>
        <div className="relative w-full aspect-video border border-[#111111] bg-[#111111] overflow-hidden mb-2.5">
          <YouTubePlayerBox nodeId={node.id} videoId={node.sourceId} />
        </div>
        {creditsContent}
      </div>
    );
  }

  return (
    <div className="flex gap-3 sm:gap-3.5 items-start">
      <TrackArtwork
        src={node.artworkUrl}
        alt={`${node.title} — ${node.artist}`}
        sizeClass="w-20 h-20 sm:w-24 sm:h-24"
        iconClass="w-8 h-8"
      />
      {creditsContent}
    </div>
  );
}

export function ContextPlayerPane({
  readOnly = false,
  onAddNextFromNode,
  renderDesktopYouTube = true,
}: ContextPlayerPaneProps) {
  const disc = useDiscStore((s) => s.disc);
  const activePlateIndex = useDiscStore((s) => s.activePlateIndex);
  const selectedNodeId = useDiscStore((s) => s.selectedNodeId);

  const playingNodeId = usePlayerStore((s) => s.playingNodeId);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const currentTime = usePlayerStore((s) => s.currentTime);
  const duration = usePlayerStore((s) => s.duration);
  const mediaError = usePlayerStore((s) => s.mediaError);
  const togglePlay = usePlayerStore((s) => s.togglePlay);
  const requestSeek = usePlayerStore((s) => s.requestSeek);

  const plateNodes = getNodesForPlate(disc.nodes, activePlateIndex);
  const selectedIndex = plateNodes.findIndex((n) => n.id === selectedNodeId);
  const resolvedIndex = selectedIndex >= 0 ? selectedIndex : 0;
  const selectedNode = plateNodes[resolvedIndex] ?? null;
  const atTrackLimit = plateNodes.length >= MAX_DISC_GROOVES;

  if (!selectedNode) {
    return (
      <aside className="h-full bg-white flex flex-col">
        <div
          key={`empty-plate-${activePlateIndex}`}
          className="lacquer-fade-enter flex-1 flex flex-col justify-center p-6"
        >
          <div className="border border-[#111111] p-5 bg-[#FAFAFA] text-center">
            <p className="text-xs font-bold text-[#666666]">
              {activePlateIndex > 0
                ? `DISC ${activePlateIndex + 1} にはまだ曲がありません`
                : "まだ曲がありません"}
            </p>
            <p className="mt-1.5 text-[11px] text-[#888888] leading-relaxed">
              曲を選ぶと再生やメモの編集ができます
            </p>
          </div>
        </div>
      </aside>
    );
  }

  const isSelectedPlaying = isPlaying && playingNodeId === selectedNode.id;
  const isSelectedActiveDeck = playingNodeId === selectedNode.id;
  const displayDuration = isSelectedActiveDeck
    ? duration || (selectedNode.sourceType === "itunes" ? 30 : 0)
    : selectedNode.sourceType === "itunes"
      ? 30
      : 0;
  const displayCurrent = isSelectedActiveDeck ? currentTime : 0;

  const safeExternalUrl = sanitizeHttpsUrl(selectedNode.externalUrl);
  const spotifySearchUrl = `https://open.spotify.com/search/${encodeURIComponent(
    `${selectedNode.artist} ${selectedNode.title}`
  )}`;
  const youtubeHref =
    sanitizeHttpsUrl(selectedNode.youtubeUrl) ??
    `https://www.youtube.com/results?search_query=${encodeURIComponent(
      `${selectedNode.artist} ${selectedNode.title}`
    )}`;

  const streamingLinks: Array<{
    id: StreamingServiceId;
    label: string;
    href: string;
  }> = [
    ...(selectedNode.sourceType === "itunes" && safeExternalUrl
      ? [{ id: "apple-music" as const, label: "Apple Music", href: safeExternalUrl }]
      : []),
    { id: "spotify", label: "Spotify", href: spotifySearchUrl },
    { id: "youtube", label: "YouTube", href: youtubeHref },
  ];

  const showReadOnlyNote = readOnly && Boolean(selectedNode.note.trim());

  return (
    <aside className="h-full bg-white flex flex-col overflow-y-auto lacquer-thin-scroll">
      <div
        key={selectedNode.id}
        className="lacquer-fade-enter flex-1 flex flex-col min-h-0"
      >
        {/* Section 1: Artwork / YouTube Embed, Credits (or In-Place Editor) & Transport */}
        <div className="p-3.5 sm:p-4 border-b border-[#E5E5E5]">
        <TrackHeaderBlock
          key={selectedNode.id}
          node={selectedNode}
          readOnly={readOnly}
          atTrackLimit={atTrackLimit}
          renderDesktopYouTube={renderDesktopYouTube}
          onAddNextFromNode={onAddNextFromNode}
        />

        {/* Unboxed Transport Row (iTunes 30s preview only; YouTube uses embedded controls) */}
        {selectedNode.sourceType === "itunes" ? (
          <>
            <div className="mt-3 flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => togglePlay(selectedNode.id)}
                aria-label={isSelectedPlaying ? "一時停止" : "再生"}
                className="w-8 h-8 shrink-0 bg-[#111111] text-white flex items-center justify-center hover:bg-[#333333] transition-colors cursor-pointer"
              >
                {isSelectedPlaying ? (
                  <Pause className="w-3.5 h-3.5" />
                ) : (
                  <Play className="w-3.5 h-3.5 ml-0.5" />
                )}
              </button>

              <input
                type="range"
                aria-label="再生位置シークバー"
                min={0}
                max={displayDuration || 30}
                step={0.1}
                value={Math.min(displayCurrent, displayDuration || 30)}
                disabled={!isSelectedActiveDeck || displayDuration <= 0}
                onChange={(e) => requestSeek(Number(e.target.value))}
                className="lacquer-scrubber flex-1 disabled:opacity-40"
              />

              <span className="font-mono text-[10px] text-[#666666] shrink-0 tabular-nums">
                {formatTimecode(displayCurrent)} /{" "}
                {displayDuration > 0 ? formatTimecode(displayDuration) : "--:--"}
              </span>
            </div>

            <p className="mt-1.5 font-mono text-[9px] text-[#888888] tracking-wide">
              Preview provided courtesy of iTunes.
            </p>
          </>
        ) : null}

        {mediaError && isSelectedActiveDeck ? (
          <p className="mt-2 px-2.5 py-1.5 border border-[#111111] bg-[#FAFAFA] text-[11px] text-[#111111] leading-snug">
            {mediaError}
          </p>
        ) : null}
      </div>

      {/* Section 2: Ruled Letter Sheet NOTE & Matching Streaming Links Card */}
      <div className="flex-1 p-2.5 sm:p-3 bg-[#FAFAFA] flex flex-col gap-2.5 sm:gap-3">
        {!readOnly ? (
          <InlineNoteField key={selectedNode.id} node={selectedNode} />
        ) : showReadOnlyNote ? (
          <article className="w-full bg-[#FAF8F3] border border-[#181818]/35 shadow-[3px_3px_0px_rgba(24,24,24,0.1)] px-3.5 pt-3.5 pb-4 sm:px-4 sm:pt-3.5 sm:pb-4 flex flex-col">
            <div className="pb-2 mb-1 border-b border-[#181818]/20 flex items-center justify-between gap-2">
              <h3 className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-[#57534E]">
                NOTE
              </h3>
            </div>
            <p
              style={{ minHeight: `${LETTER_MAX_HEIGHT_PX}px` }}
              className={`lacquer-letter-ruled ${NOTE_TEXT_TYPOGRAPHY_CLASS} text-[#1C1917] whitespace-pre-wrap break-words`}
            >
              {selectedNode.note}
            </p>
          </article>
        ) : null}

        <section
          aria-label="外部配信サービスで聴く"
          className="w-full bg-[#FAF8F3] border border-[#181818]/35 shadow-[3px_3px_0px_rgba(24,24,24,0.1)] px-3.5 pt-3.5 pb-4 sm:px-4 sm:pt-3.5 sm:pb-4 flex flex-col"
        >
          <div className="pb-2 border-b border-[#181818]/20 flex items-center justify-between gap-2">
            <h3 className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-[#57534E]">
              LISTEN
            </h3>
          </div>
          <div className="flex flex-col">
            {streamingLinks.map((link) => (
              <a
                key={link.id}
                href={link.href}
                target="_blank"
                rel="noopener noreferrer"
                className="group h-9 px-0.5 border-b border-[#181818]/15 flex items-center justify-between gap-2 text-[#1C1917] hover:bg-[#181818]/[0.04] transition-colors"
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <StreamingServiceIcon
                    service={link.id}
                    className="w-4 h-4 text-[#57534E] group-hover:text-[#1C1917] transition-colors shrink-0"
                  />
                  <span className="font-mono text-[12px] tracking-[0.04em] truncate">
                    {link.label}
                  </span>
                </span>
                <ArrowUpRight
                  aria-hidden="true"
                  className="w-3.5 h-3.5 text-[#78716C] group-hover:text-[#1C1917] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all shrink-0"
                />
              </a>
            ))}
          </div>
        </section>
      </div>
      </div>
    </aside>
  );
}
