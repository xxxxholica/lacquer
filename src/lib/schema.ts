import { z } from "zod";
import {
  MAX_DISC_EDGES,
  MAX_DISC_GROOVES,
  MAX_EDGE_NOTE_LENGTH,
  MAX_NOTE_LENGTH,
  MAX_ROOT_GROOVES,
  MAX_TOTAL_GROOVES,
} from "../constants/presets.ts";
import { hasAnyCycle, normalizeOrphanRoots } from "./dag.ts";
import {
  DISC_PLATE_INDICES,
  resolveNodeDiscIndex,
} from "./discPlates.ts";
import {
  CASE_COLOR_IDS,
  COVER_STYLE_IDS,
  normalizeLegacyCoverStyle,
} from "./discTheme.ts";
import { EDGE_ICON_IDS } from "./edgeIcon.ts";
import { FEATURED_LABEL_IDS } from "./featuredTrack.ts";
import { isValidHandle } from "./handle.ts";
import {
  MAX_PHRASE_SLOT_LENGTH,
  normalizeTrackPhrase,
} from "./trackPhrase.ts";
import {
  isSafeAvatarUrl,
  isSafeHttpsUrl,
  isValidItunesTrackId,
  MAX_AVATAR_DATA_URL_LENGTH,
} from "./urlSafety.ts";
import { YOUTUBE_ID_REGEX } from "./youtube.ts";
import type { LacquerDisc, LacquerEdge, TrackNode } from "../types/lacquer";

const ITUNES_ID_REGEX = /^[A-Za-z0-9_-]{1,64}$/;
export const MAX_DISC_JSON_LENGTH = 300_000;

const optionalHttpsUrlSchema = z
  .string()
  .trim()
  .max(2048)
  .optional()
  .transform((v) => (v ? v : undefined))
  .refine(
    (v) => v === undefined || isSafeHttpsUrl(v),
    "URLはhttps形式のみ対応しています"
  );

const optionalAvatarUrlSchema = z
  .string()
  .trim()
  .max(MAX_AVATAR_DATA_URL_LENGTH)
  .optional()
  .transform((v) => (v ? v : undefined))
  .refine(
    (v) => v === undefined || isSafeAvatarUrl(v),
    "アイコンURLまたはプリセット指定が不正です"
  );

const PhraseRowSchema = z.tuple([
  z.string().max(MAX_PHRASE_SLOT_LENGTH),
  z.string().max(MAX_PHRASE_SLOT_LENGTH),
  z.string().max(MAX_PHRASE_SLOT_LENGTH),
]);

const TrackNodeSchema = z
  .object({
    id: z.string().trim().min(1).max(64),
    sourceType: z.enum(["itunes", "youtube"]),
    sourceId: z.string().trim().min(1).max(64),
    title: z.string().trim().min(1).max(200),
    artist: z.string().trim().min(1).max(200),
    year: z.string().trim().min(1).max(12),
    artworkUrl: z
      .string()
      .trim()
      .max(2048)
      .refine(
        (v) => v === "" || isSafeHttpsUrl(v),
        "画像URLはhttps形式のみ対応しています"
      ),
    artworkSourceId: z
      .string()
      .trim()
      .max(64)
      .optional()
      .transform((v) => (v ? v : undefined))
      .refine(
        (v) => v === undefined || isValidItunesTrackId(v),
        "ジャケット用iTunesトラックIDの形式が不正です"
      ),
    previewUrl: optionalHttpsUrlSchema,
    youtubeUrl: optionalHttpsUrlSchema,
    externalUrl: optionalHttpsUrlSchema,
    discIndex: z.union([z.literal(0), z.literal(1), z.literal(2)]).optional(),
    isRoot: z.boolean(),
    phrase: z
      .tuple([PhraseRowSchema, PhraseRowSchema, PhraseRowSchema])
      .optional(),
    note: z.string().max(MAX_NOTE_LENGTH),
    createdAt: z.string().trim().min(1).max(64),
  })
  .superRefine((node, ctx) => {
    if (node.sourceType === "youtube" && !YOUTUBE_ID_REGEX.test(node.sourceId)) {
      ctx.addIssue({
        code: "custom",
        path: ["sourceId"],
        message: "YouTubeの動画ID形式が不正です",
      });
    } else if (
      node.sourceType === "itunes" &&
      !ITUNES_ID_REGEX.test(node.sourceId)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["sourceId"],
        message: "iTunesのトラックID形式が不正です",
      });
    }
  });

