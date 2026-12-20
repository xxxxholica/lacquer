"use client";

import { useId, useRef, useState } from "react";
import {
  ArrowUpRight,
  Image as ImageIcon,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { MAX_DISC_GROOVES, MAX_NOTE_LENGTH } from "@/constants/presets";
import { searchItunesTracks } from "@/lib/catalogClient";
import { getNodesForPlate } from "@/lib/discPlates";
import { formatTimecode } from "@/lib/playbackActions";
import { sanitizeHttpsUrl } from "@/lib/urlSafety";
import { TrackArtwork } from "@/components/ui/TrackArtwork";
import { YouTubePlayerBox } from "@/components/player/YouTubePlayerBox";
import { useDiscStore } from "@/store/useDiscStore";
import { usePlayerStore } from "@/store/usePlayerStore";
import type { CatalogCandidate, TrackNode } from "@/types/lacquer";

interface ContextPlayerPaneProps {
  readOnly?: boolean;
  onAddNextFromNode: (parentNodeId: string) => void;
  renderDesktopYouTube?: boolean;
}

const LETTER_LINE_HEIGHT_PX = 32;
const LETTER_MAX_LINES = 7;
const LETTER_MAX_HEIGHT_PX = LETTER_LINE_HEIGHT_PX * LETTER_MAX_LINES;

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
          className="invisible pointer-events-none absolute inset-x-0 top-0 whitespace-pre-wrap break-words font-serif text-[13.5px] sm:text-[14px] leading-[32px] tracking-[0.02em]"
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
          className="lacquer-letter-ruled block w-full resize-none overflow-hidden break-words bg-transparent border-0 p-0 font-serif text-[13.5px] sm:text-[14px] leading-[32px] tracking-[0.02em] text-[#1C1917] placeholder:text-[#A8A29E] !outline-none"
        />
      </div>
    </div>
  );
}

/**
 * Inline expandable editor for track credits, YouTube official square artwork
 * override, and 2-step deletion — runs right inside the player pane while
 * audio or YouTube playback continues uninterrupted.
 */
