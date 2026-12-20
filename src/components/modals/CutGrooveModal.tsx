"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  Search,
  Link2,
  GitBranch,
  Play,
  Square,
  AlertCircle,
  Trash2,
  Image as ImageIcon,
  RotateCcw,
} from "lucide-react";
import { MAX_DISC_GROOVES, MAX_NOTE_LENGTH } from "@/constants/presets";
import { fetchYoutubeTrack, searchItunesTracks } from "@/lib/catalogClient";
import { wouldCreateCycle } from "@/lib/dag";
import {
  getNodesForPlate,
  resolveNodeDiscIndex,
} from "@/lib/discPlates";
import { DEFAULT_EDGE_ICON, type EdgeIconId } from "@/lib/edgeIcon";
import { sanitizeHttpsUrl } from "@/lib/urlSafety";
import { EdgeFieldsSection } from "@/components/modals/EdgeFieldsSection";
import { ModalDialog } from "@/components/modals/ModalDialog";
import { EdgeIconGlyph } from "@/components/ui/EdgeIconGlyph";
import { TrackArtwork } from "@/components/ui/TrackArtwork";
import { useDiscStore } from "@/store/useDiscStore";
import { usePlayerStore } from "@/store/usePlayerStore";
import type {
  CatalogCandidate,
  DiscPlateIndex,
  TrackNode,
} from "@/types/lacquer";

export type CutModalIntent =
  | { kind: "add-root"; plateIndex?: DiscPlateIndex }
  | { kind: "add-derived"; parentNodeId: string }
  | { kind: "edit-node"; nodeId: string };

interface CutGrooveModalProps {
  open: boolean;
  intent: CutModalIntent | null;
  onClose: () => void;
}

interface CutGrooveFormProps {
  intent: CutModalIntent;
  onClose: () => void;
}

