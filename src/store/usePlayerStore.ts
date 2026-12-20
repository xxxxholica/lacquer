import { create } from "zustand";
import type { EdgeIconId } from "@/lib/edgeIcon";

interface TransitionOverlayState {
  fromTitle: string;
  toTitle: string;
  icon?: EdgeIconId;
  note: string;
}

interface PlayerStoreState {
  playingNodeId: string | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  seekTarget: { time: number; seq: number } | null;
  mediaError: string | null;
  transitionOverlay: TransitionOverlayState | null;

  startNodePlayback: (
    nodeId: string,
    transition?: TransitionOverlayState
  ) => void;
  togglePlay: (targetNodeId: string) => void;
  pausePlayback: () => void;
  stopPlayback: () => void;
  setPlayingState: (isPlaying: boolean) => void;
  reportProgress: (currentTime: number, duration: number) => void;
  requestSeek: (time: number) => void;
  setMediaError: (message: string | null) => void;
  dismissTransitionOverlay: () => void;
}

let seekSeq = 0;

export const usePlayerStore = create<PlayerStoreState>((set, get) => ({
  playingNodeId: null,
  isPlaying: false,
  currentTime: 0,
  duration: 0,
  seekTarget: null,
  mediaError: null,
  transitionOverlay: null,

  startNodePlayback: (nodeId, transition) => {
    set({
      playingNodeId: nodeId,
      isPlaying: true,
      currentTime: 0,
      duration: 0,
      seekTarget: null,
      mediaError: null,
      transitionOverlay: transition ?? null,
    });
  },

  togglePlay: (targetNodeId) => {
    const { playingNodeId, isPlaying } = get();
    if (playingNodeId === targetNodeId) {
      set({ isPlaying: !isPlaying, mediaError: null });
      return;
    }
    set({
      playingNodeId: targetNodeId,
      isPlaying: true,
      currentTime: 0,
      duration: 0,
      seekTarget: null,
      mediaError: null,
    });
  },

  pausePlayback: () => set({ isPlaying: false }),

  stopPlayback: () =>
    set({
      playingNodeId: null,
      isPlaying: false,
      currentTime: 0,
      duration: 0,
      seekTarget: null,
      mediaError: null,
    }),

  setPlayingState: (isPlaying) => set({ isPlaying }),

  reportProgress: (currentTime, duration) =>
    set({
      currentTime: Number.isFinite(currentTime) ? currentTime : 0,
      duration: Number.isFinite(duration) ? duration : 0,
    }),

  requestSeek: (time) => {
    seekSeq += 1;
    set({
      currentTime: time,
      seekTarget: { time, seq: seekSeq },
    });
  },

  setMediaError: (message) => set({ mediaError: message }),

  dismissTransitionOverlay: () => set({ transitionOverlay: null }),
}));
