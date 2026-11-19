import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import ELK from "elkjs/lib/elk.bundled.js";
import type * as StraightenModule from "../src/lib/layout/straightenEdges";
import type {
  LayoutEdgeRef,
  LayoutNodeBox,
  Point2D,
  StraightenableSection,
} from "../src/lib/layout/straightenEdges";

let straightenEdgeSections: typeof StraightenModule.straightenEdgeSections;

before(async () => {
  const modulePath = "../src/lib/layout/straightenEdges.ts";
  const loaded = (await import(modulePath)) as typeof StraightenModule;
  straightenEdgeSections = loaded.straightenEdgeSections;
});

const NODE_WIDTH = 136;
const NODE_HEIGHT = 174;

function getPoints(section: StraightenableSection): Point2D[] {
  return [
    section.startPoint,
    ...(section.bendPoints ?? []),
    section.endPoint,
  ];
}

function segmentIntersectsBox(
  a: Point2D,
  b: Point2D,
  box: LayoutNodeBox,
  pad = 0
): boolean {
  const minX = Math.min(a.x, b.x);
  const maxX = Math.max(a.x, b.x);
  const minY = Math.min(a.y, b.y);
  const maxY = Math.max(a.y, b.y);
  return (
    maxX > box.x - pad &&
    minX < box.right + pad &&
    maxY > box.y - pad &&
    minY < box.bottom + pad
  );
}

function countAllCrossings(
  edges: readonly LayoutEdgeRef[],
  sections: ReadonlyMap<string, StraightenableSection>
): number {
  let count = 0;
  for (let i = 0; i < edges.length; i++) {
    const s1 = sections.get(edges[i].id);
    if (!s1) continue;
    const pts1 = getPoints(s1);
    for (let j = i + 1; j < edges.length; j++) {
      const s2 = sections.get(edges[j].id);
      if (!s2) continue;
      const pts2 = getPoints(s2);
      for (let a = 0; a < pts1.length - 1; a++) {
        const p1 = pts1[a];
        const p2 = pts1[a + 1];
        const v1 = Math.abs(p1.x - p2.x) <= 0.5;
        const h1 = Math.abs(p1.y - p2.y) <= 0.5;
        for (let b = 0; b < pts2.length - 1; b++) {
          const q1 = pts2[b];
          const q2 = pts2[b + 1];
          const v2 = Math.abs(q1.x - q2.x) <= 0.5;
          const h2 = Math.abs(q1.y - q2.y) <= 0.5;
          if (v1 && h2) {
            const x = (p1.x + p2.x) / 2;
            const y = (q1.y + q2.y) / 2;
            const yMin = Math.min(p1.y, p2.y);
            const yMax = Math.max(p1.y, p2.y);
            const xMin = Math.min(q1.x, q2.x);
            const xMax = Math.max(q1.x, q2.x);
            if (x > xMin + 1 && x < xMax - 1 && y > yMin + 1 && y < yMax - 1) {
              count += 1;
            }
          } else if (h1 && v2) {
            const y = (p1.y + p2.y) / 2;
            const x = (q1.x + q2.x) / 2;
            const xMin = Math.min(p1.x, p2.x);
            const xMax = Math.max(p1.x, p2.x);
            const yMin = Math.min(q1.y, q2.y);
            const yMax = Math.max(q1.y, q2.y);
            if (x > xMin + 1 && x < xMax - 1 && y > yMin + 1 && y < yMax - 1) {
              count += 1;
            }
          }
        }
      }
    }
  }
  return count;
}

