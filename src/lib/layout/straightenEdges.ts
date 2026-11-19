type StraightenDirection = "RIGHT" | "DOWN";

export interface Point2D {
  x: number;
  y: number;
}

export interface StraightenableSection {
  startPoint: Point2D;
  endPoint: Point2D;
  bendPoints?: Point2D[];
}

export interface LayoutNodeBox {
  id: string;
  x: number;
  y: number;
  right: number;
  bottom: number;
}

export interface LayoutEdgeRef {
  id: string;
  fromNodeId: string;
  toNodeId: string;
}

const BORDER_MARGIN = 22;
const PORT_MIN_GAP = 18;
const NODE_C_PAD = 14;
const NODE_P_PAD = 4;
const EDGE_PARALLEL_GAP = 12;
const TINY_JOG_MAX = 2;
const EPS = 0.5;

interface AxisHelpers {
  getC: (p: Point2D) => number;
  getP: (p: Point2D) => number;
  mkPt: (c: number, p: number) => Point2D;
  boxCMin: (b: LayoutNodeBox) => number;
  boxCMax: (b: LayoutNodeBox) => number;
  boxPMin: (b: LayoutNodeBox) => number;
  boxPMax: (b: LayoutNodeBox) => number;
}

function createAxisHelpers(direction: StraightenDirection): AxisHelpers {
  if (direction === "DOWN") {
    return {
      getC: (p) => p.x,
      getP: (p) => p.y,
      mkPt: (c, p) => ({ x: c, y: p }),
      boxCMin: (b) => b.x,
      boxCMax: (b) => b.right,
      boxPMin: (b) => b.y,
      boxPMax: (b) => b.bottom,
    };
  }
  return {
    getC: (p) => p.y,
    getP: (p) => p.x,
    mkPt: (c, p) => ({ x: p, y: c }),
    boxCMin: (b) => b.y,
    boxCMax: (b) => b.bottom,
    boxPMin: (b) => b.x,
    boxPMax: (b) => b.right,
  };
}

function getSectionPoints(section: StraightenableSection): Point2D[] {
  return [
    section.startPoint,
    ...(section.bendPoints ?? []),
    section.endPoint,
  ];
}

function cloneSection<TSection extends StraightenableSection>(
  section: TSection
): TSection {
  return {
    ...section,
    startPoint: { ...section.startPoint },
    endPoint: { ...section.endPoint },
    ...(section.bendPoints
      ? { bendPoints: section.bendPoints.map((pt) => ({ ...pt })) }
      : {}),
  };
}

function subtractIntervals(
  intervals: Array<[number, number]>,
  forbidden: Array<[number, number]>
): Array<[number, number]> {
  let result = intervals;
  for (const [fLo, fHi] of forbidden) {
    const next: Array<[number, number]> = [];
    for (const [a, b] of result) {
      if (fHi <= a || fLo >= b) {
        next.push([a, b]);
      } else {
        if (fLo > a) next.push([a, fLo]);
        if (fHi < b) next.push([fHi, b]);
      }
    }
    result = next;
    if (result.length === 0) break;
  }
  return result;
}

/**
 * Post-processes ELK orthogonal edge sections so unobstructed edges between
 * overlapping card borders run straight instead of forming unnecessary jogs.
 */
