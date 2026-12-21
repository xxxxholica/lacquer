import type { DiscPlateIndex, LacquerEdge, TrackNode } from "../types/lacquer";

export const DISC_PLATE_INDICES: readonly DiscPlateIndex[] = [0, 1, 2] as const;

export function resolveNodeDiscIndex(node: {
  discIndex?: number;
}): DiscPlateIndex {
  if (node.discIndex === 1) return 1;
  if (node.discIndex === 2) return 2;
  return 0;
}

export function getNodesForPlate<T extends { discIndex?: number }>(
  nodes: readonly T[],
  plateIndex: DiscPlateIndex
): T[] {
  return nodes.filter((node) => resolveNodeDiscIndex(node) === plateIndex);
}

export function getEdgesForPlate(
  nodes: readonly Pick<TrackNode, "id" | "discIndex">[],
  edges: readonly LacquerEdge[],
  plateIndex: DiscPlateIndex
): LacquerEdge[] {
  const plateNodeIds = new Set(
    nodes
      .filter((node) => resolveNodeDiscIndex(node) === plateIndex)
      .map((node) => node.id)
  );
  return edges.filter(
    (edge) =>
      plateNodeIds.has(edge.fromNodeId) && plateNodeIds.has(edge.toNodeId)
  );
}

/**
 * Return sorted plate indices that have at least one track (always includes 0 if empty).
 */
export function getUsedDiscPlateIndices(
  nodes: readonly Pick<TrackNode, "discIndex">[]
): DiscPlateIndex[] {
  const used = new Set<DiscPlateIndex>();
  for (const node of nodes) {
    used.add(resolveNodeDiscIndex(node));
  }
  if (used.size === 0) return [0];
  return DISC_PLATE_INDICES.filter((idx) => used.has(idx));
}

/**
 * Return plate indices visible in DISC switchers: used plates only in read-only
 * mode, plus the active empty plate while authoring.
 */
export function getVisibleDiscPlateIndices(
  nodes: readonly Pick<TrackNode, "discIndex">[],
  activePlateIndex: DiscPlateIndex,
  readOnly: boolean
): DiscPlateIndex[] {
  const used = getUsedDiscPlateIndices(nodes);
  if (readOnly) return used;
  return DISC_PLATE_INDICES.filter(
    (idx) => used.includes(idx) || idx === activePlateIndex
  );
}

/**
 * Count how many disc plates (1..3) are active in this disc set.
 */
export function getDiscPlateCount(
  nodes: readonly Pick<TrackNode, "discIndex">[]
): number {
  const used = getUsedDiscPlateIndices(nodes);
  const highest = used[used.length - 1] ?? 0;
  return highest + 1;
}

/**
 * Pick the primary origin track for a given plate (for DISC tab labels).
 */
export function getPlateOriginTrack(
  nodes: readonly TrackNode[],
  plateIndex: DiscPlateIndex
): TrackNode | null {
  const plateNodes = getNodesForPlate(nodes, plateIndex);
  if (plateNodes.length === 0) return null;
  return plateNodes.find((node) => node.isRoot) ?? plateNodes[0] ?? null;
}

/**
 * Format compact spine / badge track count label ("08/12" for single disc, "2CD·18" for multi-disc).
 */
export function formatDiscSpineCountLabel(
  nodes: readonly Pick<TrackNode, "discIndex">[],
  maxPerDisc: number
): string {
  const plateCount = getDiscPlateCount(nodes);
  const totalFormatted = String(nodes.length).padStart(2, "0");
  if (plateCount <= 1) {
    return `${totalFormatted}/${maxPerDisc}`;
  }
  return `${plateCount}CD·${totalFormatted}`;
}
