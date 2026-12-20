import { resolveEdgeIcon } from "@/lib/edgeIcon";
import { useDiscStore } from "@/store/useDiscStore";
import { usePlayerStore } from "@/store/usePlayerStore";

/**
 * Advance playback to the first outgoing context branch when a track finishes.
 * If the current node is a leaf (no children), pauses playback.
 */
export function advanceToNextBranch(finishedNodeId: string): void {
  const { disc, selectNode } = useDiscStore.getState();
  const { startNodePlayback, pausePlayback } = usePlayerStore.getState();

  const outgoing = disc.edges.filter((e) => e.fromNodeId === finishedNodeId);
  if (outgoing.length === 0) {
    pausePlayback();
    return;
  }

  const nextEdge = outgoing[0];
  const fromNode = disc.nodes.find((n) => n.id === finishedNodeId);
  const toNode = disc.nodes.find((n) => n.id === nextEdge.toNodeId);

  if (!toNode) {
    pausePlayback();
    return;
  }

  selectNode(toNode.id);
  startNodePlayback(toNode.id, {
    fromTitle: fromNode?.title ?? "ORIGIN",
    toTitle: toNode.title,
    icon: resolveEdgeIcon(nextEdge),
    note: nextEdge.note,
  });
}

export function formatTimecode(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "00:00";
  const whole = Math.floor(seconds);
  const mins = Math.floor(whole / 60);
  const secs = whole % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}
