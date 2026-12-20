import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import type * as DiscPlatesModule from "../src/lib/discPlates";
import type * as SchemaModule from "../src/lib/schema";
import type { LacquerDisc, TrackNode } from "../src/types/lacquer";

let platesMod: typeof DiscPlatesModule;
let schemaMod: typeof SchemaModule;

before(async () => {
  const platesPath = "../src/lib/discPlates.ts";
  const schemaPath = "../src/lib/schema.ts";
  platesMod = (await import(platesPath)) as typeof DiscPlatesModule;
  schemaMod = (await import(schemaPath)) as typeof SchemaModule;
});

function makeNode(
  id: string,
  overrides?: Partial<TrackNode>
): TrackNode {
  return {
    id,
    sourceType: "itunes",
    sourceId: "1462266178",
    title: `Track ${id}`,
    artist: "Artist",
    year: "2020",
    artworkUrl: "",
    isRoot: true,
    note: "",
    createdAt: "2026-12-20T00:00:00.000Z",
    ...overrides,
  };
}

describe("multi-disc plate helpers & schema validation", () => {
  it("単盤と複数枚組の盤数・背表紙ラベル・盤別抽出が正しく動作する", () => {
    const singleNodes = [makeNode("n1"), makeNode("n2", { isRoot: false })];
    assert.deepEqual(platesMod.getUsedDiscPlateIndices(singleNodes), [0]);
    assert.equal(platesMod.getDiscPlateCount(singleNodes), 1);
    assert.equal(platesMod.formatDiscSpineCountLabel(singleNodes, 12), "02/12");

    const multiNodes = [
      makeNode("n1"),
      makeNode("n2", { discIndex: 1 }),
      makeNode("n3", { discIndex: 2 }),
    ];
    assert.deepEqual(platesMod.getUsedDiscPlateIndices(multiNodes), [0, 1, 2]);
    assert.equal(platesMod.getDiscPlateCount(multiNodes), 3);
    assert.equal(
      platesMod.formatDiscSpineCountLabel(multiNodes, 12),
      "3CD·03"
    );
    assert.equal(platesMod.getNodesForPlate(multiNodes, 1).length, 1);
    assert.equal(platesMod.getPlateOriginTrack(multiNodes, 2)?.id, "n3");
  });

  it("スキーマ検証が最大3枚組(各12曲)を通し、DISCまたぎ接続や13曲超過を拒否する", () => {
    const validMulti: LacquerDisc = {
      username: "multi_set",
      nodes: [
        makeNode("a1"),
        makeNode("a2", { isRoot: false }),
        makeNode("b1", { discIndex: 1 }),
        makeNode("b2", { discIndex: 1, isRoot: false }),
      ],
      edges: [
        {
          id: "e1",
          fromNodeId: "a1",
          toNodeId: "a2",
          category: "structural",
          icon: "roots",
          note: "",
        },
        {
          id: "e2",
          fromNodeId: "b1",
          toNodeId: "b2",
          category: "structural",
          icon: "sound",
          note: "",
        },
      ],
      updatedAt: "2026-12-20T00:00:00.000Z",
    };

    const okRes = schemaMod.validateDiscObject(validMulti);
    assert.equal(okRes.success, true);
    if (okRes.success) {
      assert.equal(okRes.data.nodes[0].discIndex, undefined);
      assert.equal(okRes.data.nodes[2].discIndex, 1);
    }

    // Cross-disc edge must be rejected
    const crossDisc: LacquerDisc = {
      ...validMulti,
      edges: [
        ...validMulti.edges,
        {
          id: "e3",
          fromNodeId: "a1",
          toNodeId: "b2",
          category: "structural",
          icon: "roots",
          note: "",
        },
      ],
    };
    assert.equal(schemaMod.validateDiscObject(crossDisc).success, false);

    // 13 tracks on a single plate must be rejected
    const thirteenOnOne: LacquerDisc = {
      username: "too_full",
      nodes: Array.from({ length: 13 }, (_, idx) =>
        makeNode(`t${idx + 1}`, { isRoot: idx === 0 })
      ),
      edges: Array.from({ length: 12 }, (_, idx) => ({
        id: `e${idx + 1}`,
        fromNodeId: `t${idx + 1}`,
        toNodeId: `t${idx + 2}`,
        category: "structural" as const,
        icon: "roots" as const,
        note: "",
      })),
      updatedAt: "2026-12-20T00:00:00.000Z",
    };
    assert.equal(schemaMod.validateDiscObject(thirteenOnOne).success, false);
  });
});
