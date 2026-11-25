"use client";

import { useEffect, useRef, useState } from "react";
import { advanceToNextBranch } from "@/lib/playbackActions";
import { isValidItunesTrackId, sanitizeHttpsUrl } from "@/lib/urlSafety";
import { useDiscStore } from "@/store/useDiscStore";
import { usePlayerStore } from "@/store/usePlayerStore";

// Session-only cache of dynamically fetched preview URLs (never persisted to localStorage).
const sessionPreviewCache = new Map<string, string>();

const UNSUPPORTED_PREVIEW_MESSAGE =
  "このトラックはiTunesの30秒試聴音源が提供されていません。外部リンクから再生できます。";
const FETCH_FAILED_MESSAGE =
  "プレビュー音源の取得に失敗しました。時間をおいて再度お試しください。";
const AUTOPLAY_BLOCKED_MESSAGE =
  "ブラウザの自動再生ポリシーにより停止しました。再生ボタンを押して試聴を開始してください。";

/**
 * Headless HTML5 Audio engine for iTunes 30-second preview tracks.
 * Keeps playback cleanly decoupled from React Flow layout renders.
 */
export function AudioDeckEngine() {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const loadedNodeIdRef = useRef<string | null>(null);
  const loadedPreviewUrlRef = useRef<string | null>(null);
  const lastSeekSeqRef = useRef<number>(0);
  const retriedTrackIdsRef = useRef<Set<string>>(new Set());
  const forceLookupNodeIdRef = useRef<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);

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
      forceLookupNodeIdRef.current = null;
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
      forceLookupNodeIdRef.current = null;
      return;
    }

    const forceLookup = forceLookupNodeIdRef.current === playingNode.id;
    const resolvedPreviewUrl = forceLookup
      ? undefined
      : sessionPreviewCache.get(playingNode.sourceId) ??
        sanitizeHttpsUrl(playingNode.previewUrl);

    if (resolvedPreviewUrl) {
      const sourceChanged =
        loadedNodeIdRef.current !== playingNode.id ||
        loadedPreviewUrlRef.current !== resolvedPreviewUrl;

      if (sourceChanged) {
        loadedNodeIdRef.current = playingNode.id;
        loadedPreviewUrlRef.current = resolvedPreviewUrl;
        audio.src = resolvedPreviewUrl;
        audio.currentTime = 0;
        audio.load();
      }

      if (isPlaying) {
        const playPromise = audio.play();
        if (playPromise !== undefined) {
          playPromise.catch(() => {
            setPlayingState(false);
            setMediaError(AUTOPLAY_BLOCKED_MESSAGE);
          });
        }
      } else {
        audio.pause();
      }
      return;
    }

    if (!isPlaying) {
      if (loadedNodeIdRef.current !== null && loadedNodeIdRef.current !== playingNode.id) {
        audio.pause();
        audio.removeAttribute("src");
        audio.load();
        loadedNodeIdRef.current = null;
        loadedPreviewUrlRef.current = null;
      }
      return;
    }

    if (loadedNodeIdRef.current !== playingNode.id || forceLookup) {
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
      loadedNodeIdRef.current = playingNode.id;
      loadedPreviewUrlRef.current = null;
    }

    if (!isValidItunesTrackId(playingNode.sourceId)) {
      forceLookupNodeIdRef.current = null;
      setMediaError(UNSUPPORTED_PREVIEW_MESSAGE);
      setPlayingState(false);
      return;
    }

    let cancelled = false;
    const controller = new AbortController();
    const targetNodeId = playingNode.id;
    const targetSourceId = playingNode.sourceId;

    void (async () => {
      try {
        const res = await fetch(
          `/api/itunes?id=${encodeURIComponent(targetSourceId)}`,
          { signal: controller.signal }
        );

        if (cancelled) return;

        if (!res.ok) {
          forceLookupNodeIdRef.current = null;
          setMediaError(
            res.status === 404
              ? UNSUPPORTED_PREVIEW_MESSAGE
              : FETCH_FAILED_MESSAGE
          );
          setPlayingState(false);
          return;
        }

        const data = (await res.json()) as { previewUrl?: string };
        const freshUrl = sanitizeHttpsUrl(data.previewUrl);

        if (cancelled) return;

        if (!freshUrl) {
          forceLookupNodeIdRef.current = null;
          setMediaError(UNSUPPORTED_PREVIEW_MESSAGE);
          setPlayingState(false);
          return;
        }

        sessionPreviewCache.set(targetSourceId, freshUrl);
        forceLookupNodeIdRef.current = null;

        const state = usePlayerStore.getState();
        if (state.playingNodeId !== targetNodeId || !state.isPlaying) {
          return;
        }

        loadedNodeIdRef.current = targetNodeId;
        loadedPreviewUrlRef.current = freshUrl;
        audio.src = freshUrl;
        audio.currentTime = 0;
        audio.load();

        const playPromise = audio.play();
        if (playPromise !== undefined) {
          playPromise.catch(() => {
            setPlayingState(false);
            setMediaError(AUTOPLAY_BLOCKED_MESSAGE);
          });
        }
      } catch {
        if (cancelled || controller.signal.aborted) return;
        forceLookupNodeIdRef.current = null;
        setPlayingState(false);
        setMediaError(FETCH_FAILED_MESSAGE);
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [playingNode, isPlaying, retryTick, setMediaError, setPlayingState]);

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
        const activeId = usePlayerStore.getState().playingNodeId;
        const activeNode = useDiscStore
          .getState()
          .disc.nodes.find((n) => n.id === activeId);

        if (
          activeNode &&
          activeNode.sourceType === "itunes" &&
          isValidItunesTrackId(activeNode.sourceId) &&
          !retriedTrackIdsRef.current.has(activeNode.sourceId)
        ) {
          retriedTrackIdsRef.current.add(activeNode.sourceId);
          sessionPreviewCache.delete(activeNode.sourceId);
          loadedPreviewUrlRef.current = null;
          forceLookupNodeIdRef.current = activeNode.id;
          setRetryTick((t) => t + 1);
          return;
        }

        setPlayingState(false);
        setMediaError("プレビュー音源の読み込みに失敗しました。");
      }}
    />
  );
}
