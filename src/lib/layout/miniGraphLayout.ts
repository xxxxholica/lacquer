import type { LacquerEdge, TrackNode } from "@/types/lacquer";

export const MINI_NODE_WIDTH = 136;
export const MINI_NODE_HEIGHT = 44;
export const MINI_ROOT_SLOT_WIDTH = MINI_NODE_WIDTH;
export const MINI_ROOT_SLOT_HEIGHT = MINI_NODE_HEIGHT;

const CONNECT_SLOT_PREFIX = "__lacquer_connect_slot__:";
const CONNECT_EDGE_PREFIX = "__lacquer_connect_edge__:";

const COL_GAP = 20;
const ROW_GAP = 46;
const CANVAS_PAD_X = 20;
const CANVAS_PAD_Y = 24;

export interface MiniGraphNodeLayout {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  layer: number;
  isRoot: boolean;
}

export interface MiniGraphEdgeLayout {
  id: string;
  fromNodeId: string;
  toNodeId: string;
  path: string;
  arrowX: number;
  arrowY: number;
}

export interface MiniGraphRootSlotLayout {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface MiniGraphConnectSlotLayout {
  parentNodeId: string;
  x: number;
  y: number;
  width: number;
  height: number;
  edge: MiniGraphEdgeLayout;
}

export interface MiniGraphLayoutResult {
  nodes: MiniGraphNodeLayout[];
  edges: MiniGraphEdgeLayout[];
  rootSlot: MiniGraphRootSlotLayout | null;
  connectSlots: MiniGraphConnectSlotLayout[];
  width: number;
  height: number;
}

export interface MiniGraphLayoutOptions {
  showRootSlot?: boolean;
  /** Render same-sized "+ 繋ぐ" drop slots directly beneath each listed placed node */
  connectParentIds?: readonly string[];
  nodeWidth?: number;
  nodeHeight?: number;
  rootSlotWidth?: number;
  rootSlotHeight?: number;
  colGap?: number;
  rowGap?: number;
}

/**
 * Pure synchronous top-down layered DAG layout for up to 12 tracks.
 * Supports both compact mobile cards (136x44) and desktop vinyl cards (136x174)
 * with zero async flicker so positions smoothly CSS-transition as tracks change.
 */
export function computeMiniGraphLayout(
  placedNodes: TrackNode[],
  edges: LacquerEdge[],
  options?: MiniGraphLayoutOptions
): MiniGraphLayoutResult {
  const showRootSlot = Boolean(options?.showRootSlot);
  const nodeWidth = options?.nodeWidth ?? MINI_NODE_WIDTH;
  const nodeHeight = options?.nodeHeight ?? MINI_NODE_HEIGHT;
  const rootSlotWidth = options?.rootSlotWidth ?? nodeWidth;
  const rootSlotHeight = options?.rootSlotHeight ?? nodeHeight;
  const colGap = options?.colGap ?? COL_GAP;
  const rowGap = options?.rowGap ?? ROW_GAP;

  if (placedNodes.length === 0) {
    return {
      nodes: [],
      edges: [],
      rootSlot: null,
      connectSlots: [],
      width: 320,
      height: 180,
    };
  }

  const realNodeIdSet = new Set(placedNodes.map((n) => n.id));
  const connectParents: string[] = [];
  if (options?.connectParentIds && options.connectParentIds.length > 0) {
    const seen = new Set<string>();
    for (const parentId of options.connectParentIds) {
      if (realNodeIdSet.has(parentId) && !seen.has(parentId)) {
        seen.add(parentId);
        connectParents.push(parentId);
      }
    }
  }

  const connectSlotNodeIds = connectParents.map(
    (parentId) => `${CONNECT_SLOT_PREFIX}${parentId}`
  );
  const nodeIds = [...placedNodes.map((n) => n.id), ...connectSlotNodeIds];
  const orderIndex = new Map<string, number>(
    nodeIds.map((id, index) => [id, index])
  );

  const validEdges: Array<{ id: string; fromNodeId: string; toNodeId: string }> =
    edges
      .filter(
        (e) =>
          realNodeIdSet.has(e.fromNodeId) &&
          realNodeIdSet.has(e.toNodeId) &&
          e.fromNodeId !== e.toNodeId
      )
      .map((e) => ({
        id: e.id,
        fromNodeId: e.fromNodeId,
        toNodeId: e.toNodeId,
      }));

  for (const parentId of connectParents) {
    validEdges.push({
      id: `${CONNECT_EDGE_PREFIX}${parentId}`,
      fromNodeId: parentId,
      toNodeId: `${CONNECT_SLOT_PREFIX}${parentId}`,
    });
  }

  const parentsMap = new Map<string, string[]>(nodeIds.map((id) => [id, []]));
  const childrenMap = new Map<string, string[]>(nodeIds.map((id) => [id, []]));
  const inDegree = new Map<string, number>(nodeIds.map((id) => [id, 0]));

  for (const edge of validEdges) {
    parentsMap.get(edge.toNodeId)?.push(edge.fromNodeId);
    childrenMap.get(edge.fromNodeId)?.push(edge.toNodeId);
    inDegree.set(edge.toNodeId, (inDegree.get(edge.toNodeId) ?? 0) + 1);
  }

  // Kahn topological pass for longest-path layer assignment
  const layerMap = new Map<string, number>(nodeIds.map((id) => [id, 0]));
  const remaining = new Map(inDegree);
  const queue = nodeIds.filter((id) => (inDegree.get(id) ?? 0) === 0);

  let cursor = 0;
  while (cursor < queue.length) {
    const u = queue[cursor++];
    const uLayer = layerMap.get(u) ?? 0;
    for (const v of childrenMap.get(u) ?? []) {
      layerMap.set(v, Math.max(layerMap.get(v) ?? 0, uLayer + 1));
      const nextDeg = (remaining.get(v) ?? 1) - 1;
      remaining.set(v, nextDeg);
      if (nextDeg === 0) {
        queue.push(v);
      }
    }
  }

  // Group nodes by layer
  let maxLayer = 0;
  const layers = new Map<number, string[]>();
  for (const id of nodeIds) {
    const layer = layerMap.get(id) ?? 0;
    if (layer > maxLayer) maxLayer = layer;
    const bucket = layers.get(layer) ?? [];
    bucket.push(id);
    layers.set(layer, bucket);
  }

  // Order each layer by parent barycenter to minimize edge crossings
  const tempX = new Map<string, number>();
  for (let layer = 0; layer <= maxLayer; layer += 1) {
    const ids = layers.get(layer) ?? [];
    if (layer === 0) {
      ids.sort(
        (a, b) => (orderIndex.get(a) ?? 0) - (orderIndex.get(b) ?? 0)
      );
    } else {
      ids.sort((a, b) => {
        const aParents = parentsMap.get(a) ?? [];
        const bParents = parentsMap.get(b) ?? [];
        const aAvg =
          aParents.length > 0
            ? aParents.reduce((sum, p) => sum + (tempX.get(p) ?? 0), 0) /
              aParents.length
            : (orderIndex.get(a) ?? 0);
        const bAvg =
          bParents.length > 0
            ? bParents.reduce((sum, p) => sum + (tempX.get(p) ?? 0), 0) /
              bParents.length
            : (orderIndex.get(b) ?? 0);
        if (Math.abs(aAvg - bAvg) > 0.01) return aAvg - bAvg;
        return (orderIndex.get(a) ?? 0) - (orderIndex.get(b) ?? 0);
      });
    }

    const rowWidth =
      ids.length * nodeWidth + Math.max(0, ids.length - 1) * colGap;
    const startX = -rowWidth / 2;
    ids.forEach((id, idx) => {
      tempX.set(id, startX + idx * (nodeWidth + colGap) + nodeWidth / 2);
    });
    layers.set(layer, ids);
  }

  // Compute row widths (including optional "+ 原点" slot on layer 0)
  const layer0Count = (layers.get(0) ?? []).length;
  const layer0Width =
    layer0Count * nodeWidth +
    Math.max(0, layer0Count - 1) * colGap +
    (showRootSlot ? (layer0Count > 0 ? colGap : 0) + rootSlotWidth : 0);

  let maxRowWidth = layer0Width;
  for (let layer = 1; layer <= maxLayer; layer += 1) {
    const count = (layers.get(layer) ?? []).length;
    const w = count * nodeWidth + Math.max(0, count - 1) * colGap;
    if (w > maxRowWidth) maxRowWidth = w;
  }

  const totalWidth = Math.max(320, maxRowWidth + CANVAS_PAD_X * 2);
  const centerX = totalWidth / 2;

  const nodeLayoutMap = new Map<string, MiniGraphNodeLayout>();
  const layoutNodes: MiniGraphNodeLayout[] = [];
  let rootSlot: MiniGraphRootSlotLayout | null = null;

  for (let layer = 0; layer <= maxLayer; layer += 1) {
    const ids = layers.get(layer) ?? [];
    const y = CANVAS_PAD_Y + layer * (nodeHeight + rowGap);

    if (layer === 0) {
      const startX = centerX - layer0Width / 2;
      ids.forEach((id, idx) => {
        const x = startX + idx * (nodeWidth + colGap);
        const item: MiniGraphNodeLayout = {
          id,
          x,
          y,
          width: nodeWidth,
          height: nodeHeight,
          layer: 0,
          isRoot: true,
        };
        nodeLayoutMap.set(id, item);
        layoutNodes.push(item);
      });
      if (showRootSlot) {
        rootSlot = {
          x:
            startX +
            ids.length * nodeWidth +
            (ids.length > 0 ? ids.length * colGap : 0),
          y,
          width: rootSlotWidth,
          height: rootSlotHeight,
        };
      }
    } else {
      const rowWidth =
        ids.length * nodeWidth + Math.max(0, ids.length - 1) * colGap;
      const startX = centerX - rowWidth / 2;
      ids.forEach((id, idx) => {
        const x = startX + idx * (nodeWidth + colGap);
        const item: MiniGraphNodeLayout = {
          id,
          x,
          y,
          width: nodeWidth,
          height: nodeHeight,
          layer,
          isRoot: (inDegree.get(id) ?? 0) === 0,
        };
        nodeLayoutMap.set(id, item);
        layoutNodes.push(item);
      });
    }
  }

  // Spread outgoing / incoming attachment points across card bottom/top edges
  const outgoingOrder = new Map<string, string[]>();
  const incomingOrder = new Map<string, string[]>();
  for (const edge of validEdges) {
    const outList = outgoingOrder.get(edge.fromNodeId) ?? [];
    outList.push(edge.id);
    outgoingOrder.set(edge.fromNodeId, outList);

    const inList = incomingOrder.get(edge.toNodeId) ?? [];
    inList.push(edge.id);
    incomingOrder.set(edge.toNodeId, inList);
  }

  for (const [nodeId, edgeIds] of outgoingOrder) {
    edgeIds.sort((aId, bId) => {
      const aEdge = validEdges.find((e) => e.id === aId);
      const bEdge = validEdges.find((e) => e.id === bId);
      const ax = aEdge ? (nodeLayoutMap.get(aEdge.toNodeId)?.x ?? 0) : 0;
      const bx = bEdge ? (nodeLayoutMap.get(bEdge.toNodeId)?.x ?? 0) : 0;
      return ax - bx;
    });
    outgoingOrder.set(nodeId, edgeIds);
  }

  for (const [nodeId, edgeIds] of incomingOrder) {
    edgeIds.sort((aId, bId) => {
      const aEdge = validEdges.find((e) => e.id === aId);
      const bEdge = validEdges.find((e) => e.id === bId);
      const ax = aEdge ? (nodeLayoutMap.get(aEdge.fromNodeId)?.x ?? 0) : 0;
      const bx = bEdge ? (nodeLayoutMap.get(bEdge.fromNodeId)?.x ?? 0) : 0;
      return ax - bx;
    });
    incomingOrder.set(nodeId, edgeIds);
  }

  // Track horizontal corridor lanes per source layer to avoid overlapping lines
  const corridorCounts = new Map<number, number>();
  const layoutEdges: MiniGraphEdgeLayout[] = [];

  for (const edge of validEdges) {
    const from = nodeLayoutMap.get(edge.fromNodeId);
    const to = nodeLayoutMap.get(edge.toNodeId);
    if (!from || !to) continue;

    const outList = outgoingOrder.get(edge.fromNodeId) ?? [edge.id];
    const outIdx = Math.max(0, outList.indexOf(edge.id));
    const outSpread = Math.min(28, (from.width - 28) / Math.max(1, outList.length));
    const startX =
      from.x +
      from.width / 2 +
      (outIdx - (outList.length - 1) / 2) * outSpread;
    const startY = from.y + from.height;

    const inList = incomingOrder.get(edge.toNodeId) ?? [edge.id];
    const inIdx = Math.max(0, inList.indexOf(edge.id));
    const inSpread = Math.min(28, (to.width - 28) / Math.max(1, inList.length));
    const endX =
      to.x + to.width / 2 + (inIdx - (inList.length - 1) / 2) * inSpread;
    const endY = to.y;

    const laneIdx = corridorCounts.get(from.layer) ?? 0;
    corridorCounts.set(from.layer, laneIdx + 1);
    const laneOffset = ((laneIdx % 3) - 1) * 5;

    const isStraight = Math.abs(startX - endX) < 1.5;
    const baseMidY =
      to.layer === from.layer + 1
        ? startY + (endY - startY) * 0.5 + laneOffset
        : startY + rowGap * 0.5 + laneOffset;

    const path = isStraight
      ? `M ${startX} ${startY} L ${endX} ${endY}`
      : `M ${startX} ${startY} L ${startX} ${baseMidY} L ${endX} ${baseMidY} L ${endX} ${endY}`;

    layoutEdges.push({
      id: edge.id,
      fromNodeId: edge.fromNodeId,
      toNodeId: edge.toNodeId,
      path,
      arrowX: endX,
      arrowY: endY,
    });
  }

  const totalHeight =
    CANVAS_PAD_Y * 2 + (maxLayer + 1) * nodeHeight + maxLayer * rowGap;

  const connectEdgeMap = new Map<string, MiniGraphEdgeLayout>();
  for (const edge of layoutEdges) {
    if (edge.id.startsWith(CONNECT_EDGE_PREFIX)) {
      connectEdgeMap.set(edge.id, edge);
    }
  }

  const connectSlots: MiniGraphConnectSlotLayout[] = [];
  for (const parentId of connectParents) {
    const slotNode = nodeLayoutMap.get(`${CONNECT_SLOT_PREFIX}${parentId}`);
    const slotEdge = connectEdgeMap.get(`${CONNECT_EDGE_PREFIX}${parentId}`);
    if (slotNode && slotEdge) {
      connectSlots.push({
        parentNodeId: parentId,
        x: slotNode.x,
        y: slotNode.y,
        width: slotNode.width,
        height: slotNode.height,
        edge: slotEdge,
      });
    }
  }

  return {
    nodes: layoutNodes.filter((n) => !n.id.startsWith(CONNECT_SLOT_PREFIX)),
    edges: layoutEdges.filter((e) => !e.id.startsWith(CONNECT_EDGE_PREFIX)),
    rootSlot,
    connectSlots,
    width: totalWidth,
    height: Math.max(180, totalHeight),
  };
}