function InlineTrackEditor({
  node,
  onClose,
}: {
  node: TrackNode;
  onClose: () => void;
}) {
  const updateNodeMeta = useDiscStore((s) => s.updateNodeMeta);
  const deleteNode = useDiscStore((s) => s.deleteNode);
  const playingNodeId = usePlayerStore((s) => s.playingNodeId);
  const stopPlayback = usePlayerStore((s) => s.stopPlayback);

  const [titleEdit, setTitleEdit] = useState(node.title);
  const [artistEdit, setArtistEdit] = useState(node.artist);
  const [yearEdit, setYearEdit] = useState(node.year);

  const [showArtworkPicker, setShowArtworkPicker] = useState(false);
  const [artworkQuery, setArtworkQuery] = useState(node.title);
  const [artworkLoading, setArtworkLoading] = useState(false);
  const [artworkError, setArtworkError] = useState<string | null>(null);
  const [artworkCandidates, setArtworkCandidates] = useState<
    CatalogCandidate[]
  >([]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const titleInputId = useId();
  const artistInputId = useId();
  const yearInputId = useId();
  const artworkSearchInputId = useId();

  const commitCredits = (overrides?: {
    title?: string;
    artist?: string;
    year?: string;
    artworkUrl?: string;
    artworkSourceId?: string | null;
  }) => {
    const nextTitle = (overrides?.title ?? titleEdit).trim() || node.title;
    const nextArtist = (overrides?.artist ?? artistEdit).trim() || node.artist;
    const nextYear = (overrides?.year ?? yearEdit).trim() || node.year;
    setTitleEdit(nextTitle);
    setArtistEdit(nextArtist);
    setYearEdit(nextYear);
    updateNodeMeta(node.id, {
      title: nextTitle,
      artist: nextArtist,
      year: nextYear,
      note: node.note,
      ...(overrides?.artworkSourceId !== undefined
        ? {
            artworkUrl: overrides.artworkUrl,
            artworkSourceId: overrides.artworkSourceId,
          }
        : {}),
    });
  };

  const handleCreditsSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    commitCredits();
  };

  const handleArtworkSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const term = artworkQuery.trim();
    if (!term) return;
    setArtworkLoading(true);
    setArtworkError(null);
    try {
      const results = await searchItunesTracks(term);
      setArtworkCandidates(results);
      if (results.length === 0) {
        setArtworkError("該当するジャケットが見つかりませんでした。");
      }
    } catch (err) {
      setArtworkError(
        err instanceof Error ? err.message : "検索に失敗しました。"
      );
      setArtworkCandidates([]);
    } finally {
      setArtworkLoading(false);
    }
  };

  const handleApplyItunesArtwork = (cand: CatalogCandidate) => {
    const nextYear =
      (!yearEdit.trim() || yearEdit.trim() === "----") &&
      cand.year &&
      cand.year !== "----"
        ? cand.year
        : yearEdit;
    commitCredits({
      year: nextYear,
      artworkUrl: cand.artworkUrl,
      artworkSourceId: cand.sourceId,
    });
    setShowArtworkPicker(false);
    setArtworkError(null);
  };

  const handleResetYoutubeArtwork = () => {
    commitCredits({
      artworkUrl: `https://i.ytimg.com/vi/${node.sourceId}/hqdefault.jpg`,
      artworkSourceId: null,
    });
    setShowArtworkPicker(false);
    setArtworkError(null);
  };

  const handleDeleteClick = () => {
    setDeleteError(null);
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    const wasPlaying = playingNodeId === node.id;
    const res = deleteNode(node.id);
    if (!res.ok) {
      setDeleteError(res.error ?? "削除できませんでした。");
      setConfirmDelete(false);
      return;
    }
    if (wasPlaying) {
      stopPlayback();
    }
    onClose();
  };

  return (
    <div className="mt-3 pt-3 border-t border-[#111111] flex flex-col gap-2.5 bg-[#FAFAFA] p-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#111111]">
          TRACK EDIT
        </span>
        <button
          type="button"
          onClick={() => {
            commitCredits();
            onClose();
          }}
          aria-label="編集を閉じる"
          className="px-1.5 py-0.5 border border-[#111111] bg-white hover:bg-[#111111] hover:text-white text-[10px] font-bold inline-flex items-center gap-0.5 cursor-pointer transition-colors"
        >
          <X className="w-3 h-3" />
          <span>閉じる</span>
        </button>
      </div>

      {/* Inline Credits Form */}
      <form
        onSubmit={handleCreditsSubmit}
        className="grid grid-cols-[minmax(0,1fr)_4.75rem] gap-2"
      >
        <div className="col-span-2">
          <label
            htmlFor={titleInputId}
            className="block text-[10.5px] text-[#666666] mb-0.5"
          >
            曲名
          </label>
          <input
            id={titleInputId}
            type="text"
            value={titleEdit}
            onChange={(e) => setTitleEdit(e.target.value)}
            onBlur={() => commitCredits()}
            className="w-full px-2 py-1.5 border border-[#111111] bg-white text-xs font-bold"
          />
        </div>
        <div className="min-w-0">
          <label
            htmlFor={artistInputId}
            className="block text-[10.5px] text-[#666666] mb-0.5"
          >
            アーティスト
          </label>
          <input
            id={artistInputId}
            type="text"
            value={artistEdit}
            onChange={(e) => setArtistEdit(e.target.value)}
            onBlur={() => commitCredits()}
            className="w-full px-2 py-1.5 border border-[#111111] bg-white text-xs"
          />
        </div>
        <div>
          <label
            htmlFor={yearInputId}
            className="block text-[10.5px] text-[#666666] mb-0.5"
          >
            年
          </label>
          <input
            id={yearInputId}
            type="text"
            inputMode="numeric"
            autoCorrect="off"
            spellCheck={false}
            maxLength={10}
            value={yearEdit}
            onChange={(e) => setYearEdit(e.target.value)}
            onBlur={() => commitCredits()}
            className="w-full px-2 py-1.5 border border-[#111111] bg-white text-xs font-mono"
          />
        </div>
        <button type="submit" className="sr-only">
          適用
        </button>
      </form>

      {/* YouTube Official iTunes Square Artwork Picker */}
      {node.sourceType === "youtube" ? (
        <div className="pt-2 border-t border-[#E5E5E5]">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span className="text-[10.5px] font-bold text-[#555555] inline-flex items-center gap-1">
              <ImageIcon className="w-3 h-3 text-[#111111] shrink-0" />
              <span>ジャケット</span>
            </span>
            <div className="flex items-center gap-1 shrink-0">
              {node.artworkSourceId ? (
                <button
                  type="button"
                  onClick={handleResetYoutubeArtwork}
                  className="px-1.5 py-1 border border-[#CCCCCC] hover:border-[#111111] bg-white text-[#111111] text-[10px] inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-2.5 h-2.5" />
                  <span>元に戻す</span>
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => {
                  setShowArtworkPicker((v) => !v);
                  setArtworkError(null);
                }}
                className={`px-2 py-1 border text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                  showArtworkPicker
                    ? "border-[#111111] bg-[#111111] text-white"
                    : "border-[#111111] bg-white text-[#111111] hover:bg-[#111111] hover:text-white"
                }`}
              >
                <Search className="w-2.5 h-2.5" />
                <span>{showArtworkPicker ? "閉じる" : "変更"}</span>
              </button>
            </div>
          </div>

          {showArtworkPicker ? (
            <div className="mt-2 flex flex-col gap-1.5">
              <p className="text-[10.5px] text-[#666666]">
                公式ジャケットを検索して差し替えられます
              </p>
              <form onSubmit={handleArtworkSearch} className="flex gap-1 min-w-0">
                <label htmlFor={artworkSearchInputId} className="sr-only">
                  正規ジャケットをiTunesから検索
                </label>
                <input
                  id={artworkSearchInputId}
                  type="text"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  enterKeyHint="search"
                  value={artworkQuery}
                  onChange={(e) => setArtworkQuery(e.target.value)}
                  placeholder="曲名・アーティスト名で検索"
                  className="min-w-0 flex-1 px-2 py-1 border border-[#111111] bg-white text-[11px]"
                />
                <button
                  type="submit"
                  disabled={artworkLoading}
                  className="px-2 py-1 bg-[#111111] text-white text-[10px] font-bold whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
                >
                  {artworkLoading ? "..." : "検索"}
                </button>
              </form>

              {artworkError ? (
                <p className="text-[10.5px] text-[#111111] border border-[#111111] bg-white px-2 py-1">
                  {artworkError}
                </p>
              ) : null}

              {artworkCandidates.length > 0 ? (
                <ul className="max-h-36 overflow-y-auto border border-[#111111] bg-white divide-y divide-[#E5E5E5] lacquer-thin-scroll">
                  {artworkCandidates.map((cand) => (
                    <li
                      key={cand.sourceId}
                      className="p-1.5 flex items-center gap-2 hover:bg-[#FAFAFA]"
                    >
                      <TrackArtwork src={cand.artworkUrl} sizeClass="w-8 h-8" />
                      <div className="flex-1 min-w-0">
                        <p className="text-[11px] font-bold text-[#111111] truncate">
                          {cand.title}
                        </p>
                        <p className="text-[10px] text-[#666666] truncate">
                          {cand.artist} · {cand.year}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleApplyItunesArtwork(cand)}
                        className="px-2 py-0.5 border border-[#111111] bg-white text-[#111111] hover:bg-[#111111] hover:text-white text-[10px] font-bold whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        適用
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* 2-Step Track Delete */}
      <div className="pt-2 border-t border-[#E5E5E5] flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleDeleteClick}
            className={`px-2 py-1 border text-[11px] inline-flex items-center gap-1 cursor-pointer transition-colors ${
              confirmDelete
                ? "border-[#DC2626] bg-[#DC2626] text-white font-bold"
                : "border-[#CCCCCC] hover:border-[#DC2626] bg-white text-[#666666] hover:text-[#DC2626]"
            }`}
          >
            <Trash2 className="w-3 h-3 shrink-0" />
            <span>{confirmDelete ? "本当に削除" : "この曲を削除"}</span>
          </button>
          {confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              className="text-[10.5px] text-[#666666] hover:text-[#111111] underline cursor-pointer"
            >
              キャンセル
            </button>
          ) : null}
        </div>
        {confirmDelete ? (
          <p className="text-[10.5px] text-[#666666] leading-snug">
            前後の繋がりは自動で繋ぎ直されます
          </p>
        ) : null}
        {deleteError ? (
          <p className="text-[10.5px] text-[#DC2626] leading-snug">
            {deleteError}
          </p>
        ) : null}
      </div>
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

  const [editingNodeId, setEditingNodeId] = useState<string | null>(null);

  const plateNodes = getNodesForPlate(disc.nodes, activePlateIndex);
  const selectedIndex = plateNodes.findIndex((n) => n.id === selectedNodeId);
  const resolvedIndex = selectedIndex >= 0 ? selectedIndex : 0;
  const selectedNode = plateNodes[resolvedIndex] ?? null;
  const atTrackLimit = plateNodes.length >= MAX_DISC_GROOVES;

  if (!selectedNode) {
    return (
      <aside className="h-full bg-white flex flex-col">
        <div className="flex-1 flex flex-col justify-center p-6">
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

  const isEditing = !readOnly && editingNodeId === selectedNode.id;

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

  const renderCredits = () => (
    <div className="min-w-0 flex-1">
      <div className="h-6 flex items-center justify-between gap-1.5">
        <p className="font-mono text-[10px] leading-none text-[#666666] tracking-wider truncate">
          {selectedNode.year}
        </p>
        {!readOnly ? (
          <div className="flex items-center gap-1 shrink-0">
            {!atTrackLimit ? (
              <button
                type="button"
                onClick={() => onAddNextFromNode(selectedNode.id)}
                aria-label={`${selectedNode.title} から次の曲を繋げる`}
                title="次の曲を繋げる"
                className="w-6 h-6 border border-[#111111] bg-[#111111] text-white hover:bg-[#333333] inline-flex items-center justify-center transition-colors cursor-pointer"
              >
                <Plus className="w-3 h-3" />
              </button>
            ) : null}
            <button
              type="button"
              onClick={() =>
                setEditingNodeId((curr) =>
                  curr === selectedNode.id ? null : selectedNode.id
                )
              }
              aria-label={isEditing ? "編集を閉じる" : `${selectedNode.title} を編集`}
              aria-expanded={isEditing}
              title={isEditing ? "編集を閉じる" : "編集"}
              className={`w-6 h-6 border border-[#111111] inline-flex items-center justify-center transition-colors cursor-pointer ${
                isEditing
                  ? "bg-[#111111] text-white"
                  : "bg-white text-[#111111] hover:bg-[#111111] hover:text-white"
              }`}
            >
              <Pencil className="w-3 h-3" />
            </button>
          </div>
        ) : null}
      </div>
      <h2 className="text-[14px] sm:text-[15px] font-bold text-[#111111] leading-snug mt-0.5 break-words">
        {selectedNode.title}
      </h2>
      <p className="text-[12px] text-[#666666] mt-0.5 truncate">
        {selectedNode.artist}
      </p>
    </div>
  );

  const showReadOnlyNote = readOnly && Boolean(selectedNode.note.trim());

  return (
    <aside className="h-full bg-white flex flex-col overflow-y-auto lacquer-thin-scroll">
      {/* Section 1: Artwork / YouTube Embed, Credits, Transport & Inline Editor */}
      <div className="p-3.5 sm:p-4 border-b border-[#E5E5E5]">
        {renderDesktopYouTube && selectedNode.sourceType === "youtube" ? (
          <div>
            <div className="w-full aspect-video border border-[#111111] bg-[#111111] overflow-hidden mb-2.5">
              <YouTubePlayerBox
                nodeId={selectedNode.id}
                videoId={selectedNode.sourceId}
              />
            </div>
            {renderCredits()}
          </div>
        ) : (
          <div className="flex gap-3 sm:gap-3.5 items-start">
            <TrackArtwork
              src={selectedNode.artworkUrl}
              alt={`${selectedNode.title} — ${selectedNode.artist}`}
              sizeClass="w-20 h-20 sm:w-24 sm:h-24"
              iconClass="w-8 h-8"
            />
            {renderCredits()}
          </div>
        )}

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

        {/* Inline Track Credit / Artwork / Delete Editor */}
        {isEditing ? (
          <InlineTrackEditor
            key={selectedNode.id}
            node={selectedNode}
            onClose={() => setEditingNodeId(null)}
          />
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
              className="lacquer-letter-ruled font-serif text-[13.5px] sm:text-[14px] leading-[32px] tracking-[0.02em] text-[#1C1917] whitespace-pre-wrap break-words"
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
    </aside>
  );
}
