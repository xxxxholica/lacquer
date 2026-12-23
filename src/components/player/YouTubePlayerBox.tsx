"use client";

import { useEffect, useRef } from "react";
import {
  loadYouTubeIframeApi,
  YOUTUBE_ID_REGEX,
  type YTPlayerInstance,
} from "@/lib/youtube";
import { usePlayerStore } from "@/store/usePlayerStore";

interface YouTubePlayerBoxProps {
  nodeId: string;
  videoId: string;
  className?: string;
}

/** 公式 YouTube IFrame API ラッパー。動画終了時は次曲へ自動遷移せず停止する。 */
export function YouTubePlayerBox({
  nodeId,
  videoId,
  className = "",
}: YouTubePlayerBoxProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayerInstance | null>(null);
  const readyRef = useRef(false);
  const loadedVideoRef = useRef<string | null>(null);
  const nodeIdRef = useRef(nodeId);
  const lastSeekSeqRef = useRef(0);

  const isPlayingThis = usePlayerStore(
    (s) => s.isPlaying && s.playingNodeId === nodeId
  );
  const isPlayingRef = useRef(isPlayingThis);
  const seekTarget = usePlayerStore((s) => s.seekTarget);

  useEffect(() => {
    nodeIdRef.current = nodeId;
  }, [nodeId]);

  useEffect(() => {
    isPlayingRef.current = isPlayingThis;
  }, [isPlayingThis]);

  useEffect(() => {
    let cancelled = false;
    const container = hostRef.current;
    if (!container || !YOUTUBE_ID_REGEX.test(videoId)) return;

    const mountTarget = document.createElement("div");
    container.replaceChildren(mountTarget);

    loadYouTubeIframeApi()
      .then((YT) => {
        if (cancelled) return;
        const player = new YT.Player(mountTarget, {
          videoId,
          width: "100%",
          height: "100%",
          playerVars: {
            rel: 0,
            modestbranding: 1,
            playsinline: 1,
            autoplay: isPlayingRef.current ? 1 : 0,
            origin: window.location.origin,
          },
          events: {
            onReady: (event) => {
              if (cancelled) return;
              readyRef.current = true;
              loadedVideoRef.current = videoId;
              const dur = event.target.getDuration();
              if (dur > 0) {
                usePlayerStore.getState().reportProgress(0, dur);
              }
              if (isPlayingRef.current) {
                event.target.playVideo();
              }
            },
            onStateChange: (event) => {
              if (cancelled) return;
              const store = usePlayerStore.getState();
              const activeId = nodeIdRef.current;

              if (event.data === YT.PlayerState.PLAYING) {
                if (store.playingNodeId !== activeId || !store.isPlaying) {
                  store.startNodePlayback(activeId);
                }
                const dur = event.target.getDuration();
                const cur = event.target.getCurrentTime();
                store.reportProgress(cur, dur);
              } else if (event.data === YT.PlayerState.PAUSED) {
                if (store.playingNodeId === activeId && store.isPlaying) {
                  store.pausePlayback();
                }
              } else if (event.data === YT.PlayerState.ENDED) {
                if (store.playingNodeId === activeId) {
                  store.pausePlayback();
                }
              }
            },
            onError: () => {
              if (cancelled) return;
              const store = usePlayerStore.getState();
              store.setPlayingState(false);
              store.setMediaError(
                "YouTube動画の埋め込み再生が制限または非公開のため再生できませんでした。YouTubeリンクから視聴できます。"
              );
            },
          },
        });

        playerRef.current = player;
      })
      .catch(() => {
        if (!cancelled) {
          usePlayerStore
            .getState()
            .setMediaError("YouTube Player APIの読み込みに失敗しました。");
        }
      });

    return () => {
      cancelled = true;
      readyRef.current = false;
      loadedVideoRef.current = null;
      if (playerRef.current) {
        try {
          playerRef.current.destroy();
        } catch {
          // アンマウント時の破棄エラーは無視
        }
        playerRef.current = null;
      }
    };
    // 初回のみプレイヤーを生成し、以降の videoId 変更は loadVideoById で切り替える
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const player = playerRef.current;
    if (!player || !readyRef.current || !YOUTUBE_ID_REGEX.test(videoId)) return;
    if (loadedVideoRef.current === videoId) return;

    loadedVideoRef.current = videoId;
    if (isPlayingThis) {
      player.loadVideoById(videoId);
    } else {
      player.cueVideoById(videoId);
    }
  }, [videoId, isPlayingThis]);

  useEffect(() => {
    const player = playerRef.current;
    if (!player || !readyRef.current) return;
    if (loadedVideoRef.current !== videoId) return;

    if (isPlayingThis) {
      player.playVideo();
    } else {
      const state = player.getPlayerState();
      if (state === 1 || state === 3) {
        player.pauseVideo();
      }
    }
  }, [isPlayingThis, videoId]);

  useEffect(() => {
    const player = playerRef.current;
    if (!player || !readyRef.current || !seekTarget) return;
    if (seekTarget.seq === lastSeekSeqRef.current) return;
    if (usePlayerStore.getState().playingNodeId !== nodeId) return;

    lastSeekSeqRef.current = seekTarget.seq;
    player.seekTo(seekTarget.time, true);
  }, [seekTarget, nodeId]);

  // YouTube IFrame API に進捗通知イベントがないため再生中のみポーリングする
  useEffect(() => {
    if (!isPlayingThis) return;
    const interval = window.setInterval(() => {
      const player = playerRef.current;
      if (!player || !readyRef.current) return;
      const cur = player.getCurrentTime();
      const dur = player.getDuration();
      if (Number.isFinite(dur) && dur > 0) {
        usePlayerStore.getState().reportProgress(cur, dur);
      }
    }, 250);
    return () => window.clearInterval(interval);
  }, [isPlayingThis]);

  return (
    <div
      ref={hostRef}
      className={`relative w-full h-full bg-[#111111] [&>iframe]:absolute [&>iframe]:inset-0 [&>iframe]:block [&>iframe]:w-full [&>iframe]:h-full [&>iframe]:border-0 ${className}`}
      aria-label="YouTube 埋め込みプレイヤー"
    />
  );
}
