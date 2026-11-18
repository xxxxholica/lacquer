"use client";

import { useEffect, useRef } from "react";
import { advanceToNextBranch } from "@/lib/playbackActions";
import { sanitizeHttpsUrl } from "@/lib/urlSafety";
import { useDiscStore } from "@/store/useDiscStore";
import { usePlayerStore } from "@/store/usePlayerStore";

/**
 * Headless HTML5 Audio engine for iTunes 30-second preview tracks.
 * Keeps playback cleanly decoupled from React Flow layout renders.
 */
export function AudioDeckEngine() {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const loadedNodeIdRef = useRef<string | null>(null);
  const loadedPreviewUrlRef = useRef<string | null>(null);
  const lastSeekSeqRef = useRef<number>(0);

  const nodes = useDiscStore((s) => s.disc.nodes);
  const playingNodeId = usePlayerStore((s) => s.playingNodeId);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const seekTarget = usePlayerStore((s) => s.seekTarget);

  const reportProgress = usePlayerStore((s) => s.reportProgress);
  const setPlayingState = usePlayerStore((s) => s.setPlayingState);
  const setMediaError = usePlayerStore((s) => s.setMediaError);
  const stopPlayback = usePlayerStore((s) => s.stopPlayback);

  const playingNode = nodes.find((n) => n.id === playingNodeId) ?? null;

  // Stop playback if the playing node was removed from the disc
  useEffect(() => {
    if (playingNodeId && !playingNode) {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.removeAttribute("src");
        audioRef.current.load();
      }
      loadedNodeIdRef.current = null;
      loadedPreviewUrlRef.current = null;
      stopPlayback();
    }
  }, [playingNodeId, playingNode, stopPlayback]);

  // Synchronize HTML5 <audio> element with active iTunes node
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    if (!playingNode || playingNode.sourceType !== "itunes") {
      if (loadedNodeIdRef.current !== null) {
        audio.pause();
        audio.removeAttribute("src");
        audio.load();
        loadedNodeIdRef.current = null;
        loadedPreviewUrlRef.current = null;
      }
      return;
    }

    const safePreviewUrl = sanitizeHttpsUrl(playingNode.previewUrl);

    if (!safePreviewUrl) {
      audio.pause();
      loadedNodeIdRef.current = playingNode.id;
      loadedPreviewUrlRef.current = null;
      setMediaError(
        "このトラックはiTunesの30秒試聴音源が提供されていません。外部リンクから再生できます。"
      );
      setPlayingState(false);
      return;
    }

    const sourceChanged =
      loadedNodeIdRef.current !== playingNode.id ||
      loadedPreviewUrlRef.current !== safePreviewUrl;

    if (sourceChanged) {
      loadedNodeIdRef.current = playingNode.id;
      loadedPreviewUrlRef.current = safePreviewUrl;
      audio.src = safePreviewUrl;
      audio.currentTime = 0;
      audio.load();
    }

    if (isPlaying) {
      const playPromise = audio.play();
      if (playPromise !== undefined) {
        playPromise.catch(() => {
          setPlayingState(false);
          setMediaError(
            "ブラウザの自動再生ポリシーにより停止しました。再生ボタンを押して試聴を開始してください。"
          );
        });
      }
    } else {
      audio.pause();
    }
  }, [playingNode, isPlaying, setMediaError, setPlayingState]);

  // Handle explicit scrub seek requests
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !seekTarget || seekTarget.seq === lastSeekSeqRef.current) {
      return;
    }
    if (!playingNode || playingNode.sourceType !== "itunes") {
      return;
    }
    lastSeekSeqRef.current = seekTarget.seq;
    if (Number.isFinite(audio.duration) && audio.duration > 0) {
      audio.currentTime = Math.max(
        0,
        Math.min(seekTarget.time, audio.duration)
      );
    }
  }, [seekTarget, playingNode]);

  return (
    <audio
      ref={audioRef}
      preload="auto"
      onLoadedMetadata={(e) => {
        const el = e.currentTarget;
        reportProgress(el.currentTime, el.duration || 30);
      }}
      onTimeUpdate={(e) => {
        const el = e.currentTarget;
        reportProgress(el.currentTime, el.duration || 30);
      }}
      onEnded={() => {
        const currentId = usePlayerStore.getState().playingNodeId;
        if (currentId) {
          advanceToNextBranch(currentId);
        }
      }}
      onError={() => {
        if (!loadedPreviewUrlRef.current) return;
        setPlayingState(false);
        setMediaError("プレビュー音源の読み込みに失敗しました。");
      }}
    />
  );
}
