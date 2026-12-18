export const CASE_COLOR_IDS = [
  "clear",
  "smoke",
  "ivory",
  "vermilion",
  "indigo",
  "moss",
  "amber",
] as const;

export type CaseColorId = (typeof CASE_COLOR_IDS)[number];

export const COVER_STYLE_IDS = [
  "collage",
  "single",
  "jp-obi",
  "washi-wave",
  "ukiyo-moon",
  "showa-grid",
  "vinyl-groove",
  "promo-stamp",
] as const;

export type CoverStyleId = (typeof COVER_STYLE_IDS)[number];

export const DEFAULT_CASE_COLOR: CaseColorId = "clear";
export const DEFAULT_COVER_STYLE: CoverStyleId = "collage";

const CASE_COLOR_SET = new Set<string>(CASE_COLOR_IDS);
const COVER_STYLE_SET = new Set<string>(COVER_STYLE_IDS);

export interface CaseColorSpec {
  id: CaseColorId;
  label: string;
  swatch: string;
  isDark: boolean;
  /** Canvas 2D shell outer gradient stops */
  shellStops: [string, string, string];
  shellBorder: string;
  shellShadowFill: string;
  /** Canvas 2D molded ribbed spine */
  spineBase: string;
  spineRibLight: string;
  spineRibMid: string;
  spineRibDark: string;
  hingeStops: [string, string, string];
  hingeBorder: string;
  /** Vertical spine badge tag */
  badgeBg: string;
  badgeBorder: string;
  badgeText: string;
  /** Accent tint for subtle highlights on Japanese cover styles */
  accentHex: string;
}

