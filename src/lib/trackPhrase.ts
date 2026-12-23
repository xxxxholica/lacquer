import type { TrackPhraseRow, TrackPhraseRows } from "../types/lacquer";

export const MAX_PHRASE_SLOT_LENGTH = 16;

// 表示偽装を防ぐため C0/C1/DEL 制御文字と Unicode 双方向制御文字を除去する
const UNSAFE_PHRASE_CHARS_REGEX =
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;

interface TrackPhraseBlankSpec {
  index: 0 | 1 | 2;
  placeholder: string;
  ariaLabel: string;
  presets: readonly string[];
}

interface TrackPhraseRowSpec {
  index: 0 | 1 | 2;
  label: string;
  /** 空欄 0-1 間・1-2 間に挿入する固定助詞 [間0-1, 間1-2] */
  connectors: readonly [string, string];
  blanks: readonly [
    TrackPhraseBlankSpec,
    TrackPhraseBlankSpec,
    TrackPhraseBlankSpec,
  ];
}

export const TRACK_PHRASE_ROWS: readonly [
  TrackPhraseRowSpec,
  TrackPhraseRowSpec,
  TrackPhraseRowSpec,
] = [
  {
    index: 0,
    label: "出会い",
    connectors: ["", ""],
    blanks: [
      {
        index: 0,
        placeholder: "いつ頃",
        ariaLabel: "いつ頃出会ったか",
        presets: [
          "学生時代に",
          "高校のとき",
          "子どもの頃",
          "昔",
          "つい最近",
          "ある夜に",
          "ふとした瞬間に",
          "季節の変わり目に",
          "少し疲れていた頃",
          "新生活の頃",
          "去年の夏に",
          "あの頃",
        ],
      },
      {
        index: 1,
        placeholder: "どこで・誰から",
        ariaLabel: "どこで・誰から知ったか",
        presets: [
          "友達に勧められて",
          "好きな人の影響で",
          "深夜のYouTubeで",
          "偶然のシャッフルで",
          "別の曲から辿って",
          "アニメ・映画で",
          "ライブの現場で",
          "SNSで見かけて",
          "ラジオから流れて",
          "お店・街中で流れて",
          "ジャケ買いして",
          "ゲームのBGMで",
        ],
      },
      {
        index: 2,
        placeholder: "どう出会った",
        ariaLabel: "出会ったときの印象",
        presets: [
          "出会った",
          "ひと耳惚れした",
          "心を掴まれた",
          "衝撃を受けた",
          "一気にハマった",
          "忘れられなくなった",
          "何度も聴き返した",
          "救われた",
          "鳥肌が立った",
          "世界が広がった",
          "静かに刺さった",
          "虜になった",
        ],
      },
    ],
  },
  {
    index: 1,
    label: "シーン",
    connectors: ["に", ""],
    blanks: [
      {
        index: 0,
        placeholder: "いつ",
        ariaLabel: "いつ聴きたいか",
        presets: [
          "眠れない夜",
          "雨の帰り道",
          "静かな朝",
          "夕暮れ時",
          "深夜のドライブ",
          "少し疲れた日",
          "夏の終わり",
          "冬の夜",
          "休日の午後",
          "夜明け前",
          "旅の途中",
          "新しい一歩の前",
        ],
      },
      {
        index: 1,
        placeholder: "誰と・どう",
        ariaLabel: "誰と・どんな風に聴きたいか",
        presets: [
          "ひとりで",
          "好きな人と",
          "恋人と",
          "友達と",
          "大切な人と",
          "誰にも言わずに",
          "目を閉じて",
          "イヤホンをして",
          "歩きながら",
          "ぼんやりしながら",
          "窓の外を見ながら",
          "灯りを落として",
        ],
      },
      {
        index: 2,
        placeholder: "どう聴きたい",
        ariaLabel: "どう聴きたいか",
        presets: [
          "静かに浸りたい",
          "一緒に聴きたい",
          "ずっと繰り返したい",
          "音量を上げたい",
          "余韻に浸りたい",
          "夜を明かしたい",
          "ただ流しておきたい",
          "音に溶けたい",
          "背中を押されたい",
          "気持ちを切り替えたい",
          "ゆっくり眠りたい",
          "心をほどきたい",
        ],
      },
    ],
  },
  {
    index: 2,
    label: "惹かれた点",
    connectors: ["の", "が"],
    blanks: [
      {
        index: 0,
        placeholder: "どこ",
        ariaLabel: "曲のどの要素に惹かれたか",
        presets: [
          "イントロ",
          "歌声",
          "メロディ",
          "歌詞",
          "ベースライン",
          "ドラム",
          "ギター",
          "サビ",
          "間奏",
          "アウトロ",
          "コーラス",
          "音像",
        ],
      },
      {
        index: 1,
        placeholder: "どんな質感",
        ariaLabel: "どんな質感か",
        presets: [
          "静けさ",
          "ざらつき",
          "うねり",
          "切なさ",
          "浮遊感",
          "温度",
          "透明感",
          "疾走感",
          "余白",
          "揺らぎ",
          "爆発力",
          "懐かしさ",
        ],
      },
      {
        index: 2,
        placeholder: "どう刺さる",
        ariaLabel: "どう響くか",
        presets: [
          "心を掴む",
          "忘れられない",
          "クセになる",
          "たまらなく好き",
          "夜に溶ける",
          "景色を変える",
          "胸に残る",
          "一気に引き込む",
          "ずっと離れない",
          "何度でも響く",
          "身体を揺らす",
          "世界を広げる",
        ],
      },
    ],
  },
] as const;