describe("straightenEdgeSections", () => {
  it("縦向き(DOWN)で上1本・下2本のわずかなズレを真っ直ぐに揃える", () => {
    const nodeBoxes: LayoutNodeBox[] = [
      { id: "n1", x: 20, y: 0, right: 156, bottom: 174 },
      { id: "n0", x: 200, y: 0, right: 336, bottom: 174 },
      { id: "n2", x: 22, y: 238, right: 158, bottom: 412 },
    ];
    const edges: LayoutEdgeRef[] = [
      { id: "e1", fromNodeId: "n1", toNodeId: "n2" },
      { id: "e2", fromNodeId: "n0", toNodeId: "n2" },
    ];
    const sections = new Map<string, StraightenableSection>([
      [
        "e1",
        {
          startPoint: { x: 88, y: 176 },
          bendPoints: [
            { x: 88, y: 194 },
            { x: 67.33, y: 194 },
          ],
          endPoint: { x: 67.33, y: 236 },
        },
      ],
      [
        "e2",
        {
          startPoint: { x: 268, y: 176 },
          bendPoints: [
            { x: 268, y: 206 },
            { x: 112.67, y: 206 },
          ],
          endPoint: { x: 112.67, y: 236 },
        },
      ],
    ]);

    const res = straightenEdgeSections(edges, sections, nodeBoxes, "DOWN");
    const e1 = res.get("e1")!;
    const e2 = res.get("e2")!;

    assert.deepEqual(e1.bendPoints, []);
    assert.equal(e1.startPoint.x, 67.33);
    assert.equal(e1.endPoint.x, 67.33);
    assert.equal(e1.startPoint.y, 176);
    assert.equal(e1.endPoint.y, 236);

    // 2本目のエッジのポート位置は維持され、姉妹ポート間の余白も保たれる
    assert.equal(e2.endPoint.x, 112.67);
    assert.ok(e2.endPoint.x - e1.endPoint.x >= 18);
  });

  it("横向き(RIGHT)で左2本・右1本のわずかな上下ズレを水平に揃える", () => {
    const nodeBoxes: LayoutNodeBox[] = [
      { id: "n1", x: 16, y: 100, right: 152, bottom: 274 },
      { id: "n2", x: 260, y: 70, right: 396, bottom: 244 },
      { id: "n3", x: 260, y: 270, right: 396, bottom: 444 },
    ];
    const edges: LayoutEdgeRef[] = [
      { id: "e1", fromNodeId: "n1", toNodeId: "n2" },
      { id: "e2", fromNodeId: "n1", toNodeId: "n3" },
    ];
    const sections = new Map<string, StraightenableSection>([
      [
        "e1",
        {
          startPoint: { x: 154, y: 158 },
          bendPoints: [
            { x: 178, y: 158 },
            { x: 178, y: 157 },
          ],
          endPoint: { x: 258, y: 157 },
        },
      ],
      [
        "e2",
        {
          startPoint: { x: 154, y: 216 },
          bendPoints: [
            { x: 178, y: 216 },
            { x: 178, y: 357 },
          ],
          endPoint: { x: 258, y: 357 },
        },
      ],
    ]);

    const res = straightenEdgeSections(edges, sections, nodeBoxes, "RIGHT");
    const e1 = res.get("e1")!;
    const e2 = res.get("e2")!;

    assert.deepEqual(e1.bendPoints, []);
    assert.equal(e1.startPoint.y, 158);
    assert.equal(e1.endPoint.y, 158);
    assert.equal(e1.startPoint.x, 154);
    assert.equal(e1.endPoint.x, 258);
    assert.equal(e2.startPoint.y, 216);
  });

  it("途中に別カードがある場合は直交迂回を維持して貫通しない", () => {
    const nodeBoxes: LayoutNodeBox[] = [
      { id: "n1", x: 0, y: 0, right: 136, bottom: 174 },
      { id: "nMid", x: 0, y: 238, right: 136, bottom: 412 },
      { id: "n2", x: 0, y: 476, right: 136, bottom: 650 },
    ];
    const edges: LayoutEdgeRef[] = [
      { id: "e1", fromNodeId: "n1", toNodeId: "n2" },
    ];
    const origBends: Point2D[] = [
      { x: 68, y: 194 },
      { x: -20, y: 194 },
      { x: -20, y: 458 },
      { x: 68, y: 458 },
    ];
    const sections = new Map<string, StraightenableSection>([
      [
        "e1",
        {
          startPoint: { x: 68, y: 176 },
          bendPoints: origBends,
          endPoint: { x: 68, y: 474 },
        },
      ],
    ]);

    const res = straightenEdgeSections(edges, sections, nodeBoxes, "DOWN");
    const e1 = res.get("e1")!;
    assert.deepEqual(e1.bendPoints, origBends);
  });

  it("直線化によって別エッジとの新たな交差が増える場合は迂回を保つ", () => {
    const nodeBoxes: LayoutNodeBox[] = [
      { id: "n1", x: 0, y: 0, right: 136, bottom: 174 },
      { id: "n2", x: 180, y: 0, right: 316, bottom: 174 },
      { id: "nObs", x: 180, y: 190, right: 316, bottom: 245 },
      { id: "n3", x: 0, y: 260, right: 136, bottom: 434 },
      { id: "n4", x: 180, y: 260, right: 316, bottom: 434 },
    ];
    const edges: LayoutEdgeRef[] = [
      { id: "e1", fromNodeId: "n1", toNodeId: "n3" },
      { id: "e2", fromNodeId: "n2", toNodeId: "n4" },
    ];
    const e1Bends: Point2D[] = [
      { x: 108, y: 180 },
      { x: 10, y: 180 },
      { x: 10, y: 254 },
      { x: 112, y: 254 },
    ];
    // e2 は nObs を避けて x=20 側を迂回し、e1 の直線化可能領域 [22, 114] は全て e2 と交差する
    const sections = new Map<string, StraightenableSection>([
      [
        "e1",
        {
          startPoint: { x: 108, y: 176 },
          bendPoints: e1Bends,
          endPoint: { x: 112, y: 258 },
        },
      ],
      [
        "e2",
        {
          startPoint: { x: 250, y: 176 },
          bendPoints: [
            { x: 250, y: 182 },
            { x: 20, y: 182 },
            { x: 20, y: 252 },
            { x: 250, y: 252 },
          ],
          endPoint: { x: 250, y: 258 },
        },
      ],
    ]);

    const res = straightenEdgeSections(edges, sections, nodeBoxes, "DOWN");
    assert.deepEqual(res.get("e1")!.bendPoints, e1Bends);
    assert.equal(countAllCrossings(edges, res), 0);
  });

  it("同一辺上の姉妹ポート順序の逆転や最小間隔割れを起こさない", () => {
    const nodeBoxes: LayoutNodeBox[] = [
      { id: "n1", x: 0, y: 0, right: 136, bottom: 174 },
      { id: "n2", x: 80, y: 238, right: 216, bottom: 412 },
      { id: "n3", x: 160, y: 238, right: 296, bottom: 412 },
    ];
    const edges: LayoutEdgeRef[] = [
      { id: "e1", fromNodeId: "n1", toNodeId: "n2" },
      { id: "e2", fromNodeId: "n1", toNodeId: "n3" },
    ];
    const sections = new Map<string, StraightenableSection>([
      [
        "e1",
        {
          startPoint: { x: 45, y: 176 },
          bendPoints: [
            { x: 45, y: 194 },
            { x: 120, y: 194 },
          ],
          endPoint: { x: 120, y: 236 },
        },
      ],
      [
        "e2",
        {
          startPoint: { x: 91, y: 176 },
          bendPoints: [
            { x: 91, y: 206 },
            { x: 228, y: 206 },
          ],
          endPoint: { x: 228, y: 236 },
        },
      ],
    ]);

    const res = straightenEdgeSections(edges, sections, nodeBoxes, "DOWN");
    const e1 = res.get("e1")!;
    const e2 = res.get("e2")!;
    assert.ok(e1.startPoint.x < e2.startPoint.x);
    assert.ok(e2.startPoint.x - e1.startPoint.x >= 18);
    assert.equal(e1.bendPoints?.length, 2);

    // 最小間隔18pxと順序を保てる範囲であれば直線化され、出力側の均等間隔を優先する
    const nodeBoxesAllowed: LayoutNodeBox[] = [
      { id: "n1", x: 0, y: 0, right: 136, bottom: 174 },
      { id: "n2", x: -40, y: 238, right: 96, bottom: 412 },
      { id: "n3", x: 160, y: 238, right: 296, bottom: 412 },
    ];
    const sectionsAllowed = new Map<string, StraightenableSection>([
      [
        "e1",
        {
          startPoint: { x: 45, y: 176 },
          bendPoints: [
            { x: 45, y: 194 },
            { x: 72, y: 194 },
          ],
          endPoint: { x: 72, y: 236 },
        },
      ],
      [
        "e2",
        {
          startPoint: { x: 91, y: 176 },
          bendPoints: [
            { x: 91, y: 206 },
            { x: 228, y: 206 },
          ],
          endPoint: { x: 228, y: 236 },
        },
      ],
    ]);

    const resAllowed = straightenEdgeSections(
      edges,
      sectionsAllowed,
      nodeBoxesAllowed,
      "DOWN"
    );
    const e1Allowed = resAllowed.get("e1")!;
    const e2Allowed = resAllowed.get("e2")!;
    assert.deepEqual(e1Allowed.bendPoints, []);
    assert.equal(e1Allowed.startPoint.x, 45);
    assert.equal(e1Allowed.endPoint.x, 45);
    assert.ok(e2Allowed.startPoint.x - e1Allowed.startPoint.x >= 18);
  });

  it("近接する並行エッジから12pxのクリアランスを保てない候補を避ける", () => {
    // eOther は別ノード対を結び、y=205..440 の範囲で x=102 を縦断する（直線化不能）
    const nodeBoxesBlocked: LayoutNodeBox[] = [
      { id: "n1", x: 0, y: 0, right: 136, bottom: 174 },
      { id: "nTopRight", x: 180, y: 0, right: 316, bottom: 174 },
      { id: "nMidLeft", x: -160, y: 238, right: -24, bottom: 412 },
      { id: "nMidRight", x: 160, y: 238, right: 296, bottom: 412 },
      { id: "n2", x: 68, y: 476, right: 204, bottom: 650 },
      { id: "nBotLeft", x: -160, y: 476, right: -24, bottom: 650 },
    ];
    const edgesBlocked: LayoutEdgeRef[] = [
      { id: "e1", fromNodeId: "n1", toNodeId: "n2" },
      { id: "eOther", fromNodeId: "nTopRight", toNodeId: "nBotLeft" },
    ];
    const blockedSections = new Map<string, StraightenableSection>([
      [
        "e1",
        {
          startPoint: { x: 95, y: 176 },
          bendPoints: [
            { x: 95, y: 450 },
            { x: 112, y: 450 },
          ],
          endPoint: { x: 112, y: 474 },
        },
      ],
      [
        "eOther",
        {
          startPoint: { x: 248, y: 176 },
          bendPoints: [
            { x: 248, y: 205 },
            { x: 102, y: 205 },
            { x: 102, y: 440 },
            { x: -92, y: 440 },
          ],
          endPoint: { x: -92, y: 474 },
        },
      ],
    ]);

    const resBlocked = straightenEdgeSections(
      edgesBlocked,
      blockedSections,
      nodeBoxesBlocked,
      "DOWN"
    );
    // [90, 114] 全域が eOther (x=102, ±12px) と干渉するため直線化されない
    assert.equal(resBlocked.get("e1")!.bendPoints?.length, 2);

    // 12px以上離せる位置が空いていれば、中央 (x=72) を避けて 12px 境界以上の位置を選ぶ
    const nodeBoxesClear: LayoutNodeBox[] = [
      { id: "n1", x: 0, y: 0, right: 136, bottom: 174 },
      { id: "nTopRight", x: 180, y: 0, right: 316, bottom: 174 },
      { id: "n2", x: 0, y: 476, right: 136, bottom: 650 },
      { id: "nBotLeft", x: -160, y: 476, right: -24, bottom: 650 },
    ];
    const edgesClear: LayoutEdgeRef[] = [
      { id: "e1", fromNodeId: "n1", toNodeId: "n2" },
      { id: "eOther", fromNodeId: "nTopRight", toNodeId: "nBotLeft" },
    ];
    const clearSections = new Map<string, StraightenableSection>([
      [
        "e1",
        {
          startPoint: { x: 58, y: 176 },
          bendPoints: [
            { x: 58, y: 450 },
            { x: 86, y: 450 },
          ],
          endPoint: { x: 86, y: 474 },
        },
      ],
      [
        "eOther",
        {
          startPoint: { x: 248, y: 176 },
          bendPoints: [
            { x: 248, y: 205 },
            { x: 68, y: 205 },
            { x: 68, y: 440 },
            { x: -92, y: 440 },
          ],
          endPoint: { x: -92, y: 474 },
        },
      ],
    ]);
    const resClear = straightenEdgeSections(
      edgesClear,
      clearSections,
      nodeBoxesClear,
      "DOWN"
    );
    const e1Clear = resClear.get("e1")!;
    assert.deepEqual(e1Clear.bendPoints, []);
    assert.ok(Math.abs(e1Clear.startPoint.x - 68) >= 12);
  });

  it("Pass 2 で始点・終点の微小ジョグ(<=2px)のみを取り除く", () => {
    const nodeBoxes: LayoutNodeBox[] = [
      { id: "n4", x: 162, y: 250, right: 298, bottom: 424 },
      { id: "n6", x: 77.5, y: 484, right: 213.5, bottom: 658 },
      { id: "n7", x: 246.5, y: 484, right: 382.5, bottom: 658 },
      { id: "n8", x: 230.5, y: 722, right: 366.5, bottom: 896 },
    ];
    const edges: LayoutEdgeRef[] = [
      { id: "e8", fromNodeId: "n4", toNodeId: "n8" },
    ];
    const sections = new Map<string, StraightenableSection>([
      [
        "e8",
        {
          startPoint: { x: 230, y: 426 },
          bendPoints: [
            { x: 230, y: 456 },
            { x: 229.5, y: 456 },
            { x: 229.5, y: 690 },
            { x: 321.5, y: 690 },
            { x: 321.5, y: 705 },
            { x: 322.5, y: 705 },
          ],
          endPoint: { x: 322.5, y: 720 },
        },
      ],
    ]);

    const res = straightenEdgeSections(edges, sections, nodeBoxes, "DOWN");
    const e8 = res.get("e8")!;
    assert.deepEqual(e8.startPoint, { x: 229.5, y: 426 });
    assert.deepEqual(e8.bendPoints, [
      { x: 229.5, y: 690 },
      { x: 321.5, y: 690 },
    ]);
    assert.deepEqual(e8.endPoint, { x: 321.5, y: 720 });
  });

  it("入力 Map や元の section オブジェクトを変更しない", () => {
    const nodeBoxes: LayoutNodeBox[] = [
      { id: "n1", x: 20, y: 0, right: 156, bottom: 174 },
      { id: "n2", x: 22, y: 238, right: 158, bottom: 412 },
    ];
    const edges: LayoutEdgeRef[] = [
      { id: "e1", fromNodeId: "n1", toNodeId: "n2" },
    ];
    const originalSection: StraightenableSection = {
      startPoint: { x: 88, y: 176 },
      bendPoints: [
        { x: 88, y: 194 },
        { x: 70, y: 194 },
      ],
      endPoint: { x: 70, y: 236 },
    };
    const snapshot = structuredClone(originalSection);
    const sections = new Map<string, StraightenableSection>([
      ["e1", originalSection],
    ]);

    const res = straightenEdgeSections(edges, sections, nodeBoxes, "DOWN");
    assert.deepEqual(sections.get("e1"), snapshot);
    assert.deepEqual(res.get("e1")!.bendPoints, []);
  });

  it("サンプル盤(10曲)のELKレイアウトで直線エッジが増え、ノード干渉や交差増を起こさない", async () => {
    const elk = new ELK();
    const trackIds = [
      "n1",
      "n2",
      "n3",
      "n4",
      "n5",
      "n6",
      "n7",
      "n8",
      "n9",
      "n10",
    ];
    const edges: LayoutEdgeRef[] = [
      { id: "e1", fromNodeId: "n1", toNodeId: "n3" },
      { id: "e2", fromNodeId: "n1", toNodeId: "n4" },
      { id: "e3", fromNodeId: "n2", toNodeId: "n4" },
      { id: "e4", fromNodeId: "n2", toNodeId: "n5" },
      { id: "e5", fromNodeId: "n3", toNodeId: "n6" },
      { id: "e6", fromNodeId: "n3", toNodeId: "n7" },
      { id: "e7", fromNodeId: "n5", toNodeId: "n7" },
      { id: "e8", fromNodeId: "n4", toNodeId: "n8" },
      { id: "e9", fromNodeId: "n6", toNodeId: "n8" },
      { id: "e10", fromNodeId: "n6", toNodeId: "n9" },
      { id: "e11", fromNodeId: "n7", toNodeId: "n10" },
      { id: "e12", fromNodeId: "n9", toNodeId: "n10" },
    ];

    const assignBoundedRows = (
      nodeIds: string[],
      validEdges: LayoutEdgeRef[],
      maxCols: number
    ) => {
      const inDeg = new Map(nodeIds.map((id) => [id, 0]));
      const parents = new Map<string, string[]>(nodeIds.map((id) => [id, []]));
      const children = new Map<string, string[]>(nodeIds.map((id) => [id, []]));
      for (const e of validEdges) {
        inDeg.set(e.toNodeId, (inDeg.get(e.toNodeId) ?? 0) + 1);
        parents.get(e.toNodeId)!.push(e.fromNodeId);
        children.get(e.fromNodeId)!.push(e.toNodeId);
      }
      const gen = new Map<string, number>();
      const rem = new Map(inDeg);
      const queue = nodeIds.filter((id) => inDeg.get(id) === 0);
      for (const id of queue) gen.set(id, 0);
      while (queue.length > 0) {
        const u = queue.shift()!;
        for (const v of children.get(u)!) {
          gen.set(v, Math.max(gen.get(v) ?? 0, (gen.get(u) ?? 0) + 1));
          const next = rem.get(v)! - 1;
          rem.set(v, next);
          if (next === 0) queue.push(v);
        }
      }
      const placedRow = new Map<string, number>();
      const unplaced = new Set(nodeIds);
      let row = 0;
      while (unplaced.size > 0) {
        const ready = [...unplaced].filter((id) =>
          parents
            .get(id)!
            .every((p) => placedRow.has(p) && placedRow.get(p)! < row)
        );
        ready.sort((a, b) => {
          const gd = (gen.get(a) ?? 0) - (gen.get(b) ?? 0);
          if (gd !== 0) return gd;
          if (a === "__add_root__") return 1;
          if (b === "__add_root__") return -1;
          return children.get(b)!.length - children.get(a)!.length;
        });
        for (const id of ready.slice(0, maxCols)) {
          placedRow.set(id, row);
          unplaced.delete(id);
        }
        row += 1;
      }
      return placedRow;
    };

    const configs = [
      { dir: "DOWN" as const, maxCols: 2 },
      { dir: "DOWN" as const, maxCols: 3 },
      { dir: "RIGHT" as const, maxCols: Infinity },
    ];

    for (const cfg of configs) {
      const allIds = [...trackIds, "__add_root__"];
      const rowMap =
        cfg.dir === "DOWN" ? assignBoundedRows(allIds, edges, cfg.maxCols) : null;
      const inBy = new Map<string, string[]>();
      const outBy = new Map<string, string[]>();
      for (const e of edges) {
        inBy.set(e.toNodeId, [...(inBy.get(e.toNodeId) ?? []), e.id]);
        outBy.set(e.fromNodeId, [...(outBy.get(e.fromNodeId) ?? []), e.id]);
      }

      const inSide = cfg.dir === "RIGHT" ? "WEST" : "NORTH";
      const outSide = cfg.dir === "RIGHT" ? "EAST" : "SOUTH";
      const laidOut = await elk.layout({
        id: "lacquer-root",
        layoutOptions:
          cfg.dir === "RIGHT"
            ? {
                "elk.algorithm": "layered",
                "elk.direction": "RIGHT",
                "elk.edgeRouting": "ORTHOGONAL",
                "elk.separateConnectedComponents": "false",
                "elk.aspectRatio": "1.4",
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
        children: allIds.map((id) => ({
          id,
          width: NODE_WIDTH,
          height: NODE_HEIGHT,
          ...(rowMap ? { y: rowMap.get(id)! * 300 } : {}),
          ports: [
            ...(inBy.get(id) ?? []).map((eid, idx) => ({
              id: `in_${eid}`,
              width: 2,
              height: 2,
              layoutOptions: {
                "elk.port.side": inSide,
                "elk.port.index": String(idx),
              },
            })),
            ...(outBy.get(id) ?? []).map((eid, idx) => ({
              id: `out_${eid}`,
              width: 2,
              height: 2,
              layoutOptions: {
                "elk.port.side": outSide,
                "elk.port.index": String(idx),
              },
            })),
          ],
          layoutOptions: {
            "elk.portConstraints": "FIXED_SIDE",
            ...(cfg.dir === "RIGHT" &&
            (id === "n1" || id === "n2" || id === "__add_root__")
              ? { "elk.layered.layering.layerConstraint": "FIRST" }
              : {}),
          },
        })),
        edges: edges.map((e) => ({
          id: e.id,
          sources: [`out_${e.id}`],
          targets: [`in_${e.id}`],
        })),
      });

      const sectionMap = new Map<string, StraightenableSection>();
      for (const e of laidOut.edges ?? []) {
        if (e.sections?.[0]) {
          sectionMap.set(e.id, e.sections[0]);
        }
      }
      const nodeBoxes: LayoutNodeBox[] = (laidOut.children ?? []).map((c) => {
        const x = c.x ?? 0;
        const y = c.y ?? 0;
        return {
          id: c.id,
          x,
          y,
          right: x + (c.width ?? NODE_WIDTH),
          bottom: y + (c.height ?? NODE_HEIGHT),
        };
      });

      const beforeStraight = [...sectionMap.values()].filter(
        (s) => (s.bendPoints?.length ?? 0) === 0
      ).length;
      const beforeCrossings = countAllCrossings(edges, sectionMap);

      const afterMap = straightenEdgeSections(
        edges,
        sectionMap,
        nodeBoxes,
        cfg.dir
      );
      const afterStraight = [...afterMap.values()].filter(
        (s) => (s.bendPoints?.length ?? 0) === 0
      ).length;
      const afterCrossings = countAllCrossings(edges, afterMap);

      assert.ok(
        afterStraight > beforeStraight,
        `${cfg.dir} maxCols=${cfg.maxCols}: expected more straight edges (${beforeStraight} -> ${afterStraight})`
      );
      assert.ok(
        afterCrossings <= beforeCrossings,
        `${cfg.dir} maxCols=${cfg.maxCols}: crossings increased (${beforeCrossings} -> ${afterCrossings})`
      );

      for (const edge of edges) {
        const sec = afterMap.get(edge.id)!;
        const pts = getPoints(sec);
        for (let i = 0; i < pts.length - 1; i++) {
          for (const box of nodeBoxes) {
            if (box.id === edge.fromNodeId || box.id === edge.toNodeId) {
              continue;
            }
            assert.equal(
              segmentIntersectsBox(pts[i], pts[i + 1], box, 0),
              false,
              `${cfg.dir} edge ${edge.id} intersects node ${box.id}`
            );
          }
        }
      }
    }
  });
});