function CutGrooveForm({ intent, onClose }: CutGrooveFormProps) {
  const disc = useDiscStore((s) => s.disc);
  const activePlateIndex = useDiscStore((s) => s.activePlateIndex);
  const addRootNode = useDiscStore((s) => s.addRootNode);
  const addDerivedNode = useDiscStore((s) => s.addDerivedNode);
  const updateNodeMeta = useDiscStore((s) => s.updateNodeMeta);
  const addEdge = useDiscStore((s) => s.addEdge);
  const deleteNode = useDiscStore((s) => s.deleteNode);
  const playingNodeId = usePlayerStore((s) => s.playingNodeId);
  const pauseMainPlayback = usePlayerStore((s) => s.pausePlayback);
  const stopPlayback = usePlayerStore((s) => s.stopPlayback);

  const editingNode: TrackNode | null =
    intent.kind === "edit-node"
      ? (disc.nodes.find((n) => n.id === intent.nodeId) ?? null)
      : null;

  const isEditMode = intent.kind === "edit-node" && editingNode !== null;
  const isDerivedMode = intent.kind === "add-derived";

  const parentNode: TrackNode | null =
    intent.kind === "add-derived"
      ? (disc.nodes.find((n) => n.id === intent.parentNodeId) ?? null)
      : null;

  const targetPlateIndex: DiscPlateIndex =
    intent.kind === "add-root"
      ? (intent.plateIndex ?? activePlateIndex)
      : intent.kind === "add-derived" && parentNode
        ? resolveNodeDiscIndex(parentNode)
        : editingNode
          ? resolveNodeDiscIndex(editingNode)
          : activePlateIndex;

  const targetPlateNodes = getNodesForPlate(disc.nodes, targetPlateIndex);
  const atTrackLimit = targetPlateNodes.length >= MAX_DISC_GROOVES;

  const connectableExisting: TrackNode[] =
    intent.kind === "add-derived" && parentNode
      ? targetPlateNodes.filter(
          (n) =>
            n.id !== intent.parentNodeId &&
            !disc.edges.some(
              (e) => e.fromNodeId === intent.parentNodeId && e.toNodeId === n.id
            ) &&
            !wouldCreateCycle(disc.edges, intent.parentNodeId, n.id)
        )
      : [];

  // Search / Source Picker State
  const [sourceTab, setSourceTab] = useState<"itunes" | "youtube" | "existing">(
    () =>
      intent.kind === "add-derived" && atTrackLimit ? "existing" : "itunes"
  );
  const [searchTerm, setSearchTerm] = useState("");
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<CatalogCandidate[]>([]);

  const [youtubeInput, setYoutubeInput] = useState("");
  const [ytLoading, setYtLoading] = useState(false);
  const [ytError, setYtError] = useState<string | null>(null);

  const [selectedCandidate, setSelectedCandidate] =
    useState<CatalogCandidate | null>(() =>
      editingNode
        ? {
            sourceType: editingNode.sourceType,
            sourceId: editingNode.sourceId,
            title: editingNode.title,
            artist: editingNode.artist,
            year: editingNode.year,
            artworkUrl: editingNode.artworkUrl,
            artworkSourceId: editingNode.artworkSourceId,
            previewUrl: editingNode.previewUrl,
            youtubeUrl: editingNode.youtubeUrl,
            externalUrl: editingNode.externalUrl,
          }
        : null
    );

  // Optional iTunes official artwork override for YouTube tracks
  const [artworkUrlEdit, setArtworkUrlEdit] = useState(
    editingNode?.artworkUrl ?? ""
  );
  const [artworkSourceIdEdit, setArtworkSourceIdEdit] = useState<
    string | undefined
  >(editingNode?.artworkSourceId);
  const [showArtworkPicker, setShowArtworkPicker] = useState(false);
  const [artworkQuery, setArtworkQuery] = useState("");
  const [artworkLoading, setArtworkLoading] = useState(false);
  const [artworkError, setArtworkError] = useState<string | null>(null);
  const [artworkCandidates, setArtworkCandidates] = useState<
    CatalogCandidate[]
  >([]);

  // Target existing node when connecting an arrow from parentNode -> existing track
  const [targetExistingId, setTargetExistingId] = useState<string | null>(null);
  const targetExistingNode =
    isDerivedMode && sourceTab === "existing" && targetExistingId
      ? (disc.nodes.find((n) => n.id === targetExistingId) ?? null)
      : null;

  // Credit editing collapsed by default for iTunes picks, expanded for YouTube / edit mode
  const [showCreditFields, setShowCreditFields] = useState<boolean>(() =>
    Boolean(isEditMode || editingNode?.sourceType === "youtube")
  );

  // Editable credits & track note
  const [titleEdit, setTitleEdit] = useState(editingNode?.title ?? "");
  const [artistEdit, setArtistEdit] = useState(editingNode?.artist ?? "");
  const [yearEdit, setYearEdit] = useState(editingNode?.year ?? "");
  const [note, setNote] = useState(editingNode?.note ?? "");

  // Outgoing connection state for add-derived
  const [edgeIcon, setEdgeIcon] = useState<EdgeIconId>(DEFAULT_EDGE_ICON);
  const [edgeNote, setEdgeNote] = useState("");

  const [submitError, setSubmitError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Audition preview player inside modal
  const auditionAudioRef = useRef<HTMLAudioElement | null>(null);
  const [auditionId, setAuditionId] = useState<string | null>(null);

  const searchInputId = useId();
  const ytInputId = useId();
  const artworkSearchInputId = useId();
  const titleInputId = useId();
  const artistInputId = useId();
  const yearInputId = useId();
  const noteInputId = useId();

  useEffect(() => {
    const audioEl = auditionAudioRef.current;
    return () => {
      if (audioEl) {
        audioEl.pause();
        audioEl.removeAttribute("src");
      }
    };
  }, []);

  const selectCandidate = (cand: CatalogCandidate) => {
    setSelectedCandidate(cand);
    setTitleEdit(cand.title);
    setArtistEdit(cand.artist);
    setYearEdit(cand.year);
    setArtworkUrlEdit(cand.artworkUrl);
    setArtworkSourceIdEdit(cand.artworkSourceId);
    setShowArtworkPicker(false);
    setArtworkQuery(cand.title);
    setArtworkCandidates([]);
    setArtworkError(null);
    setShowCreditFields(cand.sourceType === "youtube");
    setSubmitError(null);
    if (auditionAudioRef.current) {
      auditionAudioRef.current.pause();
      setAuditionId(null);
    }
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
    setArtworkUrlEdit(cand.artworkUrl);
    setArtworkSourceIdEdit(cand.sourceId);
    if (
      (!yearEdit.trim() || yearEdit.trim() === "----") &&
      cand.year &&
      cand.year !== "----"
    ) {
      setYearEdit(cand.year);
    }
    setShowArtworkPicker(false);
    setArtworkError(null);
  };

  const handleResetYoutubeArtwork = () => {
    if (!selectedCandidate || selectedCandidate.sourceType !== "youtube") return;
    setArtworkSourceIdEdit(undefined);
    setArtworkUrlEdit(
      `https://i.ytimg.com/vi/${selectedCandidate.sourceId}/hqdefault.jpg`
    );
    setShowArtworkPicker(false);
    setArtworkError(null);
  };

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

  const handleItunesSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const term = searchTerm.trim();
    if (!term) return;
    setSearchLoading(true);
    setSearchError(null);
    try {
      const results = await searchItunesTracks(term);
      setCandidates(results);
      if (results.length === 0) {
        setSearchError("該当する楽曲が見つかりませんでした。");
      }
    } catch (err) {
      setSearchError(
        err instanceof Error ? err.message : "検索に失敗しました。"
      );
      setCandidates([]);
    } finally {
      setSearchLoading(false);
    }
  };

  const handleYoutubeFetch = async (e: React.FormEvent) => {
    e.preventDefault();
    const url = youtubeInput.trim();
    if (!url) return;
    setYtLoading(true);
    setYtError(null);
    try {
      const candidate = await fetchYoutubeTrack(url);
      selectCandidate(candidate);
    } catch (err) {
      setYtError(
        err instanceof Error ? err.message : "動画情報の取得に失敗しました。"
      );
    } finally {
      setYtLoading(false);
    }
  };

  const handleSubmit = () => {
    setSubmitError(null);

    if (isEditMode && editingNode) {
      const result = updateNodeMeta(editingNode.id, {
        title: titleEdit,
        artist: artistEdit,
        year: yearEdit,
        note,
        ...(editingNode.sourceType === "youtube"
          ? {
              artworkUrl: artworkUrlEdit,
              artworkSourceId: artworkSourceIdEdit ?? null,
            }
          : {}),
      });
      if (!result.ok) {
        setSubmitError(result.error ?? "更新に失敗しました");
        return;
      }
      onClose();
      return;
    }

    if (intent.kind === "add-derived" && sourceTab === "existing") {
      if (!targetExistingId) {
        setSubmitError("繋ぐ楽曲を選択してください。");
        return;
      }
      const result = addEdge(
        intent.parentNodeId,
        targetExistingId,
        edgeIcon,
        edgeNote
      );
      if (!result.ok) {
        setSubmitError(result.error ?? "接続に失敗しました");
        return;
      }
      onClose();
      return;
    }

    if (!selectedCandidate) {
      setSubmitError("刻む楽曲を選択してください。");
      return;
    }

    const finalCandidate: CatalogCandidate = {
      ...selectedCandidate,
      title: titleEdit.trim() || selectedCandidate.title,
      artist: artistEdit.trim() || selectedCandidate.artist,
      year: yearEdit.trim() || selectedCandidate.year,
      ...(selectedCandidate.sourceType === "youtube"
        ? {
            artworkUrl: artworkUrlEdit || selectedCandidate.artworkUrl,
            artworkSourceId: artworkSourceIdEdit,
          }
        : {}),
    };

    const result =
      intent.kind === "add-derived"
        ? addDerivedNode(
            { candidate: finalCandidate, note },
            {
              fromNodeId: intent.parentNodeId,
              icon: edgeIcon,
              note: edgeNote,
            }
          )
        : addRootNode({ candidate: finalCandidate, note }, targetPlateIndex);

    if (!result.ok) {
      setSubmitError(result.error ?? "追加に失敗しました");
      return;
    }

    onClose();
  };

  const showStep1Picker =
    !isEditMode && !selectedCandidate && !targetExistingNode;
  const canSubmit = Boolean(selectedCandidate || targetExistingNode);

  return (
    <div className="p-3 sm:p-4 flex flex-col gap-3 sm:gap-3.5">
      <audio
        ref={auditionAudioRef}
        onEnded={() => setAuditionId(null)}
        onError={() => setAuditionId(null)}
      />

      {/* Step 1: Track Picker */}
      {showStep1Picker ? (
        <section className="border border-[#111111] p-2.5 sm:p-3 bg-[#FAFAFA]">
          {isDerivedMode && parentNode ? (
            <div className="mb-2.5 px-2.5 py-1.5 border border-[#CCCCCC] bg-white flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#666666] shrink-0">
                FROM
              </span>
              <p className="text-xs font-bold text-[#111111] min-w-0 truncate">
                {parentNode.title}{" "}
                <span className="font-normal text-[#666666]">
                  — {parentNode.artist}
                </span>
              </p>
            </div>
          ) : null}
          <div className="mb-2.5">
            <div
              className={`grid ${
                isDerivedMode ? "grid-cols-3" : "grid-cols-2"
              } w-full border border-[#111111] bg-white divide-x divide-[#111111] font-mono text-[11px]`}
            >
              <button
                type="button"
                disabled={atTrackLimit}
                onClick={() => setSourceTab("itunes")}
                className={`px-1.5 sm:px-2.5 py-1.5 flex items-center justify-center gap-1 whitespace-nowrap ${
                  atTrackLimit
                    ? "text-[#999999] bg-[#FAFAFA] cursor-not-allowed"
                    : sourceTab === "itunes"
                      ? "bg-[#111111] text-white"
                      : "text-[#111111] hover:bg-[#FAFAFA]"
                }`}
              >
                <Search className="w-3 h-3 shrink-0" />
                <span>iTunes</span>
              </button>
              <button
                type="button"
                disabled={atTrackLimit}
                onClick={() => setSourceTab("youtube")}
                className={`px-1.5 sm:px-2.5 py-1.5 flex items-center justify-center gap-1 whitespace-nowrap ${
                  atTrackLimit
                    ? "text-[#999999] bg-[#FAFAFA] cursor-not-allowed"
                    : sourceTab === "youtube"
                      ? "bg-[#111111] text-white"
                      : "text-[#111111] hover:bg-[#FAFAFA]"
                }`}
              >
                <Link2 className="w-3 h-3 shrink-0" />
                <span>YouTube</span>
              </button>
              {isDerivedMode ? (
                <button
                  type="button"
                  onClick={() => setSourceTab("existing")}
                  className={`px-1.5 sm:px-2.5 py-1.5 flex items-center justify-center gap-1 whitespace-nowrap ${
                    sourceTab === "existing"
                      ? "bg-[#111111] text-white"
                      : "text-[#111111] hover:bg-[#FAFAFA]"
                  }`}
                >
                  <GitBranch className="w-3 h-3 shrink-0" />
                  <span>既存の曲</span>
                </button>
              ) : null}
            </div>
          </div>

          {sourceTab === "existing" && isDerivedMode ? (
            <div>
              {connectableExisting.length === 0 ? (
                <p className="text-xs text-[#666666] py-3 px-2 border border-dashed border-[#CCCCCC] bg-white">
                  接続可能な既存の曲がありません。
                </p>
              ) : (
                <ul className="max-h-64 overflow-y-auto border border-[#111111] bg-white divide-y divide-[#E5E5E5]">
                  {connectableExisting.map((cand) => (
                    <li
                      key={cand.id}
                      className="p-2 flex items-center gap-2.5 hover:bg-[#FAFAFA]"
                    >
                      <TrackArtwork src={cand.artworkUrl} sizeClass="w-10 h-10" />
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-bold truncate">
                          {cand.title}
                        </p>
                        <p className="text-[11px] text-[#666666] truncate">
                          {cand.artist} · {cand.year}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setTargetExistingId(cand.id);
                          setSubmitError(null);
                        }}
                        className="px-2.5 py-1 border border-[#111111] bg-white text-[#111111] hover:bg-[#111111] hover:text-white font-mono text-[10px] uppercase tracking-wider whitespace-nowrap shrink-0"
                      >
                        SELECT
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : sourceTab === "itunes" ? (
            <div>
              <search>
                <form
                  onSubmit={handleItunesSearch}
                  className="flex gap-1.5 sm:gap-2 min-w-0"
                >
                  <label htmlFor={searchInputId} className="sr-only">
                    曲名・アーティスト名で検索
                  </label>
                  <input
                    id={searchInputId}
                    name="term"
                    type="text"
                    autoFocus
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    enterKeyHint="search"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="曲名・アーティスト名で検索"
                    className="min-w-0 flex-1 px-2.5 py-2 border border-[#111111] bg-white text-xs sm:text-[13px] placeholder:text-xs"
                  />
                  <button
                    type="submit"
                    disabled={searchLoading}
                    className="px-3 sm:px-4 py-2 bg-[#111111] text-white font-mono text-xs uppercase tracking-wider hover:bg-[#333333] disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    {searchLoading ? "..." : "SEARCH"}
                  </button>
                </form>
              </search>

              {searchError ? (
                <p className="mt-2 text-xs text-[#111111] border border-[#111111] bg-white px-2.5 py-1.5">
                  {searchError}
                </p>
              ) : null}

              {candidates.length > 0 ? (
                <ul className="mt-3 max-h-64 overflow-y-auto border border-[#111111] bg-white divide-y divide-[#E5E5E5]">
                  {candidates.map((cand) => {
                    const isAuditioning = auditionId === cand.sourceId;
                    return (
                      <li
                        key={cand.sourceId}
                        className="p-2 flex items-center gap-2.5 hover:bg-[#FAFAFA]"
                      >
                        <TrackArtwork src={cand.artworkUrl} sizeClass="w-10 h-10" />
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-bold truncate">
                            {cand.title}
                          </p>
                          <p className="text-[11px] text-[#666666] truncate">
                            {cand.artist} · {cand.year}
                          </p>
                        </div>
                        {cand.previewUrl ? (
                          <button
                            type="button"
                            onClick={() => handleAuditionToggle(cand)}
                            aria-label={isAuditioning ? "試聴停止" : "試聴"}
                            className="w-7 h-7 border border-[#111111] text-[#111111] hover:bg-[#111111] hover:text-white flex items-center justify-center shrink-0"
                          >
                            {isAuditioning ? (
                              <Square className="w-3 h-3" />
                            ) : (
                              <Play className="w-3 h-3 ml-0.5" />
                            )}
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => selectCandidate(cand)}
                          className="px-2.5 py-1 border border-[#111111] bg-white text-[#111111] hover:bg-[#111111] hover:text-white font-mono text-[10px] uppercase tracking-wider whitespace-nowrap shrink-0"
                        >
                          SELECT
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </div>
          ) : (
            <div>
              <form
                onSubmit={handleYoutubeFetch}
                className="flex gap-1.5 sm:gap-2 min-w-0"
              >
                <label htmlFor={ytInputId} className="sr-only">
                  YouTube動画URL
                </label>
                <input
                  id={ytInputId}
                  name="youtubeUrl"
                  type="url"
                  autoFocus
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  enterKeyHint="go"
                  value={youtubeInput}
                  onChange={(e) => setYoutubeInput(e.target.value)}
                  placeholder="YouTubeのURLを貼り付け"
                  className="min-w-0 flex-1 px-2.5 py-2 border border-[#111111] bg-white text-xs sm:text-[13px] placeholder:text-xs"
                />
                <button
                  type="submit"
                  disabled={ytLoading}
                  className="px-3 sm:px-4 py-2 bg-[#111111] text-white font-mono text-xs uppercase tracking-wider hover:bg-[#333333] disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  {ytLoading ? "..." : "FETCH"}
                </button>
              </form>
              {ytError ? (
                <p className="mt-2 text-xs text-[#111111] border border-[#111111] bg-white px-2.5 py-1.5">
                  {ytError}
                </p>
              ) : null}
            </div>
          )}
        </section>
      ) : null}

      {/* Connecting to an existing track on the disc */}
      {targetExistingNode && parentNode ? (
        <>
          <section className="border border-[#111111] p-2.5 sm:p-3 bg-white">
            <div className="flex items-center gap-2.5 sm:gap-3">
              <TrackArtwork
                src={targetExistingNode.artworkUrl}
                sizeClass="w-10 h-10 sm:w-12 sm:h-12"
                iconClass="w-5 h-5 sm:w-6 sm:h-6"
              />
              <div className="flex-1 min-w-0">
                <p className="text-xs sm:text-sm font-bold text-[#111111] truncate">
                  {targetExistingNode.title}
                </p>
                <p className="text-[11px] sm:text-xs text-[#666666] truncate">
                  {targetExistingNode.artist} ({targetExistingNode.year})
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setTargetExistingId(null);
                  setSubmitError(null);
                }}
                className="px-2 py-1 border border-[#111111] bg-white hover:bg-[#111111] hover:text-white text-[11px] whitespace-nowrap shrink-0"
              >
                変更
              </button>
            </div>
          </section>

          <section className="border border-[#111111] p-2.5 sm:p-3 bg-white flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#E5E5E5]">
              <h3 className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#111111] shrink-0">
                FLOW
              </h3>
              <p className="text-xs text-[#666666] min-w-0 truncate flex items-center gap-1">
                <span className="truncate">{parentNode.title}</span>
                <span className="shrink-0 inline-flex items-center gap-0.5 text-[#111111]">
                  <span>─</span>
                  <EdgeIconGlyph icon={edgeIcon} className="w-3 h-3" />
                  <span>▶</span>
                </span>
                <span className="truncate font-bold text-[#111111]">
                  {targetExistingNode.title}
                </span>
              </p>
            </div>
            <EdgeFieldsSection
              icon={edgeIcon}
              onIconChange={setEdgeIcon}
              note={edgeNote}
              onNoteChange={setEdgeNote}
            />
          </section>
        </>
      ) : null}

      {/* Step 2 for new track pick or edit mode */}
      {selectedCandidate ? (
        <>
          <section className="border border-[#111111] p-2.5 sm:p-3 bg-white">
            <div className="flex items-center gap-2.5 sm:gap-3">
              <TrackArtwork
                src={artworkUrlEdit || selectedCandidate.artworkUrl}
                sizeClass="w-10 h-10 sm:w-12 sm:h-12"
                iconClass="w-5 h-5 sm:w-6 sm:h-6"
              />
              <div className="flex-1 min-w-0">
                <p className="text-xs sm:text-sm font-bold text-[#111111] truncate">
                  {titleEdit || selectedCandidate.title}
                </p>
                <p className="text-[11px] sm:text-xs text-[#666666] truncate">
                  {artistEdit || selectedCandidate.artist} (
                  {yearEdit || selectedCandidate.year})
                </p>
              </div>
              {!isEditMode ? (
                <div className="flex items-center gap-1.5 shrink-0 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setShowCreditFields((v) => !v)}
                    className="px-2 py-1 border border-[#CCCCCC] hover:border-[#111111] text-[#111111] whitespace-nowrap"
                  >
                    {showCreditFields ? "閉じる" : "編集"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCandidate(null);
                      setSubmitError(null);
                    }}
                    className="px-2 py-1 border border-[#111111] bg-white hover:bg-[#111111] hover:text-white whitespace-nowrap"
                  >
                    変更
                  </button>
                </div>
              ) : null}
            </div>

            {isEditMode || showCreditFields ? (
              <div className="mt-2.5 pt-2.5 border-t border-[#E5E5E5] grid grid-cols-[minmax(0,1fr)_5.5rem] sm:grid-cols-4 gap-2">
                <div className="col-span-2 sm:col-span-2">
                  <label
                    htmlFor={titleInputId}
                    className="block text-[11px] text-[#666666] mb-0.5"
                  >
                    曲名
                  </label>
                  <input
                    id={titleInputId}
                    name="title"
                    type="text"
                    value={titleEdit}
                    onChange={(e) => setTitleEdit(e.target.value)}
                    className="w-full px-2 py-1.5 border border-[#111111] text-xs font-bold"
                  />
                </div>
                <div className="min-w-0">
                  <label
                    htmlFor={artistInputId}
                    className="block text-[11px] text-[#666666] mb-0.5"
                  >
                    アーティスト
                  </label>
                  <input
                    id={artistInputId}
                    name="artist"
                    type="text"
                    value={artistEdit}
                    onChange={(e) => setArtistEdit(e.target.value)}
                    className="w-full px-2 py-1.5 border border-[#111111] text-xs"
                  />
                </div>
                <div>
                  <label
                    htmlFor={yearInputId}
                    className="block text-[11px] text-[#666666] mb-0.5"
                  >
                    年
                  </label>
                  <input
                    id={yearInputId}
                    name="year"
                    type="text"
                    inputMode="numeric"
                    autoCorrect="off"
                    spellCheck={false}
                    maxLength={10}
                    value={yearEdit}
                    onChange={(e) => setYearEdit(e.target.value)}
                    className="w-full px-2 py-1.5 border border-[#111111] text-xs font-mono"
                  />
                </div>
              </div>
            ) : null}

            {/* Optional official iTunes square artwork override for YouTube tracks */}
            {selectedCandidate.sourceType === "youtube" ? (
              <div className="mt-2.5 pt-2.5 border-t border-[#E5E5E5]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] text-[#666666] inline-flex items-center gap-1.5">
                    <ImageIcon className="w-3.5 h-3.5 text-[#111111] shrink-0" />
                    <span>
                      {artworkSourceIdEdit
                        ? "正規ジャケット適用中 (iTunes)"
                        : "ジャケット (YouTubeサムネイル)"}
                    </span>
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {artworkSourceIdEdit ? (
                      <button
                        type="button"
                        onClick={handleResetYoutubeArtwork}
                        className="px-2 py-1 border border-[#CCCCCC] hover:border-[#111111] bg-white text-[#111111] text-[11px] inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        <RotateCcw className="w-3 h-3 shrink-0" />
                        <span>元に戻す</span>
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => {
                        setShowArtworkPicker((prev) => {
                          const next = !prev;
                          if (next && !artworkQuery.trim()) {
                            setArtworkQuery(
                              titleEdit.trim() || selectedCandidate.title
                            );
                          }
                          return next;
                        });
                        setArtworkError(null);
                      }}
                      className={`px-2 py-1 border text-[11px] inline-flex items-center gap-1 whitespace-nowrap transition-colors ${
                        showArtworkPicker
                          ? "border-[#111111] bg-[#111111] text-white"
                          : "border-[#111111] bg-white text-[#111111] hover:bg-[#111111] hover:text-white"
                      }`}
                    >
                      <Search className="w-3 h-3 shrink-0" />
                      <span>
                        {showArtworkPicker
                          ? "閉じる"
                          : artworkSourceIdEdit
                            ? "別ジャケを探す"
                            : "iTunesから正規ジャケを設定"}
                      </span>
                    </button>
                  </div>
                </div>

                {showArtworkPicker ? (
                  <div className="mt-2 p-2 border border-[#CCCCCC] bg-[#FAFAFA]">
                    <form
                      onSubmit={handleArtworkSearch}
                      className="flex gap-1.5 min-w-0"
                    >
                      <label htmlFor={artworkSearchInputId} className="sr-only">
                        正規ジャケットをiTunesから検索
                      </label>
                      <input
                        id={artworkSearchInputId}
                        name="artworkQuery"
                        type="text"
                        autoCorrect="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        enterKeyHint="search"
                        value={artworkQuery}
                        onChange={(e) => setArtworkQuery(e.target.value)}
                        placeholder="曲名・アーティスト名で正規ジャケを検索"
                        className="min-w-0 flex-1 px-2 py-1.5 border border-[#111111] bg-white text-xs placeholder:text-[11px]"
                      />
                      <button
                        type="submit"
                        disabled={artworkLoading}
                        className="px-2.5 py-1.5 bg-[#111111] text-white font-mono text-[11px] uppercase tracking-wider hover:bg-[#333333] disabled:opacity-50 whitespace-nowrap shrink-0"
                      >
                        {artworkLoading ? "..." : "SEARCH"}
                      </button>
                    </form>

                    {artworkError ? (
                      <p className="mt-1.5 text-[11px] text-[#111111] border border-[#111111] bg-white px-2 py-1">
                        {artworkError}
                      </p>
                    ) : null}

                    {artworkCandidates.length > 0 ? (
                      <ul className="mt-2 max-h-44 overflow-y-auto border border-[#111111] bg-white divide-y divide-[#E5E5E5]">
                        {artworkCandidates.map((cand) => (
                          <li
                            key={cand.sourceId}
                            className="p-1.5 flex items-center gap-2 hover:bg-[#FAFAFA]"
                          >
                            <TrackArtwork
                              src={cand.artworkUrl}
                              sizeClass="w-9 h-9"
                            />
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
                              className="px-2 py-1 border border-[#111111] bg-white text-[#111111] hover:bg-[#111111] hover:text-white text-[10px] font-bold whitespace-nowrap shrink-0"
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
          </section>

          {/* NOTE */}
          <section className="border border-[#111111] p-2.5 sm:p-3 bg-white">
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label
                htmlFor={noteInputId}
                className="min-w-0 font-mono text-[11px] font-bold uppercase tracking-widest text-[#111111] truncate"
              >
                NOTE
              </label>
              <span className="shrink-0 font-mono text-[10px] text-[#666666]">
                {note.length} / {MAX_NOTE_LENGTH}
              </span>
            </div>
            <textarea
              id={noteInputId}
              name="note"
              rows={4}
              maxLength={MAX_NOTE_LENGTH}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="この曲の聴きどころや出会いの記憶など"
              className="w-full h-auto [field-sizing:content] [min-block-size:4lh] [max-block-size:8lh] sm:[min-block-size:5lh] sm:[max-block-size:12lh] px-2.5 py-2 border border-[#111111] bg-[#FAFAFA] text-xs sm:text-[13px] placeholder:text-xs leading-relaxed resize-y focus:bg-white"
            />
          </section>

          {/* Outgoing Connection (only when adding a derived track) */}
          {!isEditMode && isDerivedMode && parentNode ? (
            <section className="border border-[#111111] p-2.5 sm:p-3 bg-white flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#E5E5E5]">
                <h3 className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#111111] shrink-0">
                  FLOW
                </h3>
                <p className="text-xs text-[#666666] min-w-0 truncate flex items-center gap-1">
                  <span className="truncate">{parentNode.title}</span>
                  <span className="shrink-0 inline-flex items-center gap-0.5 text-[#111111]">
                    <span>─</span>
                    <EdgeIconGlyph icon={edgeIcon} className="w-3 h-3" />
                    <span>▶</span>
                  </span>
                  <span className="truncate font-bold text-[#111111]">
                    {titleEdit || selectedCandidate.title}
                  </span>
                </p>
              </div>
              <EdgeFieldsSection
                icon={edgeIcon}
                onIconChange={setEdgeIcon}
                note={edgeNote}
                onNoteChange={setEdgeNote}
              />
            </section>
          ) : null}
        </>
      ) : null}

      {submitError ? (
        <div className="border border-[#111111] bg-[#111111] text-white px-3 py-2 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{submitError}</span>
        </div>
      ) : null}

      {/* Modal Footer Actions */}
      <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#E5E5E5]">
        {isEditMode && editingNode ? (
          <button
            type="button"
            onClick={() => {
              if (confirmDelete) {
                if (playingNodeId === editingNode.id) {
                  stopPlayback();
                }
                deleteNode(editingNode.id);
                onClose();
              } else {
                setConfirmDelete(true);
              }
            }}
            className={`px-2.5 sm:px-3 py-2 border border-[#111111] text-xs tracking-wider inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
              confirmDelete
                ? "bg-[#111111] text-white font-semibold"
                : "bg-white text-[#111111] hover:bg-[#FAFAFA]"
            }`}
          >
            <Trash2 className="w-3.5 h-3.5 shrink-0" />
            <span>{confirmDelete ? "本当に削除" : "削除"}</span>
          </button>
        ) : null}

        <div className="flex items-center gap-2 ml-auto shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-3 sm:px-4 py-2 border border-[#111111] bg-white hover:bg-[#FAFAFA] text-xs tracking-wider whitespace-nowrap shrink-0"
          >
            キャンセル
          </button>
          {canSubmit ? (
            <button
              type="button"
              onClick={handleSubmit}
              className="px-4 sm:px-5 py-2 border border-[#111111] bg-[#111111] text-white hover:bg-[#333333] text-xs tracking-wider font-semibold whitespace-nowrap shrink-0"
            >
              {isEditMode ? "保存" : targetExistingNode ? "繋ぐ" : "追加"}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function CutGrooveModal({ open, intent, onClose }: CutGrooveModalProps) {
  const title =
    intent?.kind === "add-root"
      ? intent.plateIndex && intent.plateIndex > 0
        ? `DISC ${intent.plateIndex + 1} の原点を刻む`
        : "原点の楽曲を刻む"
      : intent?.kind === "edit-node"
        ? "楽曲を編集"
        : "次の曲を刻む";

  const intentKey = intent
    ? intent.kind === "add-root"
      ? `add-root-${intent.plateIndex ?? 0}`
      : intent.kind === "add-derived"
        ? `derived-${intent.parentNodeId}`
        : `edit-${intent.nodeId}`
    : "closed";

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={title}
      maxWidthClass="max-w-3xl"
    >
      {open && intent ? (
        <CutGrooveForm key={intentKey} intent={intent} onClose={onClose} />
      ) : null}
    </ModalDialog>
  );
}
