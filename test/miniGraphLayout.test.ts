import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import type * as MiniLayoutModule from "../src/lib/layout/miniGraphLayout";
import type { LacquerEdge, TrackNode } from "../src/types/lacquer";

let layoutMod: typeof MiniLayoutModule;

function makeNode(id: string): TrackNode {
  return {
    id,
    sourceType: "itunes",
    sourceId: id,
    title: `Track ${id}`,
    artist: "Artist",
    year: "2024",
    artworkUrl: "",
    isRoot: false,
    note: "",
    createdAt: "2026-01-01T00:00:00.000Z",
  };
}

function makeEdge(id: string, fromNodeId: string, toNodeId: string): LacquerEdge {
  return {
    id,
    fromNodeId,
    toNodeId,
    category: "structural",
    note: "",
  };
}

before(async () => {
  const modPath = "../src/lib/layout/miniGraphLayout.ts";
  layoutMod = (await import(modPath)) as typeof MiniLayoutModule;
});

describe("computeMiniGraphLayout", () => {
  it("空ノード時は安全なデフォルト寸法を返す", () => {
    const res = layoutMod.computeMiniGraphLayout([], [], {
      showRootSlot: true,
    });
    assert.equal(res.nodes.length, 0);
    assert.equal(res.edges.length, 0);
    assert.equal(res.rootSlot, null);
    assert.ok(res.width >= 320);
    assert.ok(res.height >= 180);
  });

  it("分岐と合流を含むDAGを最長パスの階層へ重なりなく配置する", () => {
    const nodes = [
      makeNode("a"),
      makeNode("b"),
      makeNode("c"),
      makeNode("d"),
      makeNode("e"),
    ];
    const edges = [
      makeEdge("e1", "a", "b"),
      makeEdge("e2", "a", "c"),
      makeEdge("e3", "b", "d"),
      makeEdge("e4", "c", "e"),
      makeEdge("e5", "d", "e"),
    ];

    const res = layoutMod.computeMiniGraphLayout(nodes, edges, {
      showRootSlot: true,
    });

    const byId = new Map(res.nodes.map((n) => [n.id, n]));
    assert.equal(byId.get("a")?.layer, 0);
    assert.equal(byId.get("a")?.isRoot, true);
    assert.equal(byId.get("b")?.layer, 1);
    assert.equal(byId.get("c")?.layer, 1);
    assert.equal(byId.get("d")?.layer, 2);
    // e receives from c (layer 1) and d (layer 2), so longest-path layer is 3
    assert.equal(byId.get("e")?.layer, 3);
    assert.ok(res.rootSlot !== null);
    assert.equal(res.rootSlot?.y, byId.get("a")?.y);
    assert.equal(res.edges.length, 5);

    // Ensure no two nodes overlap
    for (let i = 0; i < res.nodes.length; i += 1) {
      for (let j = i + 1; j < res.nodes.length; j += 1) {
        const n1 = res.nodes[i];
        const n2 = res.nodes[j];
        const overlapX = n1.x < n2.x + n2.width && n2.x < n1.x + n1.width;
        const overlapY = n1.y < n2.y + n2.height && n2.y < n1.y + n1.height;
        assert.equal(overlapX && overlapY, false);
      }
    }
  });

  it("showRootSlot が false のときは原点追加スロットを生成しない", () => {
    const nodes = [makeNode("r1"), makeNode("r2"), makeNode("r3")];
    const res = layoutMod.computeMiniGraphLayout(nodes, [], {
      showRootSlot: false,
    });
    assert.equal(res.nodes.length, 3);
    assert.equal(res.rootSlot, null);
  });

  it("PC向けの縦長カード寸法を指定したときも重なりなく配置する", () => {
    const nodes = [makeNode("a"), makeNode("b"), makeNode("c")];
    const edges = [makeEdge("e1", "a", "b"), makeEdge("e2", "a", "c")];
    const res = layoutMod.computeMiniGraphLayout(nodes, edges, {
      showRootSlot: true,
      nodeWidth: 136,
      nodeHeight: 174,
      rootSlotWidth: 136,
      rootSlotHeight: 174,
      colGap: 24,
      rowGap: 48,
    });
    assert.equal(res.nodes[0].height, 174);
    assert.equal(res.rootSlot?.width, 136);
    assert.equal(res.rootSlot?.height, 174);
    assert.ok(res.height >= 174 * 2 + 48);
  });

  it("connectParentIds に複数末端を指定すると通常カードと同サイズの接続スロットと矢印を重なりなく配置する", () => {
    const nodes = [makeNode("a"), makeNode("b"), makeNode("c"), makeNode("d")];
    const edges = [
      makeEdge("e1", "a", "b"),
      makeEdge("e2", "a", "c"),
      makeEdge("e3", "b", "d"),
    ];
    // Open leaves: "d" (layer 2) and "c" (layer 1)
    const res = layoutMod.computeMiniGraphLayout(nodes, edges, {
      showRootSlot: true,
      connectParentIds: ["d", "c"],
      nodeWidth: 136,
      nodeHeight: 174,
      colGap: 24,
      rowGap: 48,
    });

    assert.equal(res.nodes.length, 4);
    assert.equal(res.edges.length, 3);
    assert.equal(res.connectSlots.length, 2);

    const slotByParent = new Map(
      res.connectSlots.map((s) => [s.parentNodeId, s])
    );
    const dSlot = slotByParent.get("d");
    const cSlot = slotByParent.get("c");
    assert.ok(dSlot && cSlot);
    assert.equal(dSlot.width, 136);
    assert.equal(dSlot.height, 174);
    assert.equal(cSlot.width, 136);
    assert.equal(cSlot.height, 174);
    assert.equal(dSlot.edge.fromNodeId, "d");
    assert.equal(cSlot.edge.fromNodeId, "c");

    // Ensure no connect slot overlaps any real node or another connect slot
    const boxes = [
      ...res.nodes,
      ...res.connectSlots,
      ...(res.rootSlot ? [res.rootSlot] : []),
    ];
    for (let i = 0; i < boxes.length; i += 1) {
      for (let j = i + 1; j < boxes.length; j += 1) {
        const b1 = boxes[i];
        const b2 = boxes[j];
        const overlapX = b1.x < b2.x + b2.width && b2.x < b1.x + b1.width;
        const overlapY = b1.y < b2.y + b2.height && b2.y < b1.y + b1.height;
        assert.equal(overlapX && overlapY, false);
      }
    }
  });

  it("曲があるときの幅は実ノード幅と最小余白に一致し不要な空白を作らない", () => {
    const res = layoutMod.computeMiniGraphLayout([makeNode("solo")], [], {
      showRootSlot: false,
      nodeWidth: 104,
      nodeHeight: 136,
      padX: 10,
      padY: 18,
    });
    assert.equal(res.width, 104 + 20);
    assert.equal(res.height, 136 + 36);
    assert.equal(res.nodes[0].x, 10);
    assert.equal(res.nodes[0].y, 18);
  });

  it("単一親ツリーで横ズレする複数親の線が幅を広げず交差ゼロで配線される", () => {
    type Segment = { x1: number; y1: number; x2: number; y2: number };
    const parseOrthogonalSegments = (path: string): Segment[] => {
      const tokens = path.trim().split(/\s+/);
      const pts: Array<{ x: number; y: number }> = [];
      for (let i = 0; i < tokens.length; i += 3) {
        pts.push({ x: Number(tokens[i + 1]), y: Number(tokens[i + 2]) });
      }
      const segs: Segment[] = [];
      for (let i = 0; i < pts.length - 1; i += 1) {
        segs.push({
          x1: pts[i].x,
          y1: pts[i].y,
          x2: pts[i + 1].x,
          y2: pts[i + 1].y,
        });
      }
      return segs;
    };

    const segmentsIntersect = (a: Segment, b: Segment): boolean => {
      const eps = 0.5;
      const aHoriz = Math.abs(a.y1 - a.y2) < eps;
      const bHoriz = Math.abs(b.y1 - b.y2) < eps;
      const aMinX = Math.min(a.x1, a.x2);
      const aMaxX = Math.max(a.x1, a.x2);
      const aMinY = Math.min(a.y1, a.y2);
      const aMaxY = Math.max(a.y1, a.y2);
      const bMinX = Math.min(b.x1, b.x2);
      const bMaxX = Math.max(b.x1, b.x2);
      const bMinY = Math.min(b.y1, b.y2);
      const bMaxY = Math.max(b.y1, b.y2);

      if (aHoriz && bHoriz) {
        return (
          Math.abs(a.y1 - b.y1) < eps &&
          Math.max(aMinX, bMinX) <= Math.min(aMaxX, bMaxX) + eps
        );
      }
      if (!aHoriz && !bHoriz) {
        return (
          Math.abs(a.x1 - b.x1) < eps &&
          Math.max(aMinY, bMinY) <= Math.min(aMaxY, bMaxY) + eps
        );
      }
      const h = aHoriz ? { minX: aMinX, maxX: aMaxX, y: a.y1 } : { minX: bMinX, maxX: bMaxX, y: b.y1 };
      const v = aHoriz ? { x: b.x1, minY: bMinY, maxY: bMaxY } : { x: a.x1, minY: aMinY, maxY: aMaxY };
      return (
        v.x >= h.minX - eps &&
        v.x <= h.maxX + eps &&
        h.y >= v.minY - eps &&
        h.y <= v.maxY + eps
      );
    };

    const assertZeroCrossingsBetweenParents = (
      edges: Array<{ fromNodeId: string; path: string }>
    ) => {
      for (let i = 0; i < edges.length; i += 1) {
        for (let j = i + 1; j < edges.length; j += 1) {
          if (edges[i].fromNodeId === edges[j].fromNodeId) continue;
          const segsA = parseOrthogonalSegments(edges[i].path);
          const segsB = parseOrthogonalSegments(edges[j].path);
          for (const sa of segsA) {
            for (const sb of segsB) {
              assert.equal(
                segmentsIntersect(sa, sb),
                false,
                `Edge from ${edges[i].fromNodeId} crossed edge from ${edges[j].fromNodeId}`
              );
            }
          }
        }
      }
    };

    // Case 1: 3-column right-shift branching (reproduces overlapping corridor case)
    const nodes1 = [
      "root",
      "nyankobrq",
      "hibari",
      "wish",
      "overnight",
      "valis",
      "21g",
      "searchlight",
      "midjourney",
    ].map(makeNode);
    const edges1 = [
      makeEdge("e1", "root", "nyankobrq"),
      makeEdge("e2", "root", "hibari"),
      makeEdge("e3", "nyankobrq", "wish"),
      makeEdge("e4", "hibari", "overnight"),
      makeEdge("e5", "hibari", "valis"),
      makeEdge("e6", "wish", "21g"),
      makeEdge("e7", "wish", "searchlight"),
      makeEdge("e8", "overnight", "midjourney"),
    ];

    const res1 = layoutMod.computeMiniGraphLayout(nodes1, edges1, {
      showRootSlot: false,
      nodeWidth: 104,
      nodeHeight: 136,
      colGap: 14,
      rowGap: 34,
      padX: 10,
      padY: 18,
    });
    // Width stays compact at 3 columns
    assert.equal(res1.width, 104 * 3 + 14 * 2 + 20);
    assertZeroCrossingsBetweenParents(res1.edges);

    // Case 2: 3-parent cascading shift (both right-leaning and left-leaning) + connect slots
    const nodes2 = [
      "r1",
      "r2",
      "r3",
      "a1",
      "a2",
      "b1",
      "c1",
      "c2",
      "c3",
    ].map(makeNode);
    const edges2 = [
      makeEdge("f1", "r1", "a1"),
      makeEdge("f2", "r1", "a2"),
      makeEdge("f3", "r2", "b1"),
      makeEdge("f4", "r3", "c1"),
      makeEdge("f5", "r3", "c2"),
      makeEdge("f6", "r3", "c3"),
    ];
    const res2 = layoutMod.computeMiniGraphLayout(nodes2, edges2, {
      showRootSlot: false,
      connectParentIds: ["a1", "b1", "c3"],
      nodeWidth: 104,
      nodeHeight: 136,
      colGap: 14,
      rowGap: 34,
      padX: 10,
      padY: 18,
    });
    assertZeroCrossingsBetweenParents([
      ...res2.edges,
      ...res2.connectSlots.map((s) => s.edge),
    ]);
  });
});
