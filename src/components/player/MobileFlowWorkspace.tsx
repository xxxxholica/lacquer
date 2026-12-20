"use client";

import { useMemo } from "react";
import {
  Disc3,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
} from "lucide-react";
import { DiscPlateSwitcher } from "@/components/disc/DiscPlateSwitcher";
import { YouTubePlayerBox } from "@/components/player/YouTubePlayerBox";
import { EdgeIconGlyph } from "@/components/ui/EdgeIconGlyph";
import { TrackArtwork } from "@/components/ui/TrackArtwork";
import {
  MAX_DISC_GROOVES,
  MAX_ROOT_GROOVES,
} from "@/constants/presets";
import {
  getEdgesForPlate,
  getNodesForPlate,
} from "@/lib/discPlates";
import { getEdgeIconLabel, resolveEdgeIcon } from "@/lib/edgeIcon";
import { formatTimecode } from "@/lib/playbackActions";
import { sanitizeHttpsUrl } from "@/lib/urlSafety";
import { getYoutubeSquareCropClass } from "@/lib/youtube";
import { useDiscStore } from "@/store/useDiscStore";
import { usePlayerStore } from "@/store/usePlayerStore";
import type { LacquerEdge, TrackNode } from "@/types/lacquer";

interface MobileFlowWorkspaceProps {
  readOnly?: boolean;
  onCutNextFromNode: (parentNodeId: string) => void;
  onEditNode: (nodeId: string) => void;
  onEditEdge: (edgeId: string) => void;
  onOpenAddRoot: () => void;
}

/**
 * Mobile-first single-pane workspace replacing the cramped full-graph map and drawer:
 * Track switcher + Active track player & NOTE + Local branching mini-map (ORIGIN -> ACTIVE -> NEXT).
 */