const LacquerEdgeSchema = z.object({
  id: z.string().trim().min(1).max(64),
  fromNodeId: z.string().trim().min(1).max(64),
  toNodeId: z.string().trim().min(1).max(64),
  category: z.enum(["structural", "serendipity"]).optional().default("structural"),
  icon: z.enum(EDGE_ICON_IDS).optional(),
  note: z.string().max(MAX_EDGE_NOTE_LENGTH).optional().default(""),
});

const LacquerDiscSchema = z
  .object({
    username: z
      .string()
      .trim()
      .min(1, "ユーザー名は必須です")
      .max(32, "ユーザー名は32文字以内で入力してください")
      .refine(
        isValidHandle,
        "ユーザー名は半角英数字と _ - のみ、予約語以外で指定してください"
      ),
    bio: z.string().max(160).optional(),
    avatarUrl: optionalAvatarUrlSchema,
    caseColor: z.enum(CASE_COLOR_IDS).optional(),
    coverStyle: z.preprocess(
      normalizeLegacyCoverStyle,
      z.enum(COVER_STYLE_IDS).optional()
    ),
    featuredNodeId: z.string().trim().min(1).max(64).optional(),
    featuredLabel: z.enum(FEATURED_LABEL_IDS).optional(),
    nodes: z
      .array(TrackNodeSchema)
      .max(MAX_TOTAL_GROOVES, `曲数は最大${MAX_TOTAL_GROOVES}曲までです`),
    edges: z
      .array(LacquerEdgeSchema)
      .max(MAX_DISC_EDGES, "接続数が上限を超えています"),
    updatedAt: z.string().trim().min(1).max(64),
  })
  .superRefine((disc, ctx) => {
    const nodeIds = new Set<string>();
    const nodePlateMap = new Map<string, number>();
    const plateCounts = [0, 0, 0];
    for (const node of disc.nodes) {
      if (nodeIds.has(node.id)) {
        ctx.addIssue({
          code: "custom",
          message: `重複したノードID (${node.id}) が含まれています`,
        });
      }
      nodeIds.add(node.id);
      const plate = resolveNodeDiscIndex(node);
      nodePlateMap.set(node.id, plate);
      plateCounts[plate] += 1;
    }

    for (const plate of DISC_PLATE_INDICES) {
      if (plateCounts[plate] > MAX_DISC_GROOVES) {
        ctx.addIssue({
          code: "custom",
          message: `DISC ${plate + 1} の曲数は最大${MAX_DISC_GROOVES}曲までです`,
        });
      }
    }

    const edgeIds = new Set<string>();
    const edgePairs = new Set<string>();
    for (const edge of disc.edges) {
      if (edgeIds.has(edge.id)) {
        ctx.addIssue({
          code: "custom",
          message: `重複したエッジID (${edge.id}) が含まれています`,
        });
      }
      edgeIds.add(edge.id);
      if (!nodeIds.has(edge.fromNodeId) || !nodeIds.has(edge.toNodeId)) {
        ctx.addIssue({
          code: "custom",
          message: `存在しないノードを参照しているエッジ (${edge.id}) があります`,
        });
      }
      if (
        nodePlateMap.get(edge.fromNodeId) !== nodePlateMap.get(edge.toNodeId)
      ) {
        ctx.addIssue({
          code: "custom",
          message: `異なるDISC間の接続 (${edge.id}) はできません`,
        });
      }
      if (edge.fromNodeId === edge.toNodeId) {
        ctx.addIssue({
          code: "custom",
          message: "同一曲への自己ループは禁止されています",
        });
      }
      const pairKey = `${edge.fromNodeId}->${edge.toNodeId}`;
      if (edgePairs.has(pairKey)) {
        ctx.addIssue({
          code: "custom",
          message: `重複した接続ペア (${pairKey}) があります`,
        });
      }
      edgePairs.add(pairKey);
    }

    if (hasAnyCycle(disc.nodes, disc.edges)) {
      ctx.addIssue({
        code: "custom",
        message: "系譜グラフに循環が含まれています",
      });
    }
  });

