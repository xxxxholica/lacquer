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
});
