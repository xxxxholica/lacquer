"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowLeft,
  Disc3,
  Loader2,
  Play,
  Plus,
  Search,
  Square,
  X,
} from "lucide-react";
import { TrackArtwork } from "@/components/ui/TrackArtwork";
import { MAX_DISC_GROOVES } from "@/constants/presets";
import { useAnimatedPresence } from "@/hooks/useAnimatedPresence";
import { fetchYoutubeTrack, searchItunesTracks } from "@/lib/catalogClient";
import type { StagedTrackItem } from "@/lib/stagedTracksStorage";
import { formatDisplayYear } from "@/lib/trackYear";
import { sanitizeHttpsUrl } from "@/lib/urlSafety";
import { getYoutubeSquareCropClass, isYouTubeUrlInput } from "@/lib/youtube";
import { usePlayerStore } from "@/store/usePlayerStore";
import type {
  CatalogCandidate,
  DiscPlateIndex,
  TrackNode,
} from "@/types/lacquer";

const RESULT_PLACEHOLDER_INDICES = [0, 1, 2, 3] as const;
const ITUNES_DEBOUNCE_MS = 650;
const YOUTUBE_DEBOUNCE_MS = 180;

interface FullScreenTrackSearchOverlayProps {
  open: boolean;
  plateIndex: DiscPlateIndex;
  existingSourceKeys: ReadonlySet<string>;
  stagedTracks: StagedTrackItem[];
  totalTrackCount: number;
  targetParentNode: TrackNode | null;
  onClearTargetParent: () => void;
  onAddTrack: (candidate: CatalogCandidate) => { ok: boolean; notice?: string };
  onRemoveStagedTrack: (key: string) => void;
  onClose: () => void;
}