export function MobileFlowWorkspace({
  readOnly = false,
  onCutNextFromNode,
  onEditNode,
  onEditEdge,
  onOpenAddRoot,
}: MobileFlowWorkspaceProps) {
  const disc = useDiscStore((s) => s.disc);
  const activePlateIndex = useDiscStore((s) => s.activePlateIndex);
  const selectedNodeId = useDiscStore((s) => s.selectedNodeId);
  const setActivePlate = useDiscStore((s) => s.setActivePlate);
  const selectNode = useDiscStore((s) => s.selectNode);
  const resetToSample = useDiscStore((s) => s.resetToSample);

  const playingNodeId = usePlayerStore((s) => s.playingNodeId);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const currentTime = usePlayerStore((s) => s.currentTime);
  const duration = usePlayerStore((s) => s.duration);
  const mediaError = usePlayerStore((s) => s.mediaError);
  const togglePlay = usePlayerStore((s) => s.togglePlay);
  const startNodePlayback = usePlayerStore((s) => s.startNodePlayback);
  const requestSeek = usePlayerStore((s) => s.requestSeek);
  const stopPlayback = usePlayerStore((s) => s.stopPlayback);

  const plateNodes = useMemo(
    () => getNodesForPlate(disc.nodes, activePlateIndex),
    [disc.nodes, activePlateIndex]
  );
  const plateEdges = useMemo(
    () => getEdgesForPlate(disc.nodes, disc.edges, activePlateIndex),
    [disc.nodes, disc.edges, activePlateIndex]
  );

  const selectedNode =
    plateNodes.find((n) => n.id === selectedNodeId) ?? plateNodes[0] ?? null;

  const rootCount = plateNodes.filter((n) => n.isRoot).length;
  const canAddRoot =
    !readOnly &&
    rootCount < MAX_ROOT_GROOVES &&
    plateNodes.length < MAX_DISC_GROOVES;

  const playingNode = disc.nodes.find((n) => n.id === playingNodeId) ?? null;
  const backgroundYoutubeNode =
    playingNode?.sourceType === "youtube" &&
    playingNode.id !== selectedNode?.id
      ? playingNode
      : null;

  const nodeMap = useMemo(
    () => new Map(plateNodes.map((n) => [n.id, n])),
    [plateNodes]
  );

  const incomingItems = useMemo(() => {
    if (!selectedNode) return [];
    return plateEdges
      .filter((e) => e.toNodeId === selectedNode.id)
      .map((edge) => ({ edge, node: nodeMap.get(edge.fromNodeId) }))
      .filter((item): item is { edge: LacquerEdge; node: TrackNode } =>
        Boolean(item.node)
      );
  }, [plateEdges, nodeMap, selectedNode]);

  const outgoingItems = useMemo(() => {
    if (!selectedNode) return [];
    return plateEdges
      .filter((e) => e.fromNodeId === selectedNode.id)
      .map((edge) => ({ edge, node: nodeMap.get(edge.toNodeId) }))
      .filter((item): item is { edge: LacquerEdge; node: TrackNode } =>
        Boolean(item.node)
      );
  }, [plateEdges, nodeMap, selectedNode]);

  const handleJumpToTrack = (
    targetNode: TrackNode,
    edge: LacquerEdge,
    direction: "forward" | "back"
  ) => {
    if (!selectedNode) return;
    selectNode(targetNode.id);
    startNodePlayback(targetNode.id, {
      fromTitle:
        direction === "forward" ? selectedNode.title : targetNode.title,
      toTitle: direction === "forward" ? targetNode.title : selectedNode.title,
      icon: resolveEdgeIcon(edge),
      note: edge.note,
    });
  };

  // Empty state for DISC 1 or newly opened DISC 2 / 3
  if (!selectedNode) {
    return (
      <div className="h-full flex flex-col bg-[#FAFAFA] overflow-y-auto">
        {backgroundYoutubeNode ? (
          <div className="w-[1px] h-[1px] overflow-hidden opacity-0 pointer-events-none fixed bottom-0 right-0">
            <YouTubePlayerBox
              nodeId={backgroundYoutubeNode.id}
              videoId={backgroundYoutubeNode.sourceId}
            />
          </div>
        ) : null}

        <div className="px-3 pt-2.5 pb-1.5 border-b border-[#E5E5E5] bg-white empty:hidden">
          <DiscPlateSwitcher readOnly={readOnly} compact={true} />
        </div>

        <div className="flex-1 flex items-center justify-center p-4 lacquer-grid-bg">
          <div className="max-w-md w-full bg-white border-2 border-[#111111] shadow-[6px_6px_0px_#111111] p-5">
            <h2 className="text-base font-bold text-[#111111] mb-2">
              {readOnly
                ? "まだ楽曲が刻まれていません"
                : activePlateIndex > 0
                  ? `DISC ${activePlateIndex + 1} の原点を刻む`
                  : "原点の楽曲を刻む"}
            </h2>
            <p
              className={`text-[13px] text-[#444444] leading-relaxed ${
                readOnly ? "" : "mb-4"
              }`}
            >
              {readOnly
                ? "この原盤にはまだルーツ曲が登録されていません。"
                : activePlateIndex > 0
                  ? `別の原曲から最大${MAX_DISC_GROOVES}曲の系譜をもう1枚編めます（最大3枚組でまとめて共有可能）。`
                  : `原点の楽曲から最大${MAX_DISC_GROOVES}曲の系譜を1枚にまとめます。趣味が広い場合は最大3枚組（計36曲）まで増やせます。`}
            </p>
            {!readOnly ? (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={onOpenAddRoot}
                  className="px-4 py-2.5 bg-[#111111] text-white text-xs font-bold tracking-wider inline-flex items-center gap-2 hover:bg-[#333333]"
                >
                  <Plus className="w-4 h-4" />
                  <span>原点を追加</span>
                </button>
                {activePlateIndex === 0 && disc.nodes.length === 0 ? (
                  <button
                    type="button"
                    onClick={() => {
                      stopPlayback();
                      resetToSample();
                    }}
                    className="px-4 py-2.5 border border-[#111111] bg-white text-[#111111] text-xs font-bold tracking-wider inline-flex items-center gap-2 hover:bg-[#FAFAFA]"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>サンプルを読み込む</span>
                  </button>
                ) : activePlateIndex > 0 ? (
                  <button
                    type="button"
                    onClick={() => setActivePlate(0)}
                    className="px-4 py-2.5 border border-[#111111] bg-white text-[#111111] text-xs font-bold tracking-wider inline-flex items-center gap-2 hover:bg-[#FAFAFA]"
                  >
                    <span>DISC 1 に戻る</span>
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      </div>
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
  const showLinerNote = Boolean(selectedNode.note.trim());

  return (
    <div className="h-full flex flex-col bg-white overflow-y-auto">
      {/* Keep background YouTube playback alive while browsing another track */}
      {backgroundYoutubeNode ? (
        <div className="w-[1px] h-[1px] overflow-hidden opacity-0 pointer-events-none fixed bottom-0 right-0">
          <YouTubePlayerBox
            nodeId={backgroundYoutubeNode.id}
            videoId={backgroundYoutubeNode.sourceId}
          />
        </div>
      ) : null}

      {/* Top Strip: DISC 1..3 Switcher + Quick Track Jumper for Current Plate */}
      <div className="px-3 py-2 border-b border-[#E5E5E5] bg-[#FAFAFA] flex flex-col gap-2 shrink-0">
        <div className="flex items-center justify-between gap-2 empty:hidden">
          <DiscPlateSwitcher readOnly={readOnly} compact={true} />
          {canAddRoot ? (
            <button
              type="button"
              onClick={onOpenAddRoot}
              aria-label={`DISC ${activePlateIndex + 1} に原点を追加`}
              className="h-7 px-2 border border-[#111111]/60 hover:border-[#111111] bg-white text-[#111111] text-[10px] font-bold tracking-wider inline-flex items-center gap-1 shrink-0"
            >
              <Plus className="w-3 h-3 shrink-0" />
              <span>原点</span>
              <span className="font-mono text-[9.5px] opacity-65 tabular-nums">
                {rootCount}/{MAX_ROOT_GROOVES}
              </span>
            </button>
          ) : null}
        </div>

        {/* Horizontal 1-tap Track Strip (01..12) so any track on this DISC is reachable without a giant map */}
        <div
          role="list"
          aria-label={`DISC ${activePlateIndex + 1} の収録曲`}
          className="flex items-center gap-1.5 overflow-x-auto pb-0.5"
        >
          {plateNodes.map((node, idx) => {
            const isCurrent = node.id === selectedNode.id;
            const isNodePlaying = isPlaying && playingNodeId === node.id;
            const safeArt = sanitizeHttpsUrl(node.artworkUrl);
            const num = String(idx + 1).padStart(2, "0");

            return (
              <button
                key={node.id}
                type="button"
                role="listitem"
                onClick={() => selectNode(node.id)}
                aria-label={`${num}: ${node.title} — ${node.artist}`}
                aria-current={isCurrent ? "true" : undefined}
                className={`relative w-10 h-10 shrink-0 overflow-hidden bg-[#111111] transition-colors ${
                  isCurrent
                    ? "border-2 border-[#111111]"
                    : "border border-[#CCCCCC]"
                }`}
              >
                {safeArt ? (
                  <img
                    src={safeArt}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className={`w-full h-full object-cover ${getYoutubeSquareCropClass(safeArt)} ${
                      isCurrent || isNodePlaying
                        ? "grayscale-0"
                        : "grayscale opacity-80"
                    }`.trim()}
                  />
                ) : (
                  <span className="w-full h-full flex items-center justify-center text-white/60">
                    <Disc3 className="w-4 h-4" />
                  </span>
                )}
                <span
                  className={`absolute bottom-0 left-0 px-1 py-[1px] font-mono text-[8px] leading-none tabular-nums ${
                    isCurrent
                      ? "bg-[#111111] text-white font-bold"
                      : "bg-white/90 text-[#111111]"
                  }`}
                >
                  {num}
                </span>
                {node.isRoot ? (
                  <span
                    aria-hidden="true"
                    className="absolute top-0.5 right-0.5 w-1.5 h-1.5 bg-[#111111] border border-white"
                  />
                ) : null}
              </button>
            );
          })}
        </div>
      </div>

      {/* Section 1: Active Track Player & Metadata */}
      <div className="p-3.5 border-b border-[#E5E5E5] bg-white shrink-0">
        {selectedNode.sourceType === "youtube" ? (
          <div>
            <div className="w-full aspect-video border border-[#111111] bg-[#111111] overflow-hidden mb-2.5">
              <YouTubePlayerBox
                nodeId={selectedNode.id}
                videoId={selectedNode.sourceId}
              />
            </div>
            <div className="min-w-0">
              <div className="flex items-center justify-between gap-2">
                <p className="font-mono text-[10px] leading-none text-[#666666] tracking-wider">
                  {selectedNode.year}
                </p>
                {!readOnly ? (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onCutNextFromNode(selectedNode.id)}
                      className="h-7 px-2 border border-[#111111] bg-[#111111] text-white text-[11px] font-bold inline-flex items-center gap-1"
                    >
                      <Plus className="w-3 h-3 shrink-0" />
                      <span>次を繋ぐ</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onEditNode(selectedNode.id)}
                      aria-label={`${selectedNode.title} を編集`}
                      className="w-7 h-7 border border-[#111111] bg-white text-[#111111] inline-flex items-center justify-center"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : null}
              </div>
              <h2 className="text-[15px] font-bold text-[#111111] leading-snug mt-1 break-words">
                {selectedNode.title}
              </h2>
              <p className="text-xs text-[#666666] mt-0.5 truncate">
                {selectedNode.artist}
              </p>
            </div>
          </div>
        ) : (
          <div className="flex gap-3 items-start">
            <TrackArtwork
              src={selectedNode.artworkUrl}
              alt={`${selectedNode.title} — ${selectedNode.artist}`}
              sizeClass="w-22 h-22"
              iconClass="w-8 h-8"
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-1.5">
                <p className="font-mono text-[10px] leading-none text-[#666666] tracking-wider">
                  {selectedNode.year}
                </p>
                {!readOnly ? (
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onCutNextFromNode(selectedNode.id)}
                      className="h-7 px-2 border border-[#111111] bg-[#111111] text-white text-[11px] font-bold inline-flex items-center gap-1"
                    >
                      <Plus className="w-3 h-3 shrink-0" />
                      <span>次を繋ぐ</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onEditNode(selectedNode.id)}
                      aria-label={`${selectedNode.title} を編集`}
                      className="w-7 h-7 border border-[#111111] bg-white text-[#111111] inline-flex items-center justify-center"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : null}
              </div>
              <h2 className="text-[15px] font-bold text-[#111111] leading-snug mt-1 break-words">
                {selectedNode.title}
              </h2>
              <p className="text-xs text-[#666666] mt-0.5 truncate">
                {selectedNode.artist}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-[10px] text-[#666666]">
                {safeExternalUrl ? (
                  <a
                    href={safeExternalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="whitespace-nowrap hover:text-[#111111] hover:underline"
                  >
                    Apple Music ↗
                  </a>
                ) : null}
                <a
                  href={spotifySearchUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="whitespace-nowrap hover:text-[#111111] hover:underline"
                >
                  Spotify ↗
                </a>
                <a
                  href={youtubeHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="whitespace-nowrap hover:text-[#111111] hover:underline"
                >
                  YouTube ↗
                </a>
              </div>
            </div>
          </div>
        )}

        {selectedNode.sourceType === "youtube" ? (
          <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-[10px] text-[#666666]">
            <a
              href={spotifySearchUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="whitespace-nowrap hover:text-[#111111] hover:underline"
            >
              Spotify ↗
            </a>
            <a
              href={youtubeHref}
              target="_blank"
              rel="noopener noreferrer"
              className="whitespace-nowrap hover:text-[#111111] hover:underline"
            >
              YouTube ↗
            </a>
          </div>
        ) : null}

        {/* Transport Row */}
        <div className="mt-3 flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => togglePlay(selectedNode.id)}
            aria-label={isSelectedPlaying ? "一時停止" : "再生"}
            className="w-9 h-9 shrink-0 bg-[#111111] text-white flex items-center justify-center hover:bg-[#333333] transition-colors"
          >
            {isSelectedPlaying ? (
              <Pause className="w-4 h-4" />
            ) : (
              <Play className="w-4 h-4 ml-0.5" />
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

        {selectedNode.sourceType === "itunes" ? (
          <p className="mt-1.5 font-mono text-[9px] text-[#888888] tracking-wide">
            Preview provided courtesy of iTunes.
          </p>
        ) : null}

        {mediaError && isSelectedActiveDeck ? (
          <p className="mt-2 px-2.5 py-1.5 border border-[#111111] bg-[#FAFAFA] text-[11px] text-[#111111] leading-snug">
            {mediaError}
          </p>
        ) : null}
      </div>

      {/* Section 2: Track NOTE */}
      {showLinerNote ? (
        <div className="px-3.5 py-3 border-b border-[#E5E5E5] bg-white shrink-0">
          <h3 className="font-mono text-[10px] font-semibold uppercase tracking-widest text-[#666666] mb-1">
            NOTE
          </h3>
          <p className="text-[13px] leading-relaxed text-[#111111]">
            {selectedNode.note}
          </p>
        </div>
      ) : null}

      {/* Section 3: Local Branching Mini-Map (ORIGIN -> ACTIVE -> NEXT) */}
      <section
        aria-label="前後の繋がりミニマップ"
        className="flex-1 lacquer-grid-bg px-3.5 py-4"
      >
        <div className="flex items-center justify-between gap-2 mb-3">
          <h3 className="font-mono text-[10px] font-semibold uppercase tracking-widest text-[#666666]">
            FLOW
          </h3>
          <span className="font-mono text-[10px] text-[#666666] tabular-nums">
            ORIGIN {incomingItems.length} / NEXT {outgoingItems.length}
          </span>
        </div>

        <div className="flex flex-col items-center">
          {/* Incoming ORIGIN branches */}
          {incomingItems.length > 0 ? (
            <div className="w-full flex flex-col items-center">
              <div
                className={`w-full grid gap-2 ${
                  incomingItems.length === 1 ? "grid-cols-1" : "grid-cols-2"
                }`}
              >
                {incomingItems.map(({ edge, node }) => {
                  const iconId = resolveEdgeIcon(edge);
                  const contextText = edge.note || getEdgeIconLabel(iconId);
                  return (
                    <div
                      key={edge.id}
                      className="flex flex-col items-center min-w-0"
                    >
                      <button
                        type="button"
                        onClick={() => handleJumpToTrack(node, edge, "back")}
                        className="w-full text-left border border-[#111111]/70 hover:border-[#111111] bg-white p-2 flex items-center gap-2 active:scale-[0.99] transition-transform"
                      >
                        <TrackArtwork
                          src={node.artworkUrl}
                          sizeClass="w-10 h-10"
                          lazy={true}
                        />
                        <div className="min-w-0 flex-1">
                          <span className="inline-block font-mono text-[8.5px] font-bold tracking-wider uppercase text-[#666666]">
                            ORIGIN
                          </span>
                          <p className="text-xs font-bold text-[#111111] leading-tight truncate">
                            {node.title}
                          </p>
                          <p className="text-[10px] text-[#666666] truncate mt-0.5">
                            {node.artist}
                          </p>
                        </div>
                      </button>

                      {/* Vertical connector stem + icon badge + edge note */}
                      <span
                        aria-hidden="true"
                        className="w-[1.5px] h-2.5 bg-[#111111]"
                      />
                      {readOnly ? (
                        <div className="max-w-full px-2 py-1 border border-[#111111]/60 bg-white/95 text-[10.5px] text-[#111111] inline-flex items-center gap-1.5">
                          <EdgeIconGlyph
                            icon={iconId}
                            className="w-3 h-3 shrink-0"
                          />
                          <span className="min-w-0 truncate">{contextText}</span>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onEditEdge(edge.id)}
                          aria-label={`繋がりを編集 (${getEdgeIconLabel(iconId)})`}
                          className="max-w-full px-2 py-1 border border-[#111111]/70 hover:border-[#111111] bg-white hover:bg-[#111111] text-[#111111] hover:text-white text-[10.5px] inline-flex items-center gap-1.5 transition-colors"
                        >
                          <EdgeIconGlyph
                            icon={iconId}
                            className="w-3 h-3 shrink-0"
                          />
                          <span className="min-w-0 truncate">{contextText}</span>
                        </button>
                      )}
                      <span
                        aria-hidden="true"
                        className="w-[1.5px] h-2.5 bg-[#111111]"
                      />
                    </div>
                  );
                })}
              </div>

              {/* Merge bar when multiple origins converge */}
              {incomingItems.length > 1 ? (
                <div
                  aria-hidden="true"
                  className="w-1/2 h-[1.5px] bg-[#111111]"
                />
              ) : null}
              <span
                aria-hidden="true"
                className="w-[1.5px] h-2 bg-[#111111]"
              />
              <span
                aria-hidden="true"
                className="w-0 h-0 border-x-[4px] border-x-transparent border-t-[6px] border-t-[#111111]"
              />
            </div>
          ) : (
            <div className="mb-2 px-2 py-0.5 border border-[#111111]/35 bg-white font-mono text-[9.5px] font-bold tracking-widest uppercase text-[#666666]">
              ROOT · 起点
            </div>
          )}

          {/* Center Anchor: Current Track Mini-Node */}
          <div className="w-full max-w-sm border-2 border-[#111111] bg-[#111111] text-white px-2.5 py-2 flex items-center gap-2.5 shadow-[3px_3px_0px_rgba(17,17,17,0.18)]">
            <TrackArtwork
              src={selectedNode.artworkUrl}
              sizeClass="w-9 h-9"
              className="border-white/30"
            />
            <div className="min-w-0 flex-1">
              <p className="font-mono text-[9px] uppercase tracking-widest text-white/65 leading-none">
                NOW FOCUSED
              </p>
              <p className="text-xs font-bold leading-snug truncate mt-0.5">
                {selectedNode.title}
              </p>
              <p className="text-[10px] text-white/75 truncate">
                {selectedNode.artist}
              </p>
            </div>
          </div>

          {/* Outgoing NEXT branches */}
          {outgoingItems.length > 0 ? (
            <div className="w-full flex flex-col items-center">
              <span
                aria-hidden="true"
                className="w-[1.5px] h-3 bg-[#111111]"
              />
              {outgoingItems.length > 1 ? (
                <div
                  aria-hidden="true"
                  className="w-1/2 h-[1.5px] bg-[#111111]"
                />
              ) : null}

              <div
                className={`w-full grid gap-2 ${
                  outgoingItems.length === 1 ? "grid-cols-1" : "grid-cols-2"
                }`}
              >
                {outgoingItems.map(({ edge, node }) => {
                  const iconId = resolveEdgeIcon(edge);
                  const contextText = edge.note || getEdgeIconLabel(iconId);
                  return (
                    <div
                      key={edge.id}
                      className="flex flex-col items-center min-w-0"
                    >
                      <span
                        aria-hidden="true"
                        className="w-[1.5px] h-2.5 bg-[#111111]"
                      />
                      {readOnly ? (
                        <div className="max-w-full px-2 py-1 border border-[#111111]/60 bg-white/95 text-[10.5px] text-[#111111] inline-flex items-center gap-1.5">
                          <EdgeIconGlyph
                            icon={iconId}
                            className="w-3 h-3 shrink-0"
                          />
                          <span className="min-w-0 truncate">{contextText}</span>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onEditEdge(edge.id)}
                          aria-label={`繋がりを編集 (${getEdgeIconLabel(iconId)})`}
                          className="max-w-full px-2 py-1 border border-[#111111]/70 hover:border-[#111111] bg-white hover:bg-[#111111] text-[#111111] hover:text-white text-[10.5px] inline-flex items-center gap-1.5 transition-colors"
                        >
                          <EdgeIconGlyph
                            icon={iconId}
                            className="w-3 h-3 shrink-0"
                          />
                          <span className="min-w-0 truncate">{contextText}</span>
                        </button>
                      )}
                      <span
                        aria-hidden="true"
                        className="w-[1.5px] h-2 bg-[#111111]"
                      />
                      <span
                        aria-hidden="true"
                        className="w-0 h-0 border-x-[4px] border-x-transparent border-t-[6px] border-t-[#111111]"
                      />

                      <button
                        type="button"
                        onClick={() => handleJumpToTrack(node, edge, "forward")}
                        className="w-full text-left border border-[#111111] bg-white hover:bg-[#FAFAFA] p-2 flex items-center gap-2 active:scale-[0.99] transition-transform"
                      >
                        <TrackArtwork
                          src={node.artworkUrl}
                          sizeClass="w-10 h-10"
                          lazy={true}
                        />
                        <div className="min-w-0 flex-1">
                          <span className="inline-block font-mono text-[8.5px] font-bold tracking-wider uppercase text-[#111111]">
                            NEXT
                          </span>
                          <p className="text-xs font-bold text-[#111111] leading-tight truncate">
                            {node.title}
                          </p>
                          <p className="text-[10px] text-[#666666] truncate mt-0.5">
                            {node.artist}
                          </p>
                        </div>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}

          {/* Add Next Track CTA */}
          {!readOnly ? (
            <div className="mt-3 flex flex-col items-center">
              {outgoingItems.length === 0 ? (
                <span
                  aria-hidden="true"
                  className="w-[1.5px] h-3 bg-[#111111]/40 mb-1"
                />
              ) : null}
              <button
                type="button"
                onClick={() => onCutNextFromNode(selectedNode.id)}
                className="px-3.5 py-2 border border-dashed border-[#111111] bg-white hover:bg-[#111111] text-[#111111] hover:text-white text-xs font-bold tracking-wider inline-flex items-center gap-1.5 transition-colors"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span>この曲から次の曲を繋ぐ</span>
              </button>
            </div>
          ) : outgoingItems.length === 0 ? (
            <p className="mt-3 font-mono text-[10px] text-[#777777] tracking-wider uppercase">
              END OF BRANCH
            </p>
          ) : null}
        </div>
      </section>
    </div>
  );
}