export const CASE_COLOR_SPECS: Record<CaseColorId, CaseColorSpec> = {
  clear: {
    id: "clear",
    label: "クリア",
    swatch: "#D8E0EA",
    isDark: false,
    shellStops: [
      "rgba(255, 255, 255, 0.98)",
      "rgba(226, 232, 240, 0.94)",
      "rgba(203, 213, 225, 0.96)",
    ],
    shellBorder: "rgba(17, 24, 39, 0.44)",
    shellShadowFill: "#CBD5E1",
    spineBase: "#D6DCE4",
    spineRibLight: "rgba(255, 255, 255, 0.90)",
    spineRibMid: "rgba(203, 213, 225, 0.70)",
    spineRibDark: "rgba(15, 23, 42, 0.34)",
    hingeStops: [
      "rgba(255, 255, 255, 0.94)",
      "rgba(203, 213, 225, 0.80)",
      "rgba(15, 23, 42, 0.30)",
    ],
    hingeBorder: "rgba(15, 23, 42, 0.34)",
    badgeBg: "rgba(255, 255, 255, 0.90)",
    badgeBorder: "rgba(17, 24, 39, 0.28)",
    badgeText: "#111111",
    accentHex: "#B91C1C",
  },
  smoke: {
    id: "smoke",
    label: "炭黒",
    swatch: "#252930",
    isDark: true,
    shellStops: [
      "rgba(72, 78, 88, 0.97)",
      "rgba(38, 42, 49, 0.96)",
      "rgba(22, 25, 30, 0.98)",
    ],
    shellBorder: "rgba(10, 12, 16, 0.82)",
    shellShadowFill: "#1E2228",
    spineBase: "#1E2127",
    spineRibLight: "rgba(255, 255, 255, 0.24)",
    spineRibMid: "rgba(56, 62, 72, 0.65)",
    spineRibDark: "rgba(5, 7, 10, 0.78)",
    hingeStops: [
      "rgba(118, 126, 138, 0.72)",
      "rgba(44, 49, 57, 0.92)",
      "rgba(10, 12, 16, 0.88)",
    ],
    hingeBorder: "rgba(10, 12, 16, 0.72)",
    badgeBg: "rgba(250, 250, 250, 0.92)",
    badgeBorder: "rgba(17, 24, 39, 0.55)",
    badgeText: "#111111",
    accentHex: "#B91C1C",
  },
  ivory: {
    id: "ivory",
    label: "生成り",
    swatch: "#EAE4D7",
    isDark: false,
    shellStops: [
      "rgba(253, 251, 245, 0.98)",
      "rgba(238, 233, 221, 0.95)",
      "rgba(218, 211, 195, 0.97)",
    ],
    shellBorder: "rgba(68, 59, 46, 0.42)",
    shellShadowFill: "#D9D2C3",
    spineBase: "#E3DDD0",
    spineRibLight: "rgba(255, 254, 250, 0.92)",
    spineRibMid: "rgba(222, 215, 200, 0.76)",
    spineRibDark: "rgba(74, 64, 48, 0.30)",
    hingeStops: [
      "rgba(255, 253, 247, 0.96)",
      "rgba(224, 217, 202, 0.85)",
      "rgba(88, 76, 58, 0.30)",
    ],
    hingeBorder: "rgba(74, 64, 48, 0.34)",
    badgeBg: "rgba(255, 253, 248, 0.94)",
    badgeBorder: "rgba(68, 59, 46, 0.32)",
    badgeText: "#1C1917",
    accentHex: "#A63429",
  },
  vermilion: {
    id: "vermilion",
    label: "朱",
    swatch: "#A33327",
    isDark: true,
    shellStops: [
      "rgba(196, 74, 60, 0.96)",
      "rgba(154, 46, 36, 0.96)",
      "rgba(116, 30, 23, 0.98)",
    ],
    shellBorder: "rgba(72, 18, 14, 0.72)",
    shellShadowFill: "#8E2A20",
    spineBase: "#8D2920",
    spineRibLight: "rgba(255, 214, 206, 0.40)",
    spineRibMid: "rgba(158, 48, 38, 0.70)",
    spineRibDark: "rgba(56, 12, 9, 0.68)",
    hingeStops: [
      "rgba(232, 132, 118, 0.75)",
      "rgba(156, 46, 36, 0.90)",
      "rgba(64, 14, 10, 0.82)",
    ],
    hingeBorder: "rgba(68, 16, 12, 0.65)",
    badgeBg: "rgba(252, 249, 244, 0.94)",
    badgeBorder: "rgba(72, 18, 14, 0.45)",
    badgeText: "#1A1210",
    accentHex: "#A33327",
  },
  indigo: {
    id: "indigo",
    label: "藍",
    swatch: "#263C5E",
    isDark: true,
    shellStops: [
      "rgba(66, 98, 142, 0.96)",
      "rgba(38, 60, 94, 0.96)",
      "rgba(24, 39, 64, 0.98)",
    ],
    shellBorder: "rgba(15, 24, 42, 0.75)",
    shellShadowFill: "#203352",
    spineBase: "#203454",
    spineRibLight: "rgba(214, 228, 250, 0.36)",
    spineRibMid: "rgba(42, 68, 106, 0.70)",
    spineRibDark: "rgba(10, 18, 34, 0.72)",
    hingeStops: [
      "rgba(130, 160, 204, 0.70)",
      "rgba(38, 62, 98, 0.92)",
      "rgba(12, 20, 38, 0.85)",
    ],
    hingeBorder: "rgba(12, 20, 38, 0.68)",
    badgeBg: "rgba(248, 250, 252, 0.94)",
    badgeBorder: "rgba(15, 24, 42, 0.45)",
    badgeText: "#0F172A",
    accentHex: "#263C5E",
  },
  moss: {
    id: "moss",
    label: "深緑",
    swatch: "#2F4A3B",
    isDark: true,
    shellStops: [
      "rgba(74, 110, 90, 0.96)",
      "rgba(47, 74, 59, 0.96)",
      "rgba(30, 49, 39, 0.98)",
    ],
    shellBorder: "rgba(18, 32, 24, 0.75)",
    shellShadowFill: "#284032",
    spineBase: "#294134",
    spineRibLight: "rgba(216, 238, 224, 0.36)",
    spineRibMid: "rgba(52, 82, 65, 0.70)",
    spineRibDark: "rgba(12, 24, 18, 0.72)",
    hingeStops: [
      "rgba(136, 174, 152, 0.70)",
      "rgba(46, 74, 58, 0.92)",
      "rgba(14, 26, 19, 0.84)",
    ],
    hingeBorder: "rgba(14, 26, 19, 0.66)",
    badgeBg: "rgba(248, 250, 248, 0.94)",
    badgeBorder: "rgba(18, 32, 24, 0.45)",
    badgeText: "#132018",
    accentHex: "#2F4A3B",
  },
  amber: {
    id: "amber",
    label: "琥珀",
    swatch: "#96602A",
    isDark: true,
    shellStops: [
      "rgba(188, 130, 68, 0.96)",
      "rgba(148, 96, 42, 0.96)",
      "rgba(108, 66, 26, 0.98)",
    ],
    shellBorder: "rgba(66, 38, 14, 0.72)",
    shellShadowFill: "#845322",
    spineBase: "#825222",
    spineRibLight: "rgba(255, 232, 200, 0.42)",
    spineRibMid: "rgba(154, 100, 44, 0.70)",
    spineRibDark: "rgba(54, 30, 10, 0.68)",
    hingeStops: [
      "rgba(226, 176, 118, 0.76)",
      "rgba(148, 96, 42, 0.90)",
      "rgba(62, 34, 12, 0.82)",
    ],
    hingeBorder: "rgba(62, 34, 12, 0.65)",
    badgeBg: "rgba(253, 250, 244, 0.94)",
    badgeBorder: "rgba(66, 38, 14, 0.45)",
    badgeText: "#1C140C",
    accentHex: "#96602A",
  },
};

