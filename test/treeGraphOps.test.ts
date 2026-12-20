import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CURATED_DISCS } from "../src/constants/catalogDiscs.ts";
import {
  buildSplicedEdgesForNodeRemoval,
  canReparentNode,
} from "../src/lib/dag.ts";

interface SimpleEdge {
  id: string;
  fromNodeId: string;
  toNodeId: string;
}

describe("single-parent tree reparent & splice removal", () => {
  it("canReparentNode は別ルートへの付け替えを許可し、自己参照・同一親・配下への循環移動を拒否する", () => {
    const edges: SimpleEdge[] = [
      { id: "e1", fromNodeId: "a", toNodeId: "b" },
      { id: "e2", fromNodeId: "b", toNodeId: "c" },
      { id: "e3", fromNodeId: "x", toNodeId: "y" },
    ];

    // Move B (with subtree C) under Y -> allowed
    assert.deepEqual(canReparentNode(edges, "b", "y"), { ok: true });
    // Move root X under C -> allowed
    assert.deepEqual(canReparentNode(edges, "x", "c"), { ok: true });
    // Self -> rejected
    assert.deepEqual(canReparentNode(edges, "b", "b"), {
      ok: false,
      reason: "self",
    });
    // Already attached to A -> rejected
    assert.deepEqual(canReparentNode(edges, "b", "a"), {
      ok: false,
      reason: "already-parent",
    });
    // Move B under its own descendant C -> cycle rejected
    assert.deepEqual(canReparentNode(edges, "b", "c"), {
      ok: false,
      reason: "cycle",
    });
  });

  it("buildSplicedEdgesForNodeRemoval は間の曲を抜いたときに親と子(分岐含む)を自動で繋ぎ直す", () => {
    const edges: SimpleEdge[] = [
      { id: "e1", fromNodeId: "a", toNodeId: "b" },
      { id: "e2", fromNodeId: "b", toNodeId: "c" },
      { id: "e3", fromNodeId: "b", toNodeId: "d" },
      { id: "e4", fromNodeId: "c", toNodeId: "e" },
    ];

    let seq = 0;
    const next = buildSplicedEdgesForNodeRemoval(edges, "b", (from, to) => ({
      id: `bridge_${++seq}`,
      fromNodeId: from,
      toNodeId: to,
    }));

    assert.deepEqual(
      next.map((e) => `${e.fromNodeId}->${e.toNodeId}`),
      ["c->e", "a->c", "a->d"]
    );
  });

  it("buildSplicedEdgesForNodeRemoval は原点を抜いたときに不要な線を作らず後続を安全に残す", () => {
    const edges: SimpleEdge[] = [
      { id: "e1", fromNodeId: "a", toNodeId: "b" },
      { id: "e2", fromNodeId: "b", toNodeId: "c" },
    ];

    const next = buildSplicedEdgesForNodeRemoval(edges, "a", (from, to) => ({
      id: `bridge_${from}_${to}`,
      fromNodeId: from,
      toNodeId: to,
    }));

    assert.deepEqual(
      next.map((e) => `${e.fromNodeId}->${e.toNodeId}`),
      ["b->c"]
    );
  });

  it("すべてのキュレーションサンプル盤が iTunes のみの単一親ツリーで新仕様に準拠している", () => {
    let multiDiscSampleCount = 0;
    for (const disc of CURATED_DISCS) {
      const nodeMap = new Map(disc.nodes.map((n) => [n.id, n]));
      const incoming = new Map<string, number>();
      const usedPlates = new Set<number>();

      for (const node of disc.nodes) {
        assert.equal(
          node.sourceType,
          "itunes",
          `${disc.username}:${node.id} must use iTunes source`
        );
        usedPlates.add(node.discIndex ?? 0);
      }

      if (usedPlates.size > 1) {
        multiDiscSampleCount += 1;
      }

      if (disc.featuredNodeId) {
        assert.ok(
          nodeMap.has(disc.featuredNodeId),
          `${disc.username} featuredNodeId must exist`
        );
      }

      for (const edge of disc.edges) {
        assert.equal(
          edge.note,
          "",
          `${disc.username}:${edge.id} edge note should be empty`
        );
        const fromNode = nodeMap.get(edge.fromNodeId);
        const toNode = nodeMap.get(edge.toNodeId);
        assert.ok(fromNode && toNode);
        assert.equal(
          fromNode.discIndex ?? 0,
          toNode.discIndex ?? 0,
          `${disc.username}:${edge.id} must not cross DISC plates`
        );
        incoming.set(edge.toNodeId, (incoming.get(edge.toNodeId) ?? 0) + 1);
      }

      for (const node of disc.nodes) {
        const count = incoming.get(node.id) ?? 0;
        assert.ok(
          count <= 1,
          `${disc.username}:${node.id} has ${count} parents (expected <= 1)`
        );
        assert.equal(
          node.isRoot,
          count === 0,
          `${disc.username}:${node.id} isRoot flag should match incoming === 0`
        );
      }
    }

    assert.ok(
      multiDiscSampleCount >= 2,
      "expected at least 2 multi-disc curated samples"
    );
  });
});
