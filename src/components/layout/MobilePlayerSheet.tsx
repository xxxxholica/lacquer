"use client";

import { Drawer } from "vaul";
import { Play, Pause, ChevronUp } from "lucide-react";
import { ContextPlayerPane } from "@/components/player/ContextPlayerPane";
import { TrackArtwork } from "@/components/ui/TrackArtwork";
import { YouTubePlayerBox } from "@/components/player/YouTubePlayerBox";
import { useDiscStore } from "@/store/useDiscStore";
import { usePlayerStore } from "@/store/usePlayerStore";

interface MobilePlayerSheetProps {
  readOnly?: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCutNextFromNode: (parentNodeId: string) => void;
  onEditNode: (nodeId: string) => void;
  onOpenAddRoot: () => void;
}

export function MobilePlayerSheet({
  readOnly = false,
  open,
  onOpenChange,
  onCutNextFromNode,
  onEditNode,
  onOpenAddRoot,
}: MobilePlayerSheetProps) {
  const nodes = useDiscStore((s) => s.disc.nodes);
  const selectedNodeId = useDiscStore((s) => s.selectedNodeId);

  const playingNodeId = usePlayerStore((s) => s.playingNodeId);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const currentTime = usePlayerStore((s) => s.currentTime);
  const duration = usePlayerStore((s) => s.duration);
  const togglePlay = usePlayerStore((s) => s.togglePlay);

  const selectedNode =
    nodes.find((n) => n.id === selectedNodeId) ?? nodes[0] ?? null;
  const playingNode = nodes.find((n) => n.id === playingNodeId) ?? null;

  const activeBarNode = playingNode ?? selectedNode;
  const isBarPlaying = Boolean(
    activeBarNode && isPlaying && playingNodeId === activeBarNode.id
  );
  const progressPct =
    activeBarNode && playingNodeId === activeBarNode.id && duration > 0
      ? Math.min(100, (currentTime / duration) * 100)
      : 0;

  // Keep a single persistent mobile YouTube player outside Drawer.Portal so
  // collapsing the bottom sheet never unmounts the video or stops audio.
  const activeYoutubeNode =
    playingNode?.sourceType === "youtube"
      ? playingNode
      : selectedNode?.sourceType === "youtube"
        ? selectedNode
        : null;

  return (
    <>
      {activeYoutubeNode ? (
        <div
          className={`fixed bottom-[64px] right-3 z-30 border-2 border-[#111111] shadow-[3px_3px_0px_#111111] bg-[#111111] overflow-hidden transition-all ${
            (isPlaying && playingNodeId === activeYoutubeNode.id) || open
              ? "w-44 aspect-video"
              : "w-32 aspect-video"
          }`}
        >
          <YouTubePlayerBox
            nodeId={activeYoutubeNode.id}
            videoId={activeYoutubeNode.sourceId}
          />
        </div>
      ) : null}

      {/* Persistent Mobile Mini-Player Bar */}
      <div className="fixed bottom-0 left-0 right-0 z-30 bg-white border-t border-[#111111] h-14 flex flex-col">
        <div className="h-[2px] w-full bg-[#E5E5E5]">
          <div
            className="h-full bg-[#111111] transition-[width] duration-200"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <div className="flex-1 px-3 flex items-center justify-between gap-2.5 min-w-0">
          {activeBarNode ? (
            <>
              <button
                type="button"
                onClick={() => onOpenChange(true)}
                className="flex items-center gap-2.5 flex-1 min-w-0 text-left"
              >
                <TrackArtwork
                  src={activeBarNode.artworkUrl}
                  sizeClass="w-9 h-9"
                  imgClassName={isBarPlaying ? "grayscale-0" : "grayscale"}
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-[#111111] truncate">
                    {activeBarNode.title}
                  </p>
                  <p className="text-[10px] text-[#666666] truncate">
                    {activeBarNode.artist} ({activeBarNode.year})
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => togglePlay(activeBarNode.id)}
                aria-label={isBarPlaying ? "一時停止" : "再生"}
                className="w-9 h-9 bg-[#111111] text-white flex items-center justify-center shrink-0"
              >
                {isBarPlaying ? (
                  <Pause className="w-4 h-4" />
                ) : (
                  <Play className="w-4 h-4 ml-0.5" />
                )}
              </button>

              <button
                type="button"
                onClick={() => onOpenChange(true)}
                aria-label="プレイヤーを開く"
                className="w-9 h-9 border border-[#111111] bg-white inline-flex items-center justify-center shrink-0"
              >
                <ChevronUp className="w-4 h-4" />
              </button>
            </>
          ) : readOnly ? (
            <p className="text-xs font-mono text-[#666666] truncate">
              まだ楽曲が刻まれていません
            </p>
          ) : (
            <button
              type="button"
              onClick={onOpenAddRoot}
              className="w-full py-2 bg-[#111111] text-white text-xs font-bold tracking-wider"
            >
              + 原点を追加
            </button>
          )}
        </div>
      </div>

      {/* Vaul Bottom Sheet */}
      <Drawer.Root open={open} onOpenChange={onOpenChange}>
        <Drawer.Portal>
          <Drawer.Overlay className="fixed inset-0 bg-[#111111]/55 z-40" />
          <Drawer.Content className="fixed bottom-0 left-0 right-0 z-50 bg-white border-t-2 border-[#111111] max-h-[86dvh] flex flex-col outline-none">
            <Drawer.Title className="sr-only">
              プレイヤーと説明・関連楽曲
            </Drawer.Title>
            <div className="bg-white pt-2 pb-0.5 flex items-center justify-center shrink-0">
              <button
                type="button"
                onClick={() => onOpenChange(false)}
                aria-label="プレイヤーシートを閉じる"
                className="py-1.5 px-6 flex items-center justify-center cursor-pointer"
              >
                <span
                  aria-hidden="true"
                  className="block w-9 h-1 bg-[#111111]/35"
                />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto min-h-0">
              <ContextPlayerPane
                readOnly={readOnly}
                onCutNextFromNode={(id) => {
                  onOpenChange(false);
                  onCutNextFromNode(id);
                }}
                onEditNode={(id) => {
                  onOpenChange(false);
                  onEditNode(id);
                }}
                onOpenAddRoot={() => {
                  onOpenChange(false);
                  onOpenAddRoot();
                }}
                renderDesktopYouTube={false}
              />
            </div>
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
    </>
  );
}
