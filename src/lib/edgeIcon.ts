import type { RouteCategory } from "../types/lacquer";

export const EDGE_ICON_IDS = [
  "roots",
  "sound",
  "voice",
  "mood",
  "night",
  "rain",
  "impact",
  "heat",
  "heart",
  "chance",
  "memory",
  "dig",
] as const;

export type EdgeIconId = (typeof EDGE_ICON_IDS)[number];

export const DEFAULT_EDGE_ICON: EdgeIconId = "roots";
export const LEGACY_SERENDIPITY_ICON: EdgeIconId = "chance";

export interface EdgeIconSpec {
  id: EdgeIconId;
  label: string;
}

export const EDGE_ICON_PRESETS: readonly EdgeIconSpec[] = [
  { id: "roots", label: "影響・系譜" },
  { id: "sound", label: "音・グルーヴ" },
  { id: "voice", label: "声・言葉" },
  { id: "mood", label: "空気・ムード" },
  { id: "night", label: "夜・余韻" },
  { id: "rain", label: "雨・哀愁" },
  { id: "impact", label: "衝撃・転換" },
  { id: "heat", label: "熱量・高揚" },
  { id: "heart", label: "感情・好き" },
  { id: "chance", label: "偶然の出会い" },
  { id: "memory", label: "記憶・シーン" },
  { id: "dig", label: "盤・ディグ" },
] as const;

const EDGE_ICON_SET = new Set<string>(EDGE_ICON_IDS);

const EDGE_ICON_LABEL_MAP: Record<EdgeIconId, string> = {
  roots: "影響・系譜",
  sound: "音・グルーヴ",
  voice: "声・言葉",
  mood: "空気・ムード",
  night: "夜・余韻",
  rain: "雨・哀愁",
  impact: "衝撃・転換",
  heat: "熱量・高揚",
  heart: "感情・好き",
  chance: "偶然の出会い",
  memory: "記憶・シーン",
  dig: "盤・ディグ",
};

export function isEdgeIconId(value: unknown): value is EdgeIconId {
  return typeof value === "string" && EDGE_ICON_SET.has(value);
}

export function getDefaultIconForCategory(
  category?: RouteCategory
): EdgeIconId {
  return category === "serendipity"
    ? LEGACY_SERENDIPITY_ICON
    : DEFAULT_EDGE_ICON;
}

export function resolveEdgeIcon(edge: {
  icon?: string;
  category?: RouteCategory;
}): EdgeIconId {
  if (isEdgeIconId(edge.icon)) return edge.icon;
  return getDefaultIconForCategory(edge.category);
}

export function getEdgeIconLabel(icon: EdgeIconId): string {
  return EDGE_ICON_LABEL_MAP[icon];
}