export function createEmptyTrackPhraseRows(): TrackPhraseRows {
  return [
    ["", "", ""],
    ["", "", ""],
    ["", "", ""],
  ];
}

export function cloneTrackPhraseRows(
  rows: TrackPhraseRows | undefined
): TrackPhraseRows {
  if (!rows) return createEmptyTrackPhraseRows();
  return [
    [rows[0][0], rows[0][1], rows[0][2]],
    [rows[1][0], rows[1][1], rows[1][2]],
    [rows[2][0], rows[2][1], rows[2][2]],
  ];
}

// 入力途中の末尾スペースを消さないため trim せず制御文字のみ除去する
export function sanitizePhraseDraftInput(raw: string): string {
  return raw
    .replace(/[\r\n]+/g, " ")
    .replace(UNSAFE_PHRASE_CHARS_REGEX, "")
    .slice(0, MAX_PHRASE_SLOT_LENGTH);
}

export function sanitizePhraseSlot(raw: string): string {
  return sanitizePhraseDraftInput(raw).trim();
}

export function isCustomPhraseValue(
  rowIndex: 0 | 1 | 2,
  blankIndex: 0 | 1 | 2,
  value: string
): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  return !TRACK_PHRASE_ROWS[rowIndex].blanks[blankIndex].presets.includes(
    trimmed
  );
}

// 疎配列・次元不一致・文字数超過を弾くため hasOwnProperty 付きで 3x3 構造を厳密検証する
export function isValidRawTrackPhrase(raw: unknown): boolean {
  if (!Array.isArray(raw) || raw.length !== 3) return false;
  for (let r = 0; r < 3; r += 1) {
    if (!Object.prototype.hasOwnProperty.call(raw, r)) return false;
    const row = raw[r];
    if (!Array.isArray(row) || row.length !== 3) return false;
    for (let c = 0; c < 3; c += 1) {
      if (!Object.prototype.hasOwnProperty.call(row, c)) return false;
      const slot = row[c];
      if (typeof slot !== "string" || slot.length > MAX_PHRASE_SLOT_LENGTH) {
        return false;
      }
    }
  }
  return true;
}

function cleanPhraseRow(raw: unknown): TrackPhraseRow | null {
  if (!Array.isArray(raw) || raw.length !== 3) return null;
  const cleaned: TrackPhraseRow = ["", "", ""];
  for (let c = 0; c < 3; c += 1) {
    const part = raw[c];
    cleaned[c] = typeof part === "string" ? sanitizePhraseSlot(part) : "";
  }
  return cleaned;
}

// 全 9 欄が空のときは undefined を返し、保存データから省略できるようにする
export function normalizeTrackPhrase(
  raw: unknown
): TrackPhraseRows | undefined {
  if (!Array.isArray(raw) || raw.length !== 3) return undefined;
  const rows: TrackPhraseRow[] = [];
  for (let i = 0; i < 3; i += 1) {
    const cleaned = cleanPhraseRow(raw[i]);
    if (!cleaned) return undefined;
    rows.push(cleaned);
  }
  const hasAny = rows.some((row) => row.some((slot) => slot.length > 0));
  return hasAny ? (rows as TrackPhraseRows) : undefined;
}

export function formatTrackPhraseRow(
  row: TrackPhraseRow | undefined,
  rowIndex: 0 | 1 | 2
): string {
  const cleaned = cleanPhraseRow(row);
  if (!cleaned) return "";
  const [s0, s1, s2] = cleaned;
  if (!s0 && !s1 && !s2) return "";

  switch (rowIndex) {
    case 0:
      return `${s0}${s1}${s2}`;
    case 1:
      if (s0 && s1 && s2) return `${s0}に${s1}${s2}`;
      if (s0 && s1) return `${s0}に${s1}`;
      if (s0 && s2) return `${s0}に${s2}`;
      if (s1 && s2) return `${s1}${s2}`;
      return s0 || s1 || s2;
    case 2:
      if (s0 && s1 && s2) return `${s0}の${s1}が${s2}`;
      if (s0 && s1) return `${s0}の${s1}`;
      if (s0 && s2) return `${s0}が${s2}`;
      if (s1 && s2) return `${s1}が${s2}`;
      return s0 || s1 || s2;
  }
}