type DiscValidationResult =
  | { success: true; data: LacquerDisc }
  | { success: false; error: string };

export function validateDiscObject(input: unknown): DiscValidationResult {
  const parsed = LacquerDiscSchema.safeParse(input);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return {
      success: false,
      error: firstIssue
        ? `${firstIssue.path.join(".") || "disc"}: ${firstIssue.message}`
        : "JSONスキーマが不正です",
    };
  }

  const normalizedEdges: LacquerEdge[] = parsed.data.edges.map((edge) => ({
    id: edge.id,
    fromNodeId: edge.fromNodeId,
    toNodeId: edge.toNodeId,
    category: edge.category,
    ...(edge.icon ? { icon: edge.icon } : {}),
    note: edge.note.trim().slice(0, MAX_EDGE_NOTE_LENGTH),
  }));

  const normalizedNodes: TrackNode[] = normalizeOrphanRoots(
    parsed.data.nodes.map((node) => {
      const normalizedPlate =
        node.discIndex === 1 || node.discIndex === 2
          ? node.discIndex
          : undefined;
      const normalizedPhrase = normalizeTrackPhrase(node.phrase);
      const base: TrackNode = {
        ...node,
        artworkSourceId:
          node.sourceType === "youtube" && node.artworkSourceId
            ? node.artworkSourceId
            : undefined,
        ...(normalizedPlate ? { discIndex: normalizedPlate } : { discIndex: undefined }),
        ...(normalizedPhrase ? { phrase: normalizedPhrase } : { phrase: undefined }),
      };
      if (!base.artworkSourceId) delete base.artworkSourceId;
      if (base.discIndex === undefined) delete base.discIndex;
      if (base.phrase === undefined) delete base.phrase;
      return base;
    }),
    normalizedEdges
  );

  for (const plate of DISC_PLATE_INDICES) {
    const plateRootCount = normalizedNodes.filter(
      (n) => resolveNodeDiscIndex(n) === plate && n.isRoot
    ).length;
    if (plateRootCount > MAX_ROOT_GROOVES) {
      return {
        success: false,
        error: `nodes: DISC ${plate + 1} の原点は最大${MAX_ROOT_GROOVES}曲までです`,
      };
    }
  }

  const validFeaturedNodeId =
    parsed.data.featuredNodeId &&
    normalizedNodes.some((n) => n.id === parsed.data.featuredNodeId)
      ? parsed.data.featuredNodeId
      : undefined;

  const normalized: LacquerDisc = {
    username: parsed.data.username,
    bio: parsed.data.bio,
    avatarUrl: parsed.data.avatarUrl,
    ...(parsed.data.caseColor ? { caseColor: parsed.data.caseColor } : {}),
    ...(parsed.data.coverStyle ? { coverStyle: parsed.data.coverStyle } : {}),
    ...(validFeaturedNodeId ? { featuredNodeId: validFeaturedNodeId } : {}),
    ...(parsed.data.featuredLabel
      ? { featuredLabel: parsed.data.featuredLabel }
      : {}),
    nodes: normalizedNodes,
    updatedAt: parsed.data.updatedAt,
    edges: normalizedEdges,
  };

  return { success: true, data: normalized };
}
