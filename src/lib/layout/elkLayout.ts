import type { Edge, Node } from "@xyflow/react";
import type { ElkEdgeSection, ElkExtendedEdge, ElkNode, ElkPoint } from "elkjs";
import ELK from "elkjs/lib/elk.bundled.js";
import { straightenEdgeSections } from "@/lib/layout/straightenEdges";
import type { LacquerEdge, TrackNode } from "@/types/lacquer";

type LayoutDirection = "RIGHT" | "DOWN";

export const NODE_WIDTH = 136;
export const NODE_HEIGHT = 174;

interface LacquerNodeData extends Record<string, unknown> {
  track: TrackNode;
  direction: LayoutDirection;
}

interface LacquerEdgeData extends Record<string, unknown> {
  edge: LacquerEdge;
  direction: LayoutDirection;
  elkSection?: ElkEdgeSection;
  labelX?: number;
  labelY?: number;
}

export type LacquerFlowNode = Node<LacquerNodeData, "trackNode">;
type AddRootFlowNode = Node<Record<string, unknown>, "addRootSlot">;
export type LacquerCanvasNode = LacquerFlowNode | AddRootFlowNode;
export type LacquerFlowEdge = Edge<LacquerEdgeData, "lacquerStep">;

const elk = new ELK();

function collectSegmentMidpoints(section: ElkEdgeSection): Array<{
  labelX: number;
  labelY: number;
}> {
  const pts: ElkPoint[] = [
    section.startPoint,
    ...(section.bendPoints ?? []),
    section.endPoint,
  ];

  if (pts.length < 2) {
    return [{ labelX: section.startPoint.x, labelY: section.startPoint.y }];
  }

  const scored: Array<{ score: number; labelX: number; labelY: number }> = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const isEndStub = pts.length > 3 && (i === 0 || i === pts.length - 2);
    const baseScore = isEndStub ? len * 0.45 : len;

    const fractions: Array<[number, number]> =
      len >= 44
        ? [
            [0.5, 1],
            [0.3, 0.9],
            [0.7, 0.9],
            [0.18, 0.8],
            [0.82, 0.8],
          ]
        : len >= 24
          ? [[0.5, 1]]
          : [[0.5, 0.4]];

    for (const [t, weight] of fractions) {
      scored.push({
        score: baseScore * weight,
        labelX: a.x + (b.x - a.x) * t,
        labelY: a.y + (b.y - a.y) * t,
      });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.map(({ labelX, labelY }) => ({ labelX, labelY }));
}

function assignBoundedRows(
  nodeIds: string[],
  validEdges: LacquerEdge[],
  maxCols: number
): Map<string, number> {
  const inDeg = new Map<string, number>(nodeIds.map((id) => [id, 0]));
  const parents = new Map<string, string[]>(nodeIds.map((id) => [id, []]));
  const children = new Map<string, string[]>(nodeIds.map((id) => [id, []]));

  for (const edge of validEdges) {
    inDeg.set(edge.toNodeId, (inDeg.get(edge.toNodeId) ?? 0) + 1);
    parents.get(edge.toNodeId)?.push(edge.fromNodeId);
    children.get(edge.fromNodeId)?.push(edge.toNodeId);
  }

  const gen = new Map<string, number>();
  const rem = new Map(inDeg);
  const queue = nodeIds.filter((id) => (inDeg.get(id) ?? 0) === 0);
  for (const id of queue) {
    gen.set(id, 0);
  }

  while (queue.length > 0) {
    const u = queue.shift()!;
    for (const v of children.get(u) ?? []) {
      gen.set(v, Math.max(gen.get(v) ?? 0, (gen.get(u) ?? 0) + 1));
      const nextDeg = (rem.get(v) ?? 0) - 1;
      rem.set(v, nextDeg);
      if (nextDeg === 0) {
        queue.push(v);
      }
    }
  }

  const placedRow = new Map<string, number>();
  const unplaced = new Set<string>(nodeIds);
  let row = 0;

  while (unplaced.size > 0) {
    let ready = Array.from(unplaced).filter((id) =>
      (parents.get(id) ?? []).every((p) => {
        const pRow = placedRow.get(p);
        return pRow !== undefined && pRow < row;
      })
    );
    if (ready.length === 0) {
      const first = unplaced.values().next().value;
      ready = first ? [first] : [];
    }
    ready.sort((a, b) => {
      const genDiff = (gen.get(a) ?? 0) - (gen.get(b) ?? 0);
      if (genDiff !== 0) return genDiff;
      if (a === "__add_root__") return 1;
      if (b === "__add_root__") return -1;
      return (children.get(b)?.length ?? 0) - (children.get(a)?.length ?? 0);
    });
    for (const id of ready.slice(0, maxCols)) {
      placedRow.set(id, row);
      unplaced.delete(id);
    }
    row += 1;
  }

  return placedRow;
}

interface ElkLayoutOptions {
  direction?: LayoutDirection;
  aspectRatio?: number;
  reserveAddRootSlot?: boolean;
  maxColumns?: number;
}

interface ElkLayoutResult {
  nodes: LacquerCanvasNode[];
  edges: LacquerFlowEdge[];
  width: number;
  height: number;
}

export async function computeElkLayout(
  trackNodes: TrackNode[],
  trackEdges: LacquerEdge[],
  options?: ElkLayoutOptions
): Promise<ElkLayoutResult> {
  if (trackNodes.length === 0) {
    return { nodes: [], edges: [], width: 0, height: 0 };
  }

  const direction: LayoutDirection = options?.direction ?? "DOWN";
  const inSide = direction === "RIGHT" ? "WEST" : "NORTH";
  const outSide = direction === "RIGHT" ? "EAST" : "SOUTH";
  const aspectRatio =
    options?.aspectRatio && Number.isFinite(options.aspectRatio)
      ? Math.max(0.8, options.aspectRatio)
      : 1.4;

  const nodeIds = new Set(trackNodes.map((n) => n.id));
  const validEdges = trackEdges.filter(
    (e) => nodeIds.has(e.fromNodeId) && nodeIds.has(e.toNodeId)
  );

  // Build explicit target & source ports per node so merging and branching
  // orthogonal lines separate cleanly along node borders.
  const incomingByNode = new Map<string, LacquerEdge[]>();
  const outgoingByNode = new Map<string, LacquerEdge[]>();

  for (const edge of validEdges) {
    const inList = incomingByNode.get(edge.toNodeId) ?? [];
    inList.push(edge);
    incomingByNode.set(edge.toNodeId, inList);

    const outList = outgoingByNode.get(edge.fromNodeId) ?? [];
    outList.push(edge);
    outgoingByNode.set(edge.fromNodeId, outList);
  }

  const useBoundedColumns = direction === "DOWN";
  const maxCols = useBoundedColumns
    ? Math.max(1, options?.maxColumns ?? 2)
    : Infinity;
  const includeAddRoot = Boolean(
    options?.reserveAddRootSlot && trackNodes.length > 0
  );
  const allNodeIds = includeAddRoot
    ? [...trackNodes.map((n) => n.id), "__add_root__"]
    : trackNodes.map((n) => n.id);
  const rowMap = useBoundedColumns
    ? assignBoundedRows(allNodeIds, validEdges, maxCols)
    : null;

  const elkChildren: ElkNode[] = trackNodes.map((node) => {
    const inEdges = incomingByNode.get(node.id) ?? [];
    const outEdges = outgoingByNode.get(node.id) ?? [];

    const ports = [
      ...inEdges.map((edge, idx) => ({
        id: `in_${edge.id}`,
        width: 2,
        height: 2,
        layoutOptions: {
          "elk.port.side": inSide,
          "elk.port.index": String(idx),
        },
      })),
      ...outEdges.map((edge, idx) => ({
        id: `out_${edge.id}`,
        width: 2,
        height: 2,
        layoutOptions: {
          "elk.port.side": outSide,
          "elk.port.index": String(idx),
        },
      })),
    ];

    return {
      id: node.id,
      width: NODE_WIDTH,
      height: NODE_HEIGHT,
      ...(rowMap ? { y: (rowMap.get(node.id) ?? 0) * 300 } : {}),
      ports,
      layoutOptions: {
        "elk.portConstraints": "FIXED_SIDE",
        ...(!useBoundedColumns && (node.isRoot || inEdges.length === 0)
          ? { "elk.layered.layering.layerConstraint": "FIRST" }
          : {}),
      },
    };
  });

  if (includeAddRoot) {
    elkChildren.push({
      id: "__add_root__",
      width: NODE_WIDTH,
      height: NODE_HEIGHT,
      ...(rowMap ? { y: (rowMap.get("__add_root__") ?? 0) * 300 } : {}),
      ports: [],
      layoutOptions: {
        "elk.portConstraints": "FIXED_SIDE",
        ...(!useBoundedColumns
          ? { "elk.layered.layering.layerConstraint": "FIRST" }
          : {}),
      },
    });
  }

  const elkEdges: ElkExtendedEdge[] = validEdges.map((edge) => ({
    id: edge.id,
    sources: [`out_${edge.id}`],
    targets: [`in_${edge.id}`],
  }));

  const graph: ElkNode = {
    id: "lacquer-root",
    layoutOptions:
      direction === "RIGHT"
        ? {
            "elk.algorithm": "layered",
            "elk.direction": "RIGHT",
            "elk.edgeRouting": "ORTHOGONAL",
            "elk.separateConnectedComponents": "false",
            "elk.aspectRatio": String(aspectRatio),
            "elk.layered.wrapping.strategy": "SINGLE_EDGE",
            "elk.spacing.nodeNode": "26",
            "elk.layered.spacing.nodeNodeBetweenLayers": "104",
            "elk.layered.spacing.edgeNodeBetweenLayers": "24",
            "elk.layered.spacing.edgeEdgeBetweenLayers": "14",
            "elk.spacing.edgeNode": "16",
            "elk.layered.nodePlacement.strategy": "NETWORK_SIMPLEX",
            "elk.layered.crossingMinimization.strategy": "LAYER_SWEEP",
            "elk.padding": "[top=16,left=16,bottom=16,right=16]",
          }
        : {
            "elk.algorithm": "layered",
            "elk.direction": "DOWN",
            "elk.edgeRouting": "ORTHOGONAL",
            "elk.separateConnectedComponents": "false",
            "elk.layered.layering.strategy": "INTERACTIVE",
            "elk.layered.nodePlacement.strategy": "SIMPLE",
            "elk.layered.crossingMinimization.strategy": "LAYER_SWEEP",
            "elk.spacing.nodeNode": "18",
            "elk.layered.spacing.nodeNodeBetweenLayers": "56",
            "elk.layered.spacing.edgeNodeBetweenLayers": "18",
            "elk.layered.spacing.edgeEdgeBetweenLayers": "12",
            "elk.spacing.edgeNode": "16",
            "elk.padding": "[top=12,left=8,bottom=16,right=8]",
          },
    children: elkChildren,
    edges: elkEdges,
  };

  const laidOut = await elk.layout(graph);

  const positionMap = new Map<string, { x: number; y: number }>();
  for (const child of laidOut.children ?? []) {
    positionMap.set(child.id, { x: child.x ?? 0, y: child.y ?? 0 });
  }

  const sectionMap = new Map<string, ElkEdgeSection>();
  for (const edge of laidOut.edges ?? []) {
    if (edge.sections && edge.sections[0]) {
      sectionMap.set(edge.id, edge.sections[0]);
    }
  }

  const flowNodes: LacquerFlowNode[] = trackNodes.map((track) => {
    const pos = positionMap.get(track.id) ?? { x: 0, y: 0 };
    return {
      id: track.id,
      type: "trackNode",
      position: pos,
      draggable: false,
      selectable: true,
      data: {
        track,
        direction,
      },
    };
  });

  const nodeBoxes = (laidOut.children ?? []).map((n) => {
    const x = n.x ?? 0;
    const y = n.y ?? 0;
    return {
      id: n.id,
      x,
      y,
      right: x + (n.width ?? NODE_WIDTH),
      bottom: y + (n.height ?? NODE_HEIGHT),
    };
  });
  const straightenedSections = straightenEdgeSections(
    validEdges,
    sectionMap,
    nodeBoxes,
    direction
  );
  const hitsNode = (a: { labelX: number; labelY: number }, pad = 16) =>
    nodeBoxes.some(
      (b) =>
        a.labelX >= b.x - pad &&
        a.labelX <= b.right + pad &&
        a.labelY >= b.y - pad &&
        a.labelY <= b.bottom + pad
    );

  const placedAnchors: Array<{ labelX: number; labelY: number }> = [];
  const collides = (a: { labelX: number; labelY: number }) =>
    placedAnchors.some(
      (b) => Math.hypot(a.labelX - b.labelX, a.labelY - b.labelY) < 30
    );

  const flowEdges: LacquerFlowEdge[] = validEdges.map((edge) => {
    const section = straightenedSections.get(edge.id);
    let anchor: { labelX: number; labelY: number } | undefined;
    if (section) {
      const candidates = collectSegmentMidpoints(section);
      anchor =
        candidates.find((c) => !hitsNode(c) && !collides(c)) ??
        candidates.find((c) => !collides(c)) ??
        candidates[0];
      placedAnchors.push(anchor);
    }
    return {
      id: edge.id,
      source: edge.fromNodeId,
      target: edge.toNodeId,
      type: "lacquerStep",
      selectable: false,
      data: {
        edge,
        direction,
        elkSection: section,
        labelX: anchor?.labelX,
        labelY: anchor?.labelY,
      },
    };
  });

  const totalWidth = laidOut.width ?? 0;
  const totalHeight = laidOut.height ?? 0;
  const outputNodes: LacquerCanvasNode[] = [...flowNodes];

  if (includeAddRoot && flowNodes.length > 0) {
    const ghostPos = positionMap.get("__add_root__") ?? { x: 0, y: 0 };

    outputNodes.push({
      id: "__add_root__",
      type: "addRootSlot",
      position: ghostPos,
      draggable: false,
      selectable: true,
      style: { pointerEvents: "none" },
      data: {},
    });
  }

  return {
    nodes: outputNodes,
    edges: flowEdges,
    width: totalWidth,
    height: totalHeight,
  };
}
