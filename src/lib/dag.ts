import type { LacquerEdge, TrackNode } from "@/types/lacquer";

type EdgeRef = Pick<LacquerEdge, "fromNodeId" | "toNodeId">;

function canReach(
  edges: EdgeRef[],
  startId: string,
  targetId: string
): boolean {
  if (startId === targetId) return true;

  const adjacency = new Map<string, string[]>();
  for (const edge of edges) {
    const list = adjacency.get(edge.fromNodeId);
    if (list) {
      list.push(edge.toNodeId);
    } else {
      adjacency.set(edge.fromNodeId, [edge.toNodeId]);
    }
  }

  const visited = new Set<string>([startId]);
  const queue: string[] = [startId];

  while (queue.length > 0) {
    const current = queue.shift()!;
    const nexts = adjacency.get(current);
    if (!nexts) continue;
    for (const nextId of nexts) {
      if (nextId === targetId) return true;
      if (!visited.has(nextId)) {
        visited.add(nextId);
        queue.push(nextId);
      }
    }
  }

  return false;
}

// from -> to の追加で循環が生じる必要十分条件は、既存グラフ上で to から from へ到達可能なこと
export function wouldCreateCycle(
  edges: EdgeRef[],
  fromNodeId: string,
  toNodeId: string
): boolean {
  if (fromNodeId === toNodeId) return true;
  return canReach(edges, toNodeId, fromNodeId);
}

export function hasAnyCycle(
  nodes: Pick<TrackNode, "id">[],
  edges: EdgeRef[]
): boolean {
  const nodeIds = new Set(nodes.map((n) => n.id));
  const inDegree = new Map<string, number>();
  const adjacency = new Map<string, string[]>();

  for (const id of nodeIds) {
    inDegree.set(id, 0);
    adjacency.set(id, []);
  }

  for (const edge of edges) {
    if (!nodeIds.has(edge.fromNodeId) || !nodeIds.has(edge.toNodeId)) {
      continue;
    }
    if (edge.fromNodeId === edge.toNodeId) {
      return true;
    }
    adjacency.get(edge.fromNodeId)!.push(edge.toNodeId);
    inDegree.set(edge.toNodeId, (inDegree.get(edge.toNodeId) ?? 0) + 1);
  }

  const queue: string[] = [];
  for (const [id, deg] of inDegree.entries()) {
    if (deg === 0) queue.push(id);
  }

  let visitedCount = 0;
  while (queue.length > 0) {
    const current = queue.shift()!;
    visitedCount += 1;
    for (const nextId of adjacency.get(current) ?? []) {
      const nextDeg = (inDegree.get(nextId) ?? 0) - 1;
      inDegree.set(nextId, nextDeg);
      if (nextDeg === 0) queue.push(nextId);
    }
  }

  return visitedCount !== nodeIds.size;
}

// 単一親ツリーモデルを前提に、既存親エッジを差し替えても自己ループ・重複・循環が起きないか判定する
export function canReparentNode(
  edges: EdgeRef[],
  nodeId: string,
  newParentId: string
):
  | { ok: true }
  | { ok: false; reason: "self" | "already-parent" | "cycle" } {
  if (nodeId === newParentId) {
    return { ok: false, reason: "self" };
  }
  const incoming = edges.filter((e) => e.toNodeId === nodeId);
  if (incoming.length === 1 && incoming[0].fromNodeId === newParentId) {
    return { ok: false, reason: "already-parent" };
  }
  const withoutIncoming = edges.filter((e) => e.toNodeId !== nodeId);
  if (wouldCreateCycle(withoutIncoming, newParentId, nodeId)) {
    return { ok: false, reason: "cycle" };
  }
  return { ok: true };
}

/**
 * ノード削除時に直下の子が孤立しないよう一次親へ繋ぎ直す。
 * 単一親系譜を保ち、合流や循環が発生する場合は橋渡ししない。
 */
export function buildSplicedEdgesForNodeRemoval<T extends EdgeRef>(
  edges: T[],
  removedNodeId: string,
  createBridgeEdge: (fromNodeId: string, toNodeId: string) => T
): T[] {
  const incomingEdges = edges.filter((e) => e.toNodeId === removedNodeId);
  const outgoingEdges = edges.filter((e) => e.fromNodeId === removedNodeId);
  const nextEdges = edges.filter(
    (e) => e.fromNodeId !== removedNodeId && e.toNodeId !== removedNodeId
  );

  const primaryParentId = incomingEdges[0]?.fromNodeId ?? null;
  if (!primaryParentId) {
    return nextEdges;
  }

  for (const outEdge of outgoingEdges) {
    const childId = outEdge.toNodeId;
    if (childId === primaryParentId) continue;
    const childStillHasParent = nextEdges.some((e) => e.toNodeId === childId);
    if (childStillHasParent) continue;
    if (wouldCreateCycle(nextEdges, primaryParentId, childId)) continue;
    nextEdges.push(createBridgeEdge(primaryParentId, childId));
  }

  return nextEdges;
}

// 親削除で非ルート曲が孤立するのを防ぐため、入次数 0 のノードを原点へ昇格させる
export function normalizeOrphanRoots(
  nodes: TrackNode[],
  edges: LacquerEdge[]
): TrackNode[] {
  const incomingCounts = new Map<string, number>();
  for (const edge of edges) {
    incomingCounts.set(
      edge.toNodeId,
      (incomingCounts.get(edge.toNodeId) ?? 0) + 1
    );
  }

  return nodes.map((node) => {
    const hasIncoming = (incomingCounts.get(node.id) ?? 0) > 0;
    if (!hasIncoming && !node.isRoot) {
      return { ...node, isRoot: true };
    }
    return node;
  });
}