function CommandTrackSearchBody({
  plateIndex,
  existingSourceKeys,
  stagedTracks,
  totalTrackCount,
  targetParentNode,
  onClearTargetParent,
  onAddTrack,
  onRemoveStagedTrack,
  onClose,
  isExiting,
}: Omit<FullScreenTrackSearchOverlayProps, "open"> & {
  isExiting: boolean;
}) {
  const pauseMainPlayback = usePlayerStore((s) => s.pausePlayback);

  const [searchTerm, setSearchTerm] = useState("");
  const [isComposing, setIsComposing] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchNotice, setSearchNotice] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<CatalogCandidate[]>([]);
  const [searchResultKey, setSearchResultKey] = useState(0);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const resultsScrollRef = useRef<HTMLDivElement | null>(null);
  const searchSeqRef = useRef(0);
  const searchAbortRef = useRef<AbortController | null>(null);
  const lastQueriedRef = useRef("");
  const debounceTimerRef = useRef<number | null>(null);
  const auditionAudioRef = useRef<HTMLAudioElement | null>(null);
  const [auditionId, setAuditionId] = useState<string | null>(null);

  const searchInputId = useId();
  const atTrackLimit = totalTrackCount >= MAX_DISC_GROOVES;

  const clearDebounceTimer = () => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
  };

  const abortActiveSearch = () => {
    searchAbortRef.current?.abort();
    searchAbortRef.current = null;
  };

  useEffect(() => {
    const audioEl = auditionAudioRef.current;
    return () => {
      clearDebounceTimer();
      abortActiveSearch();
      if (audioEl) {
        audioEl.pause();
        audioEl.removeAttribute("src");
      }
    };
  }, []);

  useEffect(() => {
    if (isExiting) {
      clearDebounceTimer();
      abortActiveSearch();
      auditionAudioRef.current?.pause();
    }
  }, [isExiting]);

  useEffect(() => {
    if (isExiting) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isExiting, onClose]);

  const visibleCandidates = useMemo(
    () =>
      candidates.filter(
        (cand) => !existingSourceKeys.has(`${cand.sourceType}:${cand.sourceId}`)
      ),
    [candidates, existingSourceKeys]
  );

  const handleAuditionToggle = (cand: CatalogCandidate) => {
    const audio = auditionAudioRef.current;
    const safePreviewUrl = sanitizeHttpsUrl(cand.previewUrl);
    if (!audio || !safePreviewUrl) return;

    if (auditionId === cand.sourceId) {
      audio.pause();
      setAuditionId(null);
      return;
    }

    pauseMainPlayback();
    audio.src = safePreviewUrl;
    audio.currentTime = 0;
    audio.play().catch(() => {
      setAuditionId(null);
    });
    setAuditionId(cand.sourceId);
  };

  const commitAdd = (cand: CatalogCandidate) => {
    if (atTrackLimit) return;
    const sourceKey = `${cand.sourceType}:${cand.sourceId}`;
    if (existingSourceKeys.has(sourceKey)) {
      setSearchNotice(`${cand.title} は追加済みです`);
      return;
    }

    const res = onAddTrack(cand);
    if (!res.ok) {
      setSearchNotice(res.notice ?? "追加できませんでした");
      return;
    }

    setSearchNotice(res.notice ?? null);

    // Clear the URL input after adding a single YouTube match so the next search starts clean
    if (cand.sourceType === "youtube") {
      clearDebounceTimer();
      lastQueriedRef.current = "";
      setSearchTerm("");
      setCandidates([]);
    }

    if (auditionId === cand.sourceId && auditionAudioRef.current) {
      auditionAudioRef.current.pause();
      setAuditionId(null);
    }

    requestAnimationFrame(() => {
      if (
        totalTrackCount + 1 < MAX_DISC_GROOVES &&
        typeof window !== "undefined" &&
        window.matchMedia?.("(pointer: fine)").matches
      ) {
        searchInputRef.current?.focus();
      }
    });
  };

  const runTrackSearch = async (rawTerm: string) => {
    if (atTrackLimit) return;
    const term = rawTerm.trim();
    if (!term) return;

    abortActiveSearch();
    const controller = new AbortController();
    searchAbortRef.current = controller;

    lastQueriedRef.current = term;
    const seq = searchSeqRef.current + 1;
    searchSeqRef.current = seq;
    if (resultsScrollRef.current) {
      resultsScrollRef.current.scrollTop = 0;
    }

    if (isYouTubeUrlInput(term)) {
      setSearchLoading(true);
      setSearchError(null);
      setSearchNotice(null);
      try {
        const candidate = await fetchYoutubeTrack(term, {
          signal: controller.signal,
        });
        if (searchSeqRef.current !== seq) return;
        const sourceKey = `${candidate.sourceType}:${candidate.sourceId}`;
        if (existingSourceKeys.has(sourceKey)) {
          setCandidates([]);
          setSearchNotice(`${candidate.title} は追加済みです`);
          return;
        }
        setCandidates([candidate]);
        setSearchResultKey((k) => k + 1);
      } catch (err) {
        if (
          searchSeqRef.current !== seq ||
          (err instanceof DOMException && err.name === "AbortError")
        ) {
          return;
        }
        setSearchError(
          err instanceof Error ? err.message : "動画情報の取得に失敗しました。"
        );
        setCandidates([]);
      } finally {
        if (searchSeqRef.current === seq) {
          setSearchLoading(false);
        }
      }
      return;
    }

    setSearchLoading(true);
    setSearchError(null);
    setSearchNotice(null);
    try {
      const results = await searchItunesTracks(term, controller.signal);
      if (searchSeqRef.current !== seq) return;
      setCandidates(results);
      setSearchResultKey((k) => k + 1);
      if (results.length === 0) {
        setSearchError("該当する楽曲が見つかりませんでした。");
      }
    } catch (err) {
      if (
        searchSeqRef.current !== seq ||
        (err instanceof DOMException && err.name === "AbortError")
      ) {
        return;
      }
      setSearchError(
        err instanceof Error ? err.message : "検索に失敗しました。"
      );
      setCandidates([]);
    } finally {
      if (searchSeqRef.current === seq) {
        setSearchLoading(false);
      }
    }
  };

  const latestRunSearchRef = useRef(runTrackSearch);
  useEffect(() => {
    latestRunSearchRef.current = runTrackSearch;
  });

  // Auto-search shortly after the user pauses typing (skipping IME composition)
  useEffect(() => {
    clearDebounceTimer();
    if (atTrackLimit || isComposing || isExiting) return;
    const trimmed = searchTerm.trim();
    if (!trimmed || trimmed === lastQueriedRef.current) return;

    const isYt = isYouTubeUrlInput(trimmed);
    if (!isYt && Array.from(trimmed).length < 2) return;

    const delay = isYt ? YOUTUBE_DEBOUNCE_MS : ITUNES_DEBOUNCE_MS;
    debounceTimerRef.current = window.setTimeout(() => {
      debounceTimerRef.current = null;
      void latestRunSearchRef.current(trimmed);
    }, delay);

    return () => {
      clearDebounceTimer();
    };
  }, [searchTerm, atTrackLimit, isComposing, isExiting]);

  const handleInputChange = (nextValue: string) => {
    setSearchTerm(nextValue);
    if (searchNotice) setSearchNotice(null);
    if (!nextValue.trim()) {
      clearDebounceTimer();
      abortActiveSearch();
      searchSeqRef.current += 1;
      lastQueriedRef.current = "";
      setSearchLoading(false);
      setSearchError(null);
      setCandidates([]);
    }
  };

  const handleClearInput = () => {
    handleInputChange("");
    searchInputRef.current?.focus();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearDebounceTimer();
    const trimmed = searchTerm.trim();
    if (!trimmed || atTrackLimit) return;

    // Pressing Enter when a pasted YouTube candidate is already previewed adds it right away
    if (
      isYouTubeUrlInput(trimmed) &&
      trimmed === lastQueriedRef.current &&
      visibleCandidates.length === 1 &&
      visibleCandidates[0].sourceType === "youtube"
    ) {
      commitAdd(visibleCandidates[0]);
      return;
    }

    await runTrackSearch(trimmed);
  };

  const handleArtistSearch = (artistName: string) => {
    const artist = artistName.trim();
    if (!artist || atTrackLimit) return;
    clearDebounceTimer();
    setSearchTerm(artist);
    void runTrackSearch(artist);
  };

  const hasExpandedBody =
    atTrackLimit ||
    searchLoading ||
    Boolean(searchError) ||
    visibleCandidates.length > 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`DISC ${plateIndex + 1} 楽曲検索`}
      aria-hidden={isExiting ? true : undefined}
      inert={isExiting}
      onPointerDown={(e) => {
        if (!isExiting && e.target === e.currentTarget) {
          onClose();
        }
      }}
      className={`${
        isExiting
          ? "lacquer-backdrop-exit pointer-events-none"
          : "lacquer-backdrop-enter"
      } fixed inset-0 z-50 bg-[#111111]/40 backdrop-blur-[1.5px] flex items-start justify-center px-2.5 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-4 sm:pt-[10vh] sm:pb-8`}
    >
      <audio
        ref={auditionAudioRef}
        onEnded={() => setAuditionId(null)}
        onError={() => setAuditionId(null)}
      />

      {/* Spotlight / Command Palette Card */}
      <div
        className={`${
          isExiting ? "lacquer-palette-exit" : "lacquer-palette-enter"
        } w-full max-w-xl bg-white border-2 border-[#111111] shadow-[6px_6px_0px_#111111] flex flex-col max-h-[calc(100dvh-1.5rem)] sm:max-h-[78dvh] overflow-hidden`}
      >
        {/* Optional NEXT Context Strip (only when branching directly from a specific track) */}
        {targetParentNode ? (
          <div className="shrink-0 h-8 px-3 border-b border-[#E5E5E5] bg-[#FAFAFA] flex items-center justify-between gap-2">
            <div className="min-w-0 flex items-center gap-2">
              <span className="px-1.5 py-0.5 bg-[#111111] text-white font-mono text-[9px] font-bold tracking-widest uppercase shrink-0">
                NEXT
              </span>
              <p className="text-[11px] font-bold text-[#111111] truncate">
                {targetParentNode.title} の次に繋ぐ
              </p>
            </div>
            <button
              type="button"
              onClick={onClearTargetParent}
              className="px-1.5 py-0.5 border border-[#CCCCCC] hover:border-[#111111] bg-white text-[#555555] hover:text-[#111111] text-[10px] font-bold shrink-0 cursor-pointer transition-colors"
            >
              解除
            </button>
          </div>
        ) : null}

        {/* Single-Row Command Search Bar */}
        <form
          onSubmit={handleSubmit}
          className={`shrink-0 h-12 px-3 flex items-center gap-2 ${
            atTrackLimit ? "bg-[#F5F5F5]" : "bg-white"
          }`}
        >
          <span className="shrink-0 text-[#666666] flex items-center justify-center">
            {searchLoading ? (
              <Loader2 className="w-4 h-4 animate-spin text-[#111111]" />
            ) : (
              <Search className="w-4 h-4" />
            )}
          </span>

          <label htmlFor={searchInputId} className="sr-only">
            曲名・アーティスト名、またはYouTube URL
          </label>
          <input
            ref={searchInputRef}
            id={searchInputId}
            type="text"
            autoFocus={!atTrackLimit}
            disabled={atTrackLimit}
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="search"
            value={atTrackLimit ? "" : searchTerm}
            onCompositionStart={() => {
              clearDebounceTimer();
              setIsComposing(true);
            }}
            onCompositionEnd={() => setIsComposing(false)}
            onChange={(e) => handleInputChange(e.target.value)}
            placeholder={
              atTrackLimit
                ? `${MAX_DISC_GROOVES}曲の上限に達しました`
                : "曲名・アーティスト・YouTube URL"
            }
            className={`flex-1 min-w-0 h-full bg-transparent text-sm placeholder:text-xs sm:placeholder:text-[13px] !outline-none ${
              atTrackLimit
                ? "text-[#888888] placeholder:text-[#999999] cursor-not-allowed"
                : "text-[#111111] placeholder:text-[#888888]"
            }`}
          />

          {!atTrackLimit && searchTerm.length > 0 ? (
            <button
              type="button"
              onClick={handleClearInput}
              aria-label="入力をクリア"
              className="w-6 h-6 text-[#767676] hover:text-[#111111] flex items-center justify-center shrink-0 cursor-pointer transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          ) : null}

          <span className="font-mono text-[10.5px] font-bold text-[#767676] tabular-nums shrink-0">
            {totalTrackCount}/{MAX_DISC_GROOVES}
          </span>

          <button
            type="button"
            onClick={onClose}
            aria-label="閉じる"
            title="閉じる"
            className="w-7 h-7 border border-[#111111] bg-white hover:bg-[#111111] text-[#111111] hover:text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </form>

        {/* Inline Notice Strip */}
        {searchNotice ? (
          <div className="shrink-0 px-3 py-1.5 border-t border-[#111111] bg-[#111111] text-white text-[11px] font-bold truncate">
            {searchNotice}
          </div>
        ) : null}

        {/* Expanding Results / Status Body (collapses cleanly when idle) */}
        {hasExpandedBody ? (
          <div
            ref={resultsScrollRef}
            className="flex-1 min-h-0 overflow-y-auto overscroll-contain border-t border-[#E5E5E5] bg-white lacquer-thin-scroll"
          >
            {atTrackLimit ? (
              <div className="px-4 py-5 text-center flex flex-col items-center gap-2.5 bg-[#FAFAFA]">
                <p className="text-xs font-bold text-[#111111]">
                  DISC {plateIndex + 1} の{MAX_DISC_GROOVES}曲が揃いました
                </p>
                <button
                  type="button"
                  onClick={onClose}
                  className="h-9 px-4 bg-[#111111] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:bg-[#333333] cursor-pointer transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>盤面へ戻る</span>
                </button>
              </div>
            ) : searchLoading ? (
              <div
                aria-label="検索中"
                className="divide-y divide-[#EFEFEF]"
              >
                {RESULT_PLACEHOLDER_INDICES.map((idx) => (
                  <div
                    key={`loading-slot-${idx}`}
                    aria-hidden="true"
                    style={{ animationDelay: `${idx * 25}ms` }}
                    className="lacquer-result-enter lacquer-search-skeleton px-3 py-2.5 bg-white flex items-center gap-3"
                  >
                    <div className="w-10 h-10 border border-[#E5E5E5] bg-[#EAEAEA] shrink-0" />
                    <div className="flex-1 min-w-0 flex flex-col gap-1.5">
                      <div className="h-3 w-2/5 bg-[#E2E2E2]" />
                      <div className="h-2.5 w-1/4 bg-[#EBEBEB]" />
                    </div>
                    <div className="w-14 h-7 border border-[#E5E5E5] bg-[#EAEAEA] shrink-0" />
                  </div>
                ))}
              </div>
            ) : searchError ? (
              <p className="lacquer-result-enter px-4 py-5 text-xs text-[#555555] text-center bg-[#FAFAFA]">
                {searchError}
              </p>
            ) : (
              <ul
                key={searchResultKey}
                className="divide-y divide-[#E5E5E5]"
              >
                {visibleCandidates.map((cand, idx) => {
                  const isAuditioning = auditionId === cand.sourceId;
                  const metaSuffix =
                    cand.sourceType === "youtube"
                      ? "YouTube"
                      : formatDisplayYear(cand.year);

                  return (
                    <li
                      key={`${cand.sourceType}:${cand.sourceId}`}
                      style={{ animationDelay: `${Math.min(idx, 8) * 24}ms` }}
                      className="lacquer-result-enter px-3 py-2 bg-white hover:bg-[#FAFAFA] flex items-center gap-2.5 sm:gap-3 transition-colors"
                    >
                      <TrackArtwork
                        src={cand.artworkUrl}
                        sizeClass="w-10 h-10"
                      />
                      <div className="flex-1 min-w-0">
                        <p className="text-xs sm:text-[13px] font-bold truncate text-[#111111]">
                          {cand.title}
                        </p>
                        <div className="flex items-center gap-1 min-w-0 text-[11px] sm:text-xs text-[#555555] mt-0.5">
                          {cand.sourceType === "itunes" ? (
                            <button
                              type="button"
                              disabled={searchLoading}
                              onClick={() => handleArtistSearch(cand.artist)}
                              title={`${cand.artist} で再検索`}
                              className="min-w-0 truncate text-left py-0.5 -my-0.5 underline decoration-[#999999] underline-offset-2 hover:text-[#111111] hover:decoration-[#111111] transition-colors cursor-pointer disabled:cursor-default"
                            >
                              {cand.artist}
                            </button>
                          ) : (
                            <span className="min-w-0 truncate">
                              {cand.artist}
                            </span>
                          )}
                          {metaSuffix ? (
                            <span className="text-[#888888] font-mono text-[10.5px] shrink-0">
                              · {metaSuffix}
                            </span>
                          ) : null}
                        </div>
                      </div>
                      {cand.previewUrl ? (
                        <button
                          type="button"
                          onClick={() => handleAuditionToggle(cand)}
                          aria-label={isAuditioning ? "試聴停止" : "試聴"}
                          className="w-8 h-8 border border-[#111111] text-[#111111] hover:bg-[#111111] hover:text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                        >
                          {isAuditioning ? (
                            <Square className="w-3.5 h-3.5" />
                          ) : (
                            <Play className="w-3.5 h-3.5 ml-0.5" />
                          )}
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => commitAdd(cand)}
                        className="h-8 px-2.5 sm:px-3 border border-[#111111] bg-[#111111] text-white hover:bg-[#333333] text-xs font-bold whitespace-nowrap shrink-0 inline-flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>追加</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        ) : (
          /* Compact 1-Line Idle Hint (zero giant blank box) */
          <div className="shrink-0 px-3 py-2 border-t border-[#E5E5E5] bg-[#FAFAFA] text-[11px] text-[#767676] truncate">
            {targetParentNode
              ? `選んだ曲はそのまま ${targetParentNode.title} の次に繋がります`
              : "入力で自動検索 ・ YouTube URL の貼り付けにも対応"}
          </div>
        )}

        {/* Compact Staged Tray Dock (appears only once tracks are queued to place) */}
        {stagedTracks.length > 0 ? (
          <footer className="shrink-0 border-t-2 border-[#111111] bg-white px-3 py-2.5">
            <div className="flex items-center flex-wrap gap-2 pt-0.5">
              {stagedTracks.map((item) => {
                const safeArt = sanitizeHttpsUrl(item.candidate.artworkUrl);
                return (
                  <div
                    key={item.key}
                    title={`${item.candidate.title} — ${item.candidate.artist}`}
                    className="group lacquer-chip-enter relative w-10 h-10 aspect-square shrink-0 border border-[#111111] bg-[#111111] shadow-[2px_2px_0px_#111111]"
                  >
                    <span className="block w-full h-full overflow-hidden">
                      {safeArt ? (
                        <img
                          src={safeArt}
                          alt={item.candidate.title}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          className={`w-full h-full object-cover ${getYoutubeSquareCropClass(safeArt)}`.trim()}
                        />
                      ) : (
                        <span className="w-full h-full flex items-center justify-center text-white/65">
                          <Disc3 className="w-4 h-4" />
                        </span>
                      )}
                    </span>
                    <span
                      aria-hidden="true"
                      className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute bottom-[calc(100%+6px)] left-1/2 -translate-x-1/2 z-30 max-w-[160px] truncate px-2 py-0.5 bg-[#111111] text-white text-[10px] font-bold whitespace-nowrap shadow-[2px_2px_0px_rgba(17,17,17,0.2)]"
                    >
                      {item.candidate.title}
                    </span>
                    <button
                      type="button"
                      onClick={() => onRemoveStagedTrack(item.key)}
                      aria-label={`${item.candidate.title} を取り消す`}
                      className="absolute -top-1.5 -right-1.5 z-10 w-4 h-4 border border-[#111111] bg-white text-[#111111] hover:bg-[#111111] hover:text-white flex items-center justify-center cursor-pointer transition-colors"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </footer>
        ) : null}
      </div>
    </div>
  );
}

/**
 * Spotlight / command-palette track search overlay floating over the lineage
 * canvas so the user keeps spatial context while searching and staging tracks.
 */
export function FullScreenTrackSearchOverlay(
  props: FullScreenTrackSearchOverlayProps
) {
  const { rendered, isExiting } = useAnimatedPresence(props.open, 140);
  if (!rendered || typeof document === "undefined") return null;
  return createPortal(
    <CommandTrackSearchBody {...props} isExiting={isExiting} />,
    document.body
  );
}