export function straightenEdgeSections<TSection extends StraightenableSection>(
  edges: readonly LayoutEdgeRef[],
  sectionMap: ReadonlyMap<string, TSection>,
  nodeBoxes: readonly LayoutNodeBox[],
  direction: StraightenDirection
): Map<string, TSection> {
  const axis = createAxisHelpers(direction);
  const { getC, getP, mkPt, boxCMin, boxCMax, boxPMin, boxPMax } = axis;

  const result = new Map<string, TSection>();
  for (const [id, section] of sectionMap.entries()) {
    result.set(id, cloneSection(section));
  }

  const nodeBoxById = new Map<string, LayoutNodeBox>();
  for (const box of nodeBoxes) {
    nodeBoxById.set(box.id, box);
  }

  const outByNode = new Map<string, string[]>();
  const inByNode = new Map<string, string[]>();
  for (const edge of edges) {
    if (!result.has(edge.id)) continue;
    const outList = outByNode.get(edge.fromNodeId) ?? [];
    outList.push(edge.id);
    outByNode.set(edge.fromNodeId, outList);

    const inList = inByNode.get(edge.toNodeId) ?? [];
    inList.push(edge.id);
    inByNode.set(edge.toNodeId, inList);
  }

  const siblingInterval = (
    edgeId: string,
    siblingIds: readonly string[],
    getEndpointC: (s: TSection) => number,
    box: LayoutNodeBox
  ): [number, number] => {
    const curSection = result.get(edgeId)!;
    const cur = getEndpointC(curSection);
    // Preserve ELK's existing endpoint when a dense node already placed a port closer to a corner.
    let lo = Math.min(boxCMin(box) + BORDER_MARGIN, cur);
    let hi = Math.max(boxCMax(box) - BORDER_MARGIN, cur);

    let leftSib = -Infinity;
    let rightSib = Infinity;
    for (const sid of siblingIds) {
      if (sid === edgeId) continue;
      const sibSection = result.get(sid);
      if (!sibSection) continue;
      const sc = getEndpointC(sibSection);
      if (sc < cur && sc > leftSib) leftSib = sc;
      if (sc > cur && sc < rightSib) rightSib = sc;
    }

    if (Number.isFinite(leftSib)) {
      const gap = Math.min(PORT_MIN_GAP, cur - leftSib);
      lo = Math.max(lo, leftSib + gap);
    }
    if (Number.isFinite(rightSib)) {
      const gap = Math.min(PORT_MIN_GAP, rightSib - cur);
      hi = Math.min(hi, rightSib - gap);
    }

    return [lo, hi];
  };

  const countCrossingsOfSegment = (
    c: number,
    pStart: number,
    pEnd: number,
    excludeEdgeId: string
  ): number => {
    const pMin = Math.min(pStart, pEnd);
    const pMax = Math.max(pStart, pEnd);
    let crossings = 0;

    for (const other of edges) {
      if (other.id === excludeEdgeId) continue;
      const os = result.get(other.id);
      if (!os) continue;
      const opts = getSectionPoints(os);
      for (let i = 0; i < opts.length - 1; i++) {
        const oa = opts[i];
        const ob = opts[i + 1];
        const opa = getP(oa);
        const opb = getP(ob);
        if (Math.abs(opa - opb) <= EPS) {
          const op = (opa + opb) / 2;
          const ocMin = Math.min(getC(oa), getC(ob));
          const ocMax = Math.max(getC(oa), getC(ob));
          if (op > pMin + 1 && op < pMax - 1 && c > ocMin + 1 && c < ocMax - 1) {
            crossings += 1;
          }
        }
      }
    }

    return crossings;
  };

  const countCrossingsOfPolyline = (
    pts: readonly Point2D[],
    excludeEdgeId: string
  ): number => {
    let crossings = 0;

    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const ca = getC(a);
      const cb = getC(b);
      const pa = getP(a);
      const pb = getP(b);
      const isPrimary = Math.abs(ca - cb) <= EPS;
      const isCross = Math.abs(pa - pb) <= EPS;
      if (!isPrimary && !isCross) continue;

      for (const other of edges) {
        if (other.id === excludeEdgeId) continue;
        const os = result.get(other.id);
        if (!os) continue;
        const opts = getSectionPoints(os);
        for (let j = 0; j < opts.length - 1; j++) {
          const oa = opts[j];
          const ob = opts[j + 1];
          const oca = getC(oa);
          const ocb = getC(ob);
          const opa = getP(oa);
          const opb = getP(ob);

          if (isPrimary && Math.abs(opa - opb) <= EPS) {
            const c = (ca + cb) / 2;
            const pMin = Math.min(pa, pb);
            const pMax = Math.max(pa, pb);
            const op = (opa + opb) / 2;
            const ocMin = Math.min(oca, ocb);
            const ocMax = Math.max(oca, ocb);
            if (
              op > pMin + 1 &&
              op < pMax - 1 &&
              c > ocMin + 1 &&
              c < ocMax - 1
            ) {
              crossings += 1;
            }
          } else if (isCross && Math.abs(oca - ocb) <= EPS) {
            const p = (pa + pb) / 2;
            const cMin = Math.min(ca, cb);
            const cMax = Math.max(ca, cb);
            const oc = (oca + ocb) / 2;
            const opMin = Math.min(opa, opb);
            const opMax = Math.max(opa, opb);
            if (
              p > opMin + 1 &&
              p < opMax - 1 &&
              oc > cMin + 1 &&
              oc < cMax - 1
            ) {
              crossings += 1;
            }
          }
        }
      }
    }

    return crossings;
  };

  const collectForbiddenCorridors = (
    edge: LayoutEdgeRef,
    pStart: number,
    pEnd: number
  ): Array<[number, number]> => {
    const pMin = Math.min(pStart, pEnd);
    const pMax = Math.max(pStart, pEnd);
    const forbidden: Array<[number, number]> = [];

    for (const box of nodeBoxes) {
      if (box.id === edge.fromNodeId || box.id === edge.toNodeId) continue;
      if (boxPMax(box) > pMin + NODE_P_PAD && boxPMin(box) < pMax - NODE_P_PAD) {
        forbidden.push([boxCMin(box) - NODE_C_PAD, boxCMax(box) + NODE_C_PAD]);
      }
    }

    for (const other of edges) {
      if (other.id === edge.id) continue;
      const os = result.get(other.id);
      if (!os) continue;
      const opts = getSectionPoints(os);
      for (let i = 0; i < opts.length - 1; i++) {
        const a = opts[i];
        const b = opts[i + 1];
        const ca = getC(a);
        const cb = getC(b);
        if (Math.abs(ca - cb) <= EPS) {
          const oc = (ca + cb) / 2;
          const pa = getP(a);
          const pb = getP(b);
          const opMin = Math.min(pa, pb);
          const opMax = Math.max(pa, pb);
          if (opMax > pMin + 1 && opMin < pMax - 1) {
            forbidden.push([oc - EDGE_PARALLEL_GAP, oc + EDGE_PARALLEL_GAP]);
          }
        }
      }
    }

    return forbidden;
  };

  // Pass 1: Straighten smaller cross-axis cranks first while their corridors are uncluttered.
  const ordered = [...edges]
    .filter((edge) => result.has(edge.id))
    .sort((a, b) => {
      const sa = result.get(a.id)!;
      const sb = result.get(b.id)!;
      return (
        Math.abs(getC(sa.startPoint) - getC(sa.endPoint)) -
        Math.abs(getC(sb.startPoint) - getC(sb.endPoint))
      );
    });

  for (const edge of ordered) {
    const section = result.get(edge.id);
    if (!section || !section.bendPoints || section.bendPoints.length === 0) {
      continue;
    }

    const srcBox = nodeBoxById.get(edge.fromNodeId);
    const tgtBox = nodeBoxById.get(edge.toNodeId);
    if (!srcBox || !tgtBox) continue;

    const pStart = getP(section.startPoint);
    const pEnd = getP(section.endPoint);
    if (pEnd <= pStart + 4) continue;

    const outSibs = outByNode.get(edge.fromNodeId) ?? [];
    const inSibs = inByNode.get(edge.toNodeId) ?? [];

    const [srcLo, srcHi] = siblingInterval(
      edge.id,
      outSibs,
      (s) => getC(s.startPoint),
      srcBox
    );
    const [tgtLo, tgtHi] = siblingInterval(
      edge.id,
      inSibs,
      (s) => getC(s.endPoint),
      tgtBox
    );

    const lo = Math.max(srcLo, tgtLo);
    const hi = Math.min(srcHi, tgtHi);
    if (lo > hi) continue;

    const forbidden = collectForbiddenCorridors(edge, pStart, pEnd);
    const allowed = subtractIntervals([[lo, hi]], forbidden);
    if (allowed.length === 0) continue;

    const origSrcC = getC(section.startPoint);
    const origTgtC = getC(section.endPoint);
    const pref =
      outSibs.length === 1 && inSibs.length > 1
        ? origTgtC
        : inSibs.length === 1 && outSibs.length > 1
          ? origSrcC
          : (origSrcC + origTgtC) / 2;

    const rawCandidates = [
      pref,
      origTgtC,
      origSrcC,
      (origSrcC + origTgtC) / 2,
    ];
    const candidates: number[] = [];
    for (const [a, b] of allowed) {
      for (const rc of rawCandidates) {
        candidates.push(Math.min(b, Math.max(a, rc)));
      }
      candidates.push((a + b) / 2);
    }

    const oldCrossings = countCrossingsOfPolyline(
      getSectionPoints(section),
      edge.id
    );
    let bestC: number | null = null;
    let bestScore = Infinity;

    for (const c of candidates) {
      const cr = countCrossingsOfSegment(c, pStart, pEnd, edge.id);
      if (cr > oldCrossings) continue;
      const score = cr * 1000 + Math.abs(c - pref);
      if (score < bestScore) {
        bestScore = score;
        bestC = c;
      }
    }

    if (bestC !== null) {
      const cleanC = Math.round(bestC * 100) / 100;
      result.set(edge.id, {
        ...section,
        startPoint: mkPt(cleanC, pStart),
        endPoint: mkPt(cleanC, pEnd),
        bendPoints: [],
      });
    }
  }

  // Pass 2: Collapse sub-pixel/micro stub jogs on remaining multi-bend edges.
  for (const edge of edges) {
    const section = result.get(edge.id);
    if (!section || !section.bendPoints || section.bendPoints.length < 2) {
      continue;
    }

    const srcBox = nodeBoxById.get(edge.fromNodeId);
    const tgtBox = nodeBoxById.get(edge.toNodeId);
    if (!srcBox || !tgtBox) continue;

    const outSibs = outByNode.get(edge.fromNodeId) ?? [];
    const inSibs = inByNode.get(edge.toNodeId) ?? [];

    let startPoint = { ...section.startPoint };
    let endPoint = { ...section.endPoint };
    let bendPoints = section.bendPoints.map((pt) => ({ ...pt }));
    let changed = false;

    const ptsStart = [startPoint, ...bendPoints, endPoint];
    if (ptsStart.length >= 4) {
      const [p0, p1, p2, p3] = ptsStart;
      const c0 = getC(p0);
      const c1 = getC(p1);
      const c2 = getC(p2);
      const c3 = getC(p3);
      const p0P = getP(p0);
      const p1P = getP(p1);
      const p2P = getP(p2);

      const isStubJog =
        Math.abs(c0 - c1) <= EPS &&
        Math.abs(p1P - p2P) <= EPS &&
        Math.abs(c2 - c3) <= EPS &&
        Math.abs(c2 - c0) > 0 &&
        Math.abs(c2 - c0) <= TINY_JOG_MAX;

      if (isStubJog) {
        const [srcLo, srcHi] = siblingInterval(
          edge.id,
          outSibs,
          (s) => getC(s.startPoint),
          srcBox
        );
        const forbidden = collectForbiddenCorridors(edge, p0P, p1P);
        const allowed = subtractIntervals([[srcLo, srcHi]], forbidden);
        const isAllowed = allowed.some(
          ([a, b]) => c2 >= a - 1e-6 && c2 <= b + 1e-6
        );
        const oldCrossings = countCrossingsOfPolyline(ptsStart, edge.id);
        const nextStart = mkPt(c2, p0P);
        const candidatePts = [nextStart, ...ptsStart.slice(3)];
        const newCrossings = countCrossingsOfPolyline(candidatePts, edge.id);

        if (isAllowed && newCrossings <= oldCrossings) {
          startPoint = nextStart;
          bendPoints = bendPoints.slice(2);
          changed = true;
        }
      }
    }

    const ptsEnd = [startPoint, ...bendPoints, endPoint];
    if (ptsEnd.length >= 4) {
      const len = ptsEnd.length;
      const q0 = ptsEnd[len - 4];
      const q1 = ptsEnd[len - 3];
      const q2 = ptsEnd[len - 2];
      const q3 = ptsEnd[len - 1];
      const c0 = getC(q0);
      const c1 = getC(q1);
      const c2 = getC(q2);
      const c3 = getC(q3);
      const q1P = getP(q1);
      const q2P = getP(q2);
      const q3P = getP(q3);

      const isEndJog =
        Math.abs(c0 - c1) <= EPS &&
        Math.abs(q1P - q2P) <= EPS &&
        Math.abs(c2 - c3) <= EPS &&
        Math.abs(c0 - c3) > 0 &&
        Math.abs(c0 - c3) <= TINY_JOG_MAX;

      if (isEndJog) {
        const [tgtLo, tgtHi] = siblingInterval(
          edge.id,
          inSibs,
          (s) => getC(s.endPoint),
          tgtBox
        );
        const forbidden = collectForbiddenCorridors(edge, q2P, q3P);
        const allowed = subtractIntervals([[tgtLo, tgtHi]], forbidden);
        const isAllowed = allowed.some(
          ([a, b]) => c0 >= a - 1e-6 && c0 <= b + 1e-6
        );
        const oldCrossings = countCrossingsOfPolyline(ptsEnd, edge.id);
        const nextEnd = mkPt(c0, q3P);
        const candidatePts = [...ptsEnd.slice(0, len - 3), nextEnd];
        const newCrossings = countCrossingsOfPolyline(candidatePts, edge.id);

        if (isAllowed && newCrossings <= oldCrossings) {
          endPoint = nextEnd;
          bendPoints = bendPoints.slice(0, -2);
          changed = true;
        }
      }
    }

    if (changed) {
      result.set(edge.id, {
        ...section,
        startPoint,
        endPoint,
        bendPoints,
      });
    }
  }

  return result;
}
