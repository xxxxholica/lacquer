import type { LacquerEdge, TrackNode } from "@/types/lacquer";

const MINI_NODE_WIDTH = 136;
const MINI_NODE_HEIGHT = 44;

const CONNECT_SLOT_PREFIX = "__lacquer_connect_slot__:";
const CONNECT_EDGE_PREFIX = "__lacquer_connect_edge__:";

const COL_GAP = 20;
const ROW_GAP = 46;
const CANVAS_PAD_X = 12;
const CANVAS_PAD_Y = 20;
const CORRIDOR_TOP_CLEARANCE = 10;
const CORRIDOR_BOTTOM_CLEARANCE = 14;
const CORRIDOR_LANE_PITCH = 12;
const STRAIGHT_EPSILON = 1.5;
const INTERVAL_EPSILON = 1.0;

interface ParentBusGroup {
  parentId: string;
  startX: number;
  childXs: number[];
  minX: number;
  maxX: number;
  hasHorizontal: boolean;
}

/**
 * Assign non-crossing horizontal corridor lanes to parent bus groups between
 * adjacent layers. For any monotone single-parent tree, the vertical-stem and
 * drop-line avoidance constraints form a DAG, guaranteeing zero edge crossings
 * and zero overlapping horizontal segments without widening the layout.
 */