export interface CoverStyleSpec {
  id: CoverStyleId;
  label: string;
  description: string;
  /** Uses track artworks from the disc rather than a standalone monochrome illustration */
  usesTrackArtworks: boolean;
  /** Uses a vertical Japanese left-edge Obi strip instead of the bottom horizontal obi */
  usesVerticalObi: boolean;
}

export const COVER_STYLE_SPECS: Record<CoverStyleId, CoverStyleSpec> = {
  collage: {
    id: "collage",
    label: "コラージュ",
    description: "収録曲ジャケの4枚構成",
    usesTrackArtworks: true,
    usesVerticalObi: false,
  },
  single: {
    id: "single",
    label: "シングル",
    description: "1曲目のジャケを大きく表示",
    usesTrackArtworks: true,
    usesVerticalObi: false,
  },
  "jp-obi": {
    id: "jp-obi",
    label: "日本盤・縦帯",
    description: "左側に縦書き帯を巻く和装丁",
    usesTrackArtworks: true,
    usesVerticalObi: true,
  },
  "washi-wave": {
    id: "washi-wave",
    label: "墨波",
    description: "和紙と墨の青海波・落款印",
    usesTrackArtworks: false,
    usesVerticalObi: false,
  },
  "ukiyo-moon": {
    id: "ukiyo-moon",
    label: "月影版画",
    description: "日本の木版画・文庫装丁風",
    usesTrackArtworks: false,
    usesVerticalObi: false,
  },
  "showa-grid": {
    id: "showa-grid",
    label: "昭和活版",
    description: "罫線枠とレトロ活版印刷風",
    usesTrackArtworks: false,
    usesVerticalObi: false,
  },
  "vinyl-groove": {
    id: "vinyl-groove",
    label: "音溝",
    description: "漆黒レコード溝の標本盤",
    usesTrackArtworks: false,
    usesVerticalObi: false,
  },
  "promo-stamp": {
    id: "promo-stamp",
    label: "見本盤",
    description: "曲目印字＋赤い見本盤スタンプ",
    usesTrackArtworks: false,
    usesVerticalObi: false,
  },
};

export function isCaseColorId(value: unknown): value is CaseColorId {
  return typeof value === "string" && CASE_COLOR_SET.has(value);
}

export function isCoverStyleId(value: unknown): value is CoverStyleId {
  return typeof value === "string" && COVER_STYLE_SET.has(value);
}

export function resolveCaseColor(value: unknown): CaseColorId {
  return isCaseColorId(value) ? value : DEFAULT_CASE_COLOR;
}

export function resolveCoverStyle(value: unknown): CoverStyleId {
  return isCoverStyleId(value) ? value : DEFAULT_COVER_STYLE;
}
