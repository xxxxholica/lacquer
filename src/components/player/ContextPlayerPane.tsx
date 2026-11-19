"use client";

import {
  Play,
  Pause,
  Plus,
  Pencil,
} from "lucide-react";
import { formatTimecode } from "@/lib/playbackActions";
import { sanitizeHttpsUrl } from "@/lib/urlSafety";
import { TrackArtwork } from "@/components/ui/TrackArtwork";
import { UserAvatar } from "@/components/ui/UserAvatar";
import { YouTubePlayerBox } from "@/components/player/YouTubePlayerBox";
import { useDiscStore } from "@/store/useDiscStore";
import { usePlayerStore } from "@/store/usePlayerStore";
import type { LacquerEdge, TrackNode } from "@/types/lacquer";

interface ContextPlayerPaneProps {
  readOnly?: boolean;
  onCutNextFromNode: (parentNodeId: string) => void;
  onEditNode: (nodeId: string) => void;
  onOpenAddRoot: () => void;
  renderDesktopYouTube?: boolean;
}

export function ContextPlayerPane({
  readOnly = false,
  onCutNextFromNode,
  onEditNode,
  onOpenAddRoot,
  renderDesktopYouTube = true,
}: ContextPlayerPaneProps) {
  const disc = useDiscStore((s) => s.disc);
  const selectedNodeId = useDiscStore((s) => s.selectedNodeId);
  const selectNode = useDiscStore((s) => s.selectNode);

  const playingNodeId = usePlayerStore((s) => s.playingNodeId);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const currentTime = usePlayerStore((s) => s.currentTime);
  const duration = usePlayerStore((s) => s.duration);
  const mediaError = usePlayerStore((s) => s.mediaError);
  const togglePlay = usePlayerStore((s) => s.togglePlay);
  const startNodePlayback = usePlayerStore((s) => s.startNodePlayback);
  const requestSeek = usePlayerStore((s) => s.requestSeek);

  const selectedNode =
    disc.nodes.find((n) => n.id === selectedNodeId) ?? disc.nodes[0] ?? null;

  const showOwnerStrip = Boolean(disc.bio?.trim()) || readOnly;

  const ownerStrip = showOwnerStrip ? (
    <div className="px-3.5 sm:px-4 py-2.5 border-b border-[#E5E5E5] bg-[#FAFAFA] flex items-center gap-2.5">
      <UserAvatar
        username={disc.username}
        avatarUrl={disc.avatarUrl}
        sizeClass="w-8 h-8"
        decorative={true}
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="font-mono text-[11px] font-bold text-[#111111] truncate">
            @{disc.username}
          </span>
          {readOnly ? (
            <span className="px-1 py-0.5 border border-[#111111] bg-white font-mono text-[8px] tracking-widest text-[#555555] uppercase shrink-0">
              VIEW
            </span>
          ) : null}
        </div>
        {disc.bio?.trim() ? (
          <p className="text-[11px] text-[#555555] leading-snug line-clamp-2 mt-0.5">
            {disc.bio}
          </p>
        ) : null}
      </div>
    </div>
  ) : null;

  if (!selectedNode) {
    return (
      <aside className="h-full bg-white flex flex-col">
        {ownerStrip}
        <div className="flex-1 flex flex-col justify-center p-6">
          <div className="border border-[#111111] p-5 bg-[#FAFAFA]">
            <p className="text-sm font-bold text-[#111111] mb-2">
              まだ曲がありません
            </p>
            <p
              className={`text-xs text-[#666666] leading-relaxed ${
                readOnly ? "" : "mb-4"
              }`}
            >
              {readOnly
                ? "この原盤にはまだ曲が刻まれていません。"
                : "原点の楽曲を追加すると、ここに試聴プレイヤーと説明・関連楽曲が表示されます。"}
            </p>
            {!readOnly ? (
              <button
                type="button"
                onClick={onOpenAddRoot}
                className="w-full py-2.5 bg-[#111111] text-white text-xs font-bold tracking-wider flex items-center justify-center gap-1.5 hover:bg-[#333333]"
              >
                <Plus className="w-4 h-4" />
                <span>原点を追加</span>
              </button>
            ) : null}
          </div>
        </div>
      </aside>
    );
  }

  const nodeMap = new Map(disc.nodes.map((n) => [n.id, n]));
  const incomingEdges = disc.edges.filter((e) => e.toNodeId === selectedNode.id);
  const outgoingEdges = disc.edges.filter(
    (e) => e.fromNodeId === selectedNode.id
  );
  const hasAnyConnections =
    incomingEdges.length > 0 || outgoingEdges.length > 0;

  const isSelectedPlaying = isPlaying && playingNodeId === selectedNode.id;
  const isSelectedActiveDeck = playingNodeId === selectedNode.id;
  const displayDuration = isSelectedActiveDeck
    ? duration || (selectedNode.sourceType === "itunes" ? 30 : 0)
    : selectedNode.sourceType === "itunes"
      ? 30
      : 0;
  const displayCurrent = isSelectedActiveDeck ? currentTime : 0;

  const isNearEnd =
    isSelectedPlaying &&
    displayDuration > 0 &&
    displayDuration - displayCurrent <= 5 &&
    outgoingEdges.length > 0;

  const connectionItems = [
    ...incomingEdges.map((edge) => ({
      edge,
      node: nodeMap.get(edge.fromNodeId),
      direction: "back" as const,
      badgeText: "ORIGIN",
      isDarkBadge: false,
    })),
    ...outgoingEdges.map((edge, idx) => ({
      edge,
      node: nodeMap.get(edge.toNodeId),
      direction: "forward" as const,
      badgeText: isNearEnd && idx === 0 ? "AUTO" : "NEXT",
      isDarkBadge: true,
    })),
  ];

  const playingNode = disc.nodes.find((n) => n.id === playingNodeId) ?? null;
  const backgroundYoutubeNode =
    renderDesktopYouTube &&
    playingNode?.sourceType === "youtube" &&
    playingNode.id !== selectedNode.id
      ? playingNode
      : null;

  const safeExternalUrl = sanitizeHttpsUrl(selectedNode.externalUrl);
  const spotifySearchUrl = `https://open.spotify.com/search/${encodeURIComponent(
    `${selectedNode.artist} ${selectedNode.title}`
  )}`;
  const youtubeHref =
    sanitizeHttpsUrl(selectedNode.youtubeUrl) ??
    `https://www.youtube.com/results?search_query=${encodeURIComponent(
      `${selectedNode.artist} ${selectedNode.title}`
    )}`;

  const handleJumpWithContext = (
    targetNode: TrackNode,
    edge: LacquerEdge,
    direction: "forward" | "back"
  ) => {
    selectNode(targetNode.id);
    startNodePlayback(targetNode.id, {
      fromTitle:
        direction === "forward" ? selectedNode.title : targetNode.title,
      toTitle: direction === "forward" ? targetNode.title : selectedNode.title,
      note: edge.note,
    });
  };

  const renderCreditsAndLinks = () => (
    <div className="min-w-0 flex-1">
      <div className="h-6 flex items-center justify-between gap-1.5">
        <p className="font-mono text-[10px] leading-none text-[#666666] tracking-wider truncate">
          {selectedNode.year}
        </p>
        {!readOnly ? (
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => onCutNextFromNode(selectedNode.id)}
              aria-label={`${selectedNode.title} から次の曲を繋げる`}
              title="次の曲を繋げる"
              className="w-6 h-6 border border-[#111111] bg-[#111111] text-white hover:bg-[#333333] inline-flex items-center justify-center transition-colors"
            >
              <Plus className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => onEditNode(selectedNode.id)}
              aria-label={`${selectedNode.title} を編集`}
              title="編集"
              className="w-6 h-6 border border-[#111111] bg-white hover:bg-[#111111] hover:text-white inline-flex items-center justify-center transition-colors"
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
      <div className="mt-2 flex flex-wrap items-center gap-x-2 sm:gap-x-2.5 gap-y-1 font-mono text-[10px] text-[#666666]">
        {selectedNode.sourceType === "itunes" && safeExternalUrl ? (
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
  );

  const showLinerNote = Boolean(selectedNode.note.trim());

  return (
    <aside className="h-full bg-white flex flex-col overflow-y-auto">
      {ownerStrip}

      {/* Keep background YouTube node alive while inspecting another track on desktop */}
      {backgroundYoutubeNode ? (
        <div className="w-[1px] h-[1px] overflow-hidden opacity-0 pointer-events-none fixed bottom-0 right-0">
          <YouTubePlayerBox
            nodeId={backgroundYoutubeNode.id}
            videoId={backgroundYoutubeNode.sourceId}
          />
        </div>
      ) : null}

      {/* Section 1: Compact Artwork, Credits, Transport & Edit Controls */}
      <div className="p-3.5 sm:p-4 border-b border-[#E5E5E5]">
        {renderDesktopYouTube && selectedNode.sourceType === "youtube" ? (
          <div>
            <div className="w-full aspect-video border border-[#111111] bg-[#111111] overflow-hidden mb-2.5">
              <YouTubePlayerBox
                nodeId={selectedNode.id}
                videoId={selectedNode.sourceId}
              />
            </div>
            {renderCreditsAndLinks()}
          </div>
        ) : (
          <div className="flex gap-3 sm:gap-3.5 items-start">
            <TrackArtwork
              src={selectedNode.artworkUrl}
              alt={`${selectedNode.title} — ${selectedNode.artist}`}
              sizeClass="w-20 h-20 sm:w-24 sm:h-24"
              iconClass="w-8 h-8"
            />
            {renderCreditsAndLinks()}
          </div>
        )}

        {/* Unboxed Transport Row */}
        <div className="mt-3 flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => togglePlay(selectedNode.id)}
            aria-label={isSelectedPlaying ? "一時停止" : "再生"}
            className="w-8 h-8 shrink-0 bg-[#111111] text-white flex items-center justify-center hover:bg-[#333333] transition-colors"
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

        {mediaError && isSelectedActiveDeck ? (
          <p className="mt-2 px-2.5 py-1.5 border border-[#111111] bg-[#FAFAFA] text-[11px] text-[#111111] leading-snug">
            {mediaError}
          </p>
        ) : null}
      </div>

      {/* Section 2: Track Description */}
      {showLinerNote ? (
        <div className="px-3.5 sm:px-4 py-3 border-b border-[#E5E5E5]">
          <h3 className="font-mono text-[10px] font-semibold uppercase tracking-widest text-[#666666] mb-1.5">
            NOTE
          </h3>
          <p className="text-[13px] leading-relaxed text-[#111111]">
            {selectedNode.note}
          </p>
        </div>
      ) : null}

      {/* Section 3: Connected Tracks (ORIGIN & NEXT) */}
      <div className="p-3.5 sm:p-4 flex-1">
        <h3 className="font-mono text-[10px] font-semibold uppercase tracking-widest text-[#666666] mb-2">
          FLOW
        </h3>
        {!hasAnyConnections ? (
          <div
            aria-hidden="true"
            className="border border-dashed border-[#CCCCCC] bg-[#FAFAFA] px-3 py-2.5 flex items-center gap-2.5"
          >
            <div className="w-11 h-11 border border-dashed border-[#CCCCCC] bg-white shrink-0" />
            <div className="flex-1 h-11" />
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {connectionItems.map(
              ({ edge, node, direction, badgeText, isDarkBadge }) => {
                if (!node) return null;
                return (
                  <button
                    key={edge.id}
                    type="button"
                    onClick={() => handleJumpWithContext(node, edge, direction)}
                    className="text-left border border-[#CCCCCC] hover:border-[#111111] bg-white hover:bg-[#FAFAFA] text-[#111111] px-3 py-2.5 transition-colors group"
                  >
                    <div className="flex items-start gap-2.5">
                      <TrackArtwork
                        src={node.artworkUrl}
                        sizeClass="w-11 h-11"
                        className="mt-0.5"
                        lazy={true}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-[13px] font-bold leading-snug truncate">
                          {node.title}
                        </p>
                        <p className="text-[11px] text-[#666666] leading-tight truncate mt-0.5">
                          {node.artist}
                        </p>
                        {edge.note ? (
                          <p className="mt-1 text-[11px] text-[#333333] leading-snug">
                            {edge.note}
                          </p>
                        ) : null}
                      </div>
                      <span
                        style={{ borderRadius: "5px" }}
                        className={`shrink-0 self-center min-w-[58px] px-2 py-1 border border-[#111111] font-mono text-[10px] font-semibold leading-none tracking-wider uppercase whitespace-nowrap inline-flex items-center justify-center ${
                          isDarkBadge
                            ? "bg-[#111111] text-white"
                            : "bg-white text-[#111111]"
                        }`}
                      >
                        {badgeText}
                      </span>
                    </div>
                  </button>
                );
              }
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