function assignCorridorLanes(groups: ParentBusGroup[]): {
  laneByParent: Map<string, number>;
  laneCount: number;
} {
  const horizontalGroups = groups.filter((g) => g.hasHorizontal);
  const laneByParent = new Map<string, number>();

  if (horizontalGroups.length === 0) {
    return { laneByParent, laneCount: 0 };
  }
  if (horizontalGroups.length === 1) {
    laneByParent.set(horizontalGroups[0].parentId, 0);
    return { laneByParent, laneCount: 1 };
  }

  const adj = new Map<string, Set<string>>(
    horizontalGroups.map((g) => [g.parentId, new Set<string>()])
  );
  const inDeg = new Map<string, number>(
    horizontalGroups.map((g) => [g.parentId, 0])
  );

  const addOrder = (aboveId: string, belowId: string) => {
    if (aboveId === belowId) return;
    const set = adj.get(aboveId);
    if (!set || set.has(belowId)) return;
    set.add(belowId);
    inDeg.set(belowId, (inDeg.get(belowId) ?? 0) + 1);
  };

  for (let i = 0; i < horizontalGroups.length; i += 1) {
    for (let j = i + 1; j < horizontalGroups.length; j += 1) {
      const a = horizontalGroups[i];
      const b = horizontalGroups[j];

      const aStemInB =
        a.startX >= b.minX - INTERVAL_EPSILON &&
        a.startX <= b.maxX + INTERVAL_EPSILON;
      const bStemInA =
        b.startX >= a.minX - INTERVAL_EPSILON &&
        b.startX <= a.maxX + INTERVAL_EPSILON;

      const bDropInA = b.childXs.some(
        (cx) =>
          cx >= a.minX - INTERVAL_EPSILON && cx <= a.maxX + INTERVAL_EPSILON
      );
      const aDropInB = a.childXs.some(
        (cx) =>
          cx >= b.minX - INTERVAL_EPSILON && cx <= b.maxX + INTERVAL_EPSILON
      );

      const aAboveB = aStemInB || bDropInA;
      const bAboveA = bStemInA || aDropInB;

      if (aAboveB && !bAboveA) {
        addOrder(a.parentId, b.parentId);
      } else if (bAboveA && !aAboveB) {
        addOrder(b.parentId, a.parentId);
      } else {
        // Fallback for legacy multi-parent DAGs where two horizontal spans overlap
        const spansOverlap =
          Math.max(a.minX, b.minX) <=
          Math.min(a.maxX, b.maxX) + INTERVAL_EPSILON;
        if (spansOverlap) {
          if (a.startX <= b.startX) {
            addOrder(a.parentId, b.parentId);
          } else {
            addOrder(b.parentId, a.parentId);
          }
        }
      }
    }
  }

  // Kahn longest-path topological lane assignment
  const queue: string[] = [];
  for (const g of horizontalGroups) {
    if ((inDeg.get(g.parentId) ?? 0) === 0) {
      queue.push(g.parentId);
      laneByParent.set(g.parentId, 0);
    }
  }

  let cursor = 0;
  let maxLane = 0;
  while (cursor < queue.length) {
    const u = queue[cursor++];
    const uLane = laneByParent.get(u) ?? 0;
    if (uLane > maxLane) maxLane = uLane;
    for (const v of adj.get(u) ?? []) {
      const nextLane = Math.max(laneByParent.get(v) ?? 0, uLane + 1);
      laneByParent.set(v, nextLane);
      const nextDeg = (inDeg.get(v) ?? 1) - 1;
      inDeg.set(v, nextDeg);
      if (nextDeg === 0) {
        queue.push(v);
      }
    }
  }

  // Safety fallback if a legacy multi-parent DAG creates a constraint cycle
  for (const g of horizontalGroups) {
    if (!laneByParent.has(g.parentId)) {
      maxLane += 1;
      laneByParent.set(g.parentId, maxLane);
    } else {
      const assigned = laneByParent.get(g.parentId) ?? 0;
      if (assigned > maxLane) maxLane = assigned;
    }
  }

  return { laneByParent, laneCount: maxLane + 1 };
}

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
  padX?: number;
  padY?: number;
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
  const padX = options?.padX ?? CANVAS_PAD_X;
  const padY = options?.padY ?? CANVAS_PAD_Y;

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

  const totalWidth = maxRowWidth + padX * 2;
  const centerX = totalWidth / 2;

  const nodeLayoutMap = new Map<string, MiniGraphNodeLayout>();
  const layoutNodes: MiniGraphNodeLayout[] = [];
  let rootSlot: MiniGraphRootSlotLayout | null = null;

  // Assign X coordinates first (Y coordinates depend on dynamic corridor lane counts)
  for (let layer = 0; layer <= maxLayer; layer += 1) {
    const ids = layers.get(layer) ?? [];

    if (layer === 0) {
      const startX = centerX - layer0Width / 2;
      ids.forEach((id, idx) => {
        const x = startX + idx * (nodeWidth + colGap);
        const item: MiniGraphNodeLayout = {
          id,
          x,
          y: padY,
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
          y: padY,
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
          y: padY,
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

  // Spread incoming arrows only for legacy multi-parent nodes; single-parent
  // trees always connect cleanly to the top center of each card.
  const incomingOrder = new Map<string, string[]>();
  for (const edge of validEdges) {
    const inList = incomingOrder.get(edge.toNodeId) ?? [];
    inList.push(edge.id);
    incomingOrder.set(edge.toNodeId, inList);
  }

  for (const [nodeId, edgeIds] of incomingOrder) {
    if (edgeIds.length <= 1) continue;
    edgeIds.sort((aId, bId) => {
      const aEdge = validEdges.find((e) => e.id === aId);
      const bEdge = validEdges.find((e) => e.id === bId);
      const ax = aEdge ? (nodeLayoutMap.get(aEdge.fromNodeId)?.x ?? 0) : 0;
      const bx = bEdge ? (nodeLayoutMap.get(bEdge.fromNodeId)?.x ?? 0) : 0;
      return ax - bx;
    });
    incomingOrder.set(nodeId, edgeIds);
  }

  const getEdgeEndX = (edge: { id: string; toNodeId: string }): number => {
    const to = nodeLayoutMap.get(edge.toNodeId);
    if (!to) return 0;
    const inList = incomingOrder.get(edge.toNodeId) ?? [edge.id];
    if (inList.length <= 1) {
      return to.x + to.width / 2;
    }
    const inIdx = Math.max(0, inList.indexOf(edge.id));
    const inSpread = Math.min(28, (to.width - 28) / inList.length);
    return to.x + to.width / 2 + (inIdx - (inList.length - 1) / 2) * inSpread;
  };

  // Group adjacent-layer edges by parent so sibling branches share a clean
  // central trunk and distinct parents receive non-crossing corridor lanes.
  const groupsByLayer = new Map<number, Map<string, ParentBusGroup>>();
  for (const edge of validEdges) {
    const from = nodeLayoutMap.get(edge.fromNodeId);
    const to = nodeLayoutMap.get(edge.toNodeId);
    if (!from || !to || to.layer !== from.layer + 1) continue;

    const startX = from.x + from.width / 2;
    const endX = getEdgeEndX(edge);

    let layerGroups = groupsByLayer.get(from.layer);
    if (!layerGroups) {
      layerGroups = new Map<string, ParentBusGroup>();
      groupsByLayer.set(from.layer, layerGroups);
    }

    const existing = layerGroups.get(edge.fromNodeId);
    if (existing) {
      existing.childXs.push(endX);
      existing.minX = Math.min(existing.minX, endX);
      existing.maxX = Math.max(existing.maxX, endX);
      existing.hasHorizontal =
        existing.maxX - existing.minX >= STRAIGHT_EPSILON;
    } else {
      const minX = Math.min(startX, endX);
      const maxX = Math.max(startX, endX);
      layerGroups.set(edge.fromNodeId, {
        parentId: edge.fromNodeId,
        startX,
        childXs: [endX],
        minX,
        maxX,
        hasHorizontal: maxX - minX >= STRAIGHT_EPSILON,
      });
    }
  }

  const corridorByLayer = new Map<
    number,
    { laneByParent: Map<string, number>; laneCount: number; gap: number }
  >();
  const layerY: number[] = new Array(maxLayer + 1).fill(padY);

  for (let layer = 0; layer < maxLayer; layer += 1) {
    const layerGroups = Array.from(groupsByLayer.get(layer)?.values() ?? []);
    const { laneByParent, laneCount } = assignCorridorLanes(layerGroups);
    const minCorridorGap =
      laneCount <= 1
        ? rowGap
        : CORRIDOR_TOP_CLEARANCE +
          (laneCount - 1) * CORRIDOR_LANE_PITCH +
          CORRIDOR_BOTTOM_CLEARANCE;
    const gap = Math.max(rowGap, minCorridorGap);
    corridorByLayer.set(layer, { laneByParent, laneCount, gap });
    layerY[layer + 1] = layerY[layer] + nodeHeight + gap;
  }

  // Apply finalized Y coordinates to every node and the optional root slot
  for (const node of layoutNodes) {
    node.y = layerY[node.layer] ?? padY;
  }
  if (rootSlot) {
    rootSlot.y = layerY[0] ?? padY;
  }

  const layoutEdges: MiniGraphEdgeLayout[] = [];

  for (const edge of validEdges) {
    const from = nodeLayoutMap.get(edge.fromNodeId);
    const to = nodeLayoutMap.get(edge.toNodeId);
    if (!from || !to) continue;

    const startX = from.x + from.width / 2;
    const startY = from.y + from.height;
    const endX = getEdgeEndX(edge);
    const endY = to.y;

    const isStraight = Math.abs(startX - endX) < STRAIGHT_EPSILON;
    let midY: number;

    if (to.layer === from.layer + 1) {
      const corridor = corridorByLayer.get(from.layer);
      const gap = corridor?.gap ?? rowGap;
      const laneCount = corridor?.laneCount ?? 1;
      const laneIdx = corridor?.laneByParent.get(edge.fromNodeId) ?? 0;

      if (laneCount <= 1) {
        midY = startY + gap * 0.5;
      } else {
        const laneSpan = (laneCount - 1) * CORRIDOR_LANE_PITCH;
        const usableCenter =
          (CORRIDOR_TOP_CLEARANCE + (gap - CORRIDOR_BOTTOM_CLEARANCE)) / 2;
        const firstLaneOffset = Math.max(
          CORRIDOR_TOP_CLEARANCE,
          usableCenter - laneSpan / 2
        );
        midY = startY + firstLaneOffset + laneIdx * CORRIDOR_LANE_PITCH;
      }
    } else {
      const gap = corridorByLayer.get(from.layer)?.gap ?? rowGap;
      midY = startY + gap * 0.5;
    }

    const path = isStraight
      ? `M ${startX} ${startY} L ${endX} ${endY}`
      : `M ${startX} ${startY} L ${startX} ${midY} L ${endX} ${midY} L ${endX} ${endY}`;

    layoutEdges.push({
      id: edge.id,
      fromNodeId: edge.fromNodeId,
      toNodeId: edge.toNodeId,
      path,
      arrowX: endX,
      arrowY: endY,
    });
  }

  const totalHeight = (layerY[maxLayer] ?? padY) + nodeHeight + padY;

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
    height: totalHeight,
  };
}
