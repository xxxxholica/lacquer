"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  FilePlus,
  GitFork,
  ImagePlus,
  Link2,
  RotateCcw,
  Trash2,
  Upload,
} from "lucide-react";
import { ModalDialog } from "@/components/modals/ModalDialog";
import { UserAvatar } from "@/components/ui/UserAvatar";
import { resizeAvatarFile } from "@/lib/avatarImage";
import { formatProfilePath, normalizeUsernameHandle } from "@/lib/handle";
import { MAX_DISC_JSON_LENGTH, validateDiscJson } from "@/lib/schema";
import {
  AVATAR_PRESET_IDS,
  isSafeHttpsUrl,
  type AvatarPresetId,
} from "@/lib/urlSafety";
import { useDiscStore } from "@/store/useDiscStore";
import { usePlayerStore } from "@/store/usePlayerStore";

const PRESET_LABELS: Record<AvatarPresetId, string> = {
  vinyl: "レコード",
  wave: "ウェーブ",
  grid: "グリッド",
  prism: "プリズム",
  needle: "トーンアーム",
  ring: "フレーム",
};

function useTransientFlag(durationMs = 2000): [boolean, () => void] {
  const [active, setActive] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const trigger = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    setActive(true);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      setActive(false);
    }, durationMs);
  };

  return [active, trigger];
}

function downloadDiscJson(username: string, serializedJson: string): void {
  const safeSlug = normalizeUsernameHandle(username) || "lacquer";
  const blob = new Blob([serializedJson], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${safeSlug}-master.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

interface DiscDataShareModalProps {
  open: boolean;
  onClose: () => void;
  readOnly?: boolean;
  onUsernameChanged?: (nextUsername: string) => void;
  onForkDisc?: () => void;
}

function ReadOnlyShareView({
  onClose,
  onForkDisc,
}: {
  onClose: () => void;
  onForkDisc?: () => void;
}) {
  const disc = useDiscStore((s) => s.disc);
  const [urlCopied, triggerUrlCopied] = useTransientFlag();
  const [jsonCopied, triggerJsonCopied] = useTransientFlag();
  const [copyError, setCopyError] = useState<string | null>(null);

  const serializedJson = JSON.stringify(disc, null, 2);

  const handleCopyPageUrl = async () => {
    setCopyError(null);
    try {
      const shareUrl = `${window.location.origin}${formatProfilePath(disc.username)}`;
      await navigator.clipboard.writeText(shareUrl);
      triggerUrlCopied();
    } catch {
      setCopyError("URLのコピーに失敗しました。");
    }
  };

  const handleCopyJson = async () => {
    setCopyError(null);
    try {
      await navigator.clipboard.writeText(serializedJson);
      triggerJsonCopied();
    } catch {
      setCopyError("JSONのコピーに失敗しました。");
    }
  };

  const handleDownloadJson = () => {
    downloadDiscJson(disc.username, serializedJson);
  };

  return (
    <div className="p-3 sm:p-4 flex flex-col gap-3 sm:gap-4">
      <div className="border border-[#111111] p-3 bg-white flex items-center gap-3">
        <UserAvatar
          username={disc.username}
          avatarUrl={disc.avatarUrl}
          sizeClass="w-12 h-12"
        />
        <div className="min-w-0 flex-1">
          <p className="font-mono text-sm font-bold text-[#111111] truncate">
            @{disc.username}
          </p>
          {disc.bio?.trim() ? (
            <p className="text-xs text-[#555555] leading-snug mt-0.5">
              {disc.bio}
            </p>
          ) : null}
          <p className="font-mono text-[10px] text-[#666666] mt-1">
            {disc.nodes.length} TRACKS
          </p>
        </div>
      </div>

      <section className="border border-[#111111] p-3 bg-[#FAFAFA] flex flex-col gap-2.5">
        <p className="text-xs font-bold text-[#111111]">
          ページURL・データ共有
        </p>

        <button
          type="button"
          onClick={handleCopyPageUrl}
          className="w-full px-3 py-2 border border-[#111111] bg-white hover:bg-[#111111] hover:text-white text-xs tracking-wider inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
        >
          {urlCopied ? (
            <Check className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <Link2 className="w-3.5 h-3.5 shrink-0" />
          )}
          <span>
            {urlCopied
              ? "ページURLをコピーしました"
              : `ページURLをコピー (/@${disc.username})`}
          </span>
        </button>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={handleDownloadJson}
            className="px-2.5 py-2 border border-[#111111] bg-white hover:bg-[#111111] hover:text-white text-xs tracking-wider inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span>JSONを保存</span>
          </button>
          <button
            type="button"
            onClick={handleCopyJson}
            className="px-2.5 py-2 border border-[#111111] bg-white hover:bg-[#111111] hover:text-white text-xs tracking-wider inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
          >
            {jsonCopied ? (
              <Check className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <Copy className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{jsonCopied ? "コピー済" : "JSONをコピー"}</span>
          </button>
        </div>

        {copyError ? (
          <p
            role="status"
            aria-live="polite"
            className="px-2.5 py-1.5 bg-[#111111] text-white text-xs flex items-center gap-1.5"
          >
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{copyError}</span>
          </p>
        ) : null}
      </section>

      {onForkDisc ? (
        <section className="border border-[#111111] p-3 bg-white flex flex-col gap-2">
          <p className="text-xs font-bold text-[#111111]">
            自分の原盤に取り込む
          </p>
          <p className="text-[11px] text-[#666666] leading-relaxed">
            この曲順と接続を自分のローカル原盤へ複製して、自由に編集できます。
          </p>
          <button
            type="button"
            onClick={() => {
              onForkDisc();
              onClose();
            }}
            className="w-full px-3 py-2.5 bg-[#111111] text-white hover:bg-[#333333] text-xs font-bold tracking-wider inline-flex items-center justify-center gap-2 transition-colors"
          >
            <GitFork className="w-3.5 h-3.5 shrink-0" />
            <span>この盤を自分の原盤として編集</span>
          </button>
        </section>
      ) : null}
    </div>
  );
}

function DiscDataShareForm({
  onClose,
  onUsernameChanged,
}: {
  onClose: () => void;
  onUsernameChanged?: (nextUsername: string) => void;
}) {
  const disc = useDiscStore((s) => s.disc);
  const updateDiscMeta = useDiscStore((s) => s.updateDiscMeta);
  const replaceDisc = useDiscStore((s) => s.replaceDisc);
  const resetToSample = useDiscStore((s) => s.resetToSample);
  const resetToBlank = useDiscStore((s) => s.resetToBlank);
  const stopPlayback = usePlayerStore((s) => s.stopPlayback);

  const [username, setUsername] = useState(disc.username);
  const [bio, setBio] = useState(disc.bio ?? "");
  const [avatarUrl, setAvatarUrl] = useState(disc.avatarUrl ?? "");
  const [avatarHttpsInput, setAvatarHttpsInput] = useState(
    disc.avatarUrl && isSafeHttpsUrl(disc.avatarUrl) ? disc.avatarUrl : ""
  );
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [metaError, setMetaError] = useState<string | null>(null);
  const [metaSaved, triggerMetaSaved] = useTransientFlag();
  const [urlCopied, triggerUrlCopied] = useTransientFlag();

  const [copied, triggerCopied] = useTransientFlag();
  const [importText, setImportText] = useState("");
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState<"sample" | "blank" | null>(
    null
  );

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const usernameInputRef = useRef<HTMLInputElement | null>(null);
  const avatarUrlInputRef = useRef<HTMLInputElement | null>(null);

  const profileHeadingId = useId();
  const usernameId = useId();
  const usernameHelpId = useId();
  const bioId = useId();
  const avatarFileId = useId();
  const avatarUrlInputId = useId();
  const importId = useId();

  const serializedJson = JSON.stringify(disc, null, 2);
  const previewUsername = normalizeUsernameHandle(username) || disc.username;

  const handleSaveMeta = (e: React.FormEvent) => {
    e.preventDefault();
    setMetaError(null);
    setAvatarError(null);

    const trimmedHttps = avatarHttpsInput.trim();
    if (trimmedHttps && !isSafeHttpsUrl(trimmedHttps)) {
      setMetaError("アイコンURLは https:// で始まる有効なURLを指定してください。");
      avatarUrlInputRef.current?.focus();
      return;
    }

    const previousUsername = disc.username;
    const result = updateDiscMeta({
      username,
      bio,
      avatarUrl: trimmedHttps || avatarUrl,
    });

    if (!result.ok) {
      setMetaError(result.error ?? "プロフィールの保存に失敗しました。");
      usernameInputRef.current?.focus();
      return;
    }

    if (result.username) {
      setUsername(result.username);
    }
    triggerMetaSaved();

    if (
      result.username &&
      result.username.toLowerCase() !== previousUsername.toLowerCase()
    ) {
      onUsernameChanged?.(result.username);
    }
  };

  const handleAvatarFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setAvatarError(null);
    setMetaError(null);
    try {
      const resized = await resizeAvatarFile(file);
      setAvatarUrl(resized);
      setAvatarHttpsInput("");
    } catch (err) {
      setAvatarError(
        err instanceof Error
          ? err.message
          : "アイコン画像の処理に失敗しました。"
      );
    }
  };

  const handleSelectPreset = (presetId: AvatarPresetId) => {
    setAvatarError(null);
    setMetaError(null);
    setAvatarUrl(`preset:${presetId}`);
    setAvatarHttpsInput("");
  };

  const handleClearAvatar = () => {
    setAvatarError(null);
    setMetaError(null);
    setAvatarUrl("");
    setAvatarHttpsInput("");
  };

  const handleCopyProfileUrl = async () => {
    try {
      const targetHandle = normalizeUsernameHandle(username) || disc.username;
      const shareUrl = `${window.location.origin}${formatProfilePath(targetHandle)}`;
      await navigator.clipboard.writeText(shareUrl);
      triggerUrlCopied();
    } catch {
      setMetaError("URLのコピーに失敗しました。");
    }
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(serializedJson);
      triggerCopied();
    } catch {
      setImportError("クリップボードへのコピーに失敗しました。");
    }
  };

  const handleDownloadJson = () => {
    downloadDiscJson(disc.username, serializedJson);
  };

  const handleImportSubmit = () => {
    setImportError(null);
    setImportSuccess(null);
    if (!importText.trim()) {
      setImportError("インポートするJSONを入力またはファイル選択してください。");
      return;
    }
    const result = validateDiscJson(importText);
    if (!result.success) {
      setImportError(result.error);
      return;
    }
    stopPlayback();
    replaceDisc(result.data);
    setImportSuccess(
      `@${result.data.username} (${result.data.nodes.length}曲) を読み込みました。`
    );
    setImportText("");
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setImportError(null);
    setImportSuccess(null);
    if (file.size > MAX_DISC_JSON_LENGTH) {
      setImportError("JSONファイルサイズが大きすぎます。");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setImportText(reader.result);
      }
    };
    reader.onerror = () => {
      setImportError("JSONファイルの読み込みに失敗しました。");
    };
    reader.readAsText(file);
  };

  return (
    <div className="p-3 sm:p-4 flex flex-col gap-3 sm:gap-4">
      {/* 1. Master Disc Profile & Avatar */}
      <form
        aria-labelledby={profileHeadingId}
        onSubmit={handleSaveMeta}
        className="border border-[#111111] p-2.5 sm:p-3 bg-white flex flex-col gap-3"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 id={profileHeadingId} className="text-xs font-bold text-[#111111]">
            プロフィール・アイコン設定
          </h3>
          <button
            type="button"
            onClick={handleCopyProfileUrl}
            className="px-2 py-1 border border-[#111111] bg-white hover:bg-[#111111] hover:text-white font-mono text-[10px] inline-flex items-center gap-1 whitespace-nowrap transition-colors"
          >
            {urlCopied ? (
              <Check className="w-3 h-3 shrink-0" />
            ) : (
              <Link2 className="w-3 h-3 shrink-0" />
            )}
            <span>{urlCopied ? "URLコピー済" : "URLをコピー"}</span>
          </button>
        </div>

        {/* Avatar Picker + CD Case Preview */}
        <div className="border border-[#E5E5E5] bg-[#FAFAFA] p-2.5 flex flex-col gap-2.5">
          <div className="flex items-center gap-3">
            <UserAvatar
              username={previewUsername}
              avatarUrl={avatarHttpsInput.trim() || avatarUrl}
              sizeClass="w-12 h-12"
            />
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-bold text-[#111111]">
                ユーザーアイコン（CDケース内に表示）
              </p>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <label
                  htmlFor={avatarFileId}
                  className="px-2.5 py-1 border border-[#111111] bg-white hover:bg-[#111111] hover:text-white text-[11px] inline-flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <ImagePlus className="w-3 h-3 shrink-0" />
                  <span>画像をアップロード</span>
                </label>
                <input
                  id={avatarFileId}
                  name="avatarFile"
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={handleAvatarFileChange}
                  className="sr-only"
                />
                <button
                  type="button"
                  onClick={handleClearAvatar}
                  className="px-2 py-1 border border-[#CCCCCC] bg-white hover:border-[#111111] text-[11px] text-[#555555] hover:text-[#111111] inline-flex items-center gap-1 transition-colors"
                >
                  <Trash2 className="w-3 h-3 shrink-0" />
                  <span>削除</span>
                </button>
              </div>
            </div>
          </div>

          <fieldset className="border-0 p-0 m-0">
            <legend className="text-[10px] text-[#666666] mb-1.5">
              幾何学プリセット
            </legend>
            <div className="flex flex-wrap gap-1.5">
              {AVATAR_PRESET_IDS.map((presetId) => {
                const value = `preset:${presetId}`;
                const selected = avatarUrl === value && !avatarHttpsInput.trim();
                return (
                  <button
                    key={presetId}
                    type="button"
                    aria-pressed={selected}
                    aria-label={`アイコンプリセット: ${PRESET_LABELS[presetId]}`}
                    title={PRESET_LABELS[presetId]}
                    onClick={() => handleSelectPreset(presetId)}
                    className={`p-0.5 border transition-colors ${
                      selected
                        ? "border-[#111111] outline outline-2 outline-[#111111]"
                        : "border-[#CCCCCC] hover:border-[#111111]"
                    }`}
                  >
                    <UserAvatar
                      username={previewUsername}
                      avatarUrl={value}
                      sizeClass="w-7 h-7"
                      decorative={true}
                    />
                  </button>
                );
              })}
            </div>
          </fieldset>

          <div>
            <label
              htmlFor={avatarUrlInputId}
              className="block text-[10px] text-[#666666] mb-1"
            >
              または画像URL（https://）
            </label>
            <input
              ref={avatarUrlInputRef}
              id={avatarUrlInputId}
              name="avatarUrl"
              type="url"
              value={avatarHttpsInput}
              onChange={(e) => {
                setAvatarHttpsInput(e.target.value);
                setMetaError(null);
              }}
              placeholder="https://example.com/icon.png"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              className="w-full px-2.5 py-1.5 border border-[#111111] bg-white font-mono text-[11px] placeholder:text-[#999999]"
            />
          </div>

          {avatarError ? (
            <p
              role="status"
              aria-live="polite"
              className="px-2.5 py-1.5 bg-[#111111] text-white text-xs flex items-center gap-1.5"
            >
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{avatarError}</span>
            </p>
          ) : null}
        </div>

        <div>
          <label
            htmlFor={usernameId}
            className="block text-[11px] text-[#666666] mb-1"
          >
            @ユーザー名
          </label>
          <input
            ref={usernameInputRef}
            id={usernameId}
            name="username"
            type="text"
            maxLength={32}
            required
            aria-describedby={usernameHelpId}
            aria-invalid={metaError ? "true" : undefined}
            autoComplete="username"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            value={username}
            onChange={(e) => {
              setUsername(e.target.value);
              setMetaError(null);
            }}
            className="w-full px-2.5 py-1.5 border border-[#111111] font-mono text-xs"
          />
          <p id={usernameHelpId} className="mt-1 text-[10px] text-[#666666]">
            公開URL /@{previewUsername} に使われます（半角英数字・_・-、1〜32文字）
          </p>
        </div>

        <div>
          <label
            htmlFor={bioId}
            className="block text-[11px] text-[#666666] mb-1"
          >
            プロフィール（1行）
          </label>
          <input
            id={bioId}
            name="bio"
            type="text"
            maxLength={160}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            placeholder="この原盤のテーマや自己紹介を1行で"
            className="w-full px-2.5 py-1.5 border border-[#111111] text-xs placeholder:text-xs"
          />
        </div>

        {metaError ? (
          <p
            role="status"
            aria-live="polite"
            className="px-2.5 py-1.5 bg-[#111111] text-white text-xs flex items-center gap-1.5"
          >
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{metaError}</span>
          </p>
        ) : null}

        <div className="flex items-center justify-end gap-2">
          {metaSaved ? (
            <span role="status" aria-live="polite" className="text-[11px] text-[#111111]">
              保存しました
            </span>
          ) : null}
          <button
            type="submit"
            className="px-3.5 py-1.5 bg-[#111111] text-white text-xs tracking-wider whitespace-nowrap hover:bg-[#333333]"
          >
            保存
          </button>
        </div>
      </form>

      {/* 2. JSON Export & Import */}
      <section className="border border-[#111111] p-2.5 sm:p-3 bg-[#FAFAFA] flex flex-col gap-3">
        <p className="text-xs font-bold text-[#111111]">
          データ共有（JSON）
        </p>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={handleDownloadJson}
            className="px-2.5 py-2 border border-[#111111] bg-white hover:bg-[#111111] hover:text-white text-xs tracking-wider inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span>JSONを保存</span>
          </button>
          <button
            type="button"
            onClick={handleCopyJson}
            className="px-2.5 py-2 border border-[#111111] bg-white hover:bg-[#111111] hover:text-white text-xs tracking-wider inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <Copy className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{copied ? "コピー済" : "コピー"}</span>
          </button>
        </div>

        <div className="pt-2 border-t border-[#D4D4D4]">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <label
              htmlFor={importId}
              className="text-[11px] text-[#666666]"
            >
              JSONを読み込む
            </label>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-2 py-1 border border-[#111111] bg-white hover:bg-[#111111] hover:text-white text-[11px] inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <Upload className="w-3 h-3 shrink-0" />
              <span>ファイル選択</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleFileChange}
              className="sr-only"
            />
          </div>
          <textarea
            id={importId}
            name="importJson"
            rows={3}
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            placeholder='{"username": "...", "nodes": [...], "edges": [...]}'
            className="w-full px-2.5 py-2 border border-[#111111] bg-white font-mono text-[11px] leading-relaxed placeholder:text-[11px] resize-y"
          />
          {importError ? (
            <p
              role="status"
              aria-live="polite"
              className="mt-2 px-2.5 py-1.5 bg-[#111111] text-white text-xs flex items-center gap-1.5"
            >
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{importError}</span>
            </p>
          ) : null}
          {importSuccess ? (
            <p
              role="status"
              aria-live="polite"
              className="mt-2 px-2.5 py-1.5 border border-[#111111] bg-white text-xs font-mono"
            >
              {importSuccess}
            </p>
          ) : null}
          <div className="mt-2 flex justify-end">
            <button
              type="button"
              onClick={handleImportSubmit}
              className="px-3.5 py-1.5 bg-[#111111] text-white text-xs tracking-wider whitespace-nowrap hover:bg-[#333333]"
            >
              読み込む
            </button>
          </div>
        </div>
      </section>

      {/* 3. Disc Reset / Blank Canvas */}
      <section className="border border-[#111111] p-2.5 sm:p-3 bg-white flex flex-col gap-2.5">
        <p className="text-xs font-bold text-[#111111]">
          初期化
        </p>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              if (confirmReset === "blank") {
                stopPlayback();
                resetToBlank();
                setConfirmReset(null);
                onClose();
              } else {
                setConfirmReset("blank");
              }
            }}
            className={`px-2 py-2 border border-[#111111] text-[11px] sm:text-xs tracking-wider inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
              confirmReset === "blank"
                ? "bg-[#111111] text-white"
                : "bg-white text-[#111111] hover:bg-[#FAFAFA]"
            }`}
          >
            <FilePlus className="w-3.5 h-3.5 shrink-0" />
            <span>
              {confirmReset === "blank" ? "本当に白紙化" : "白紙にする"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (confirmReset === "sample") {
                stopPlayback();
                resetToSample();
                setConfirmReset(null);
                onClose();
              } else {
                setConfirmReset("sample");
              }
            }}
            className={`px-2 py-2 border border-[#111111] text-[11px] sm:text-xs tracking-wider inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
              confirmReset === "sample"
                ? "bg-[#111111] text-white"
                : "bg-white text-[#111111] hover:bg-[#FAFAFA]"
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5 shrink-0" />
            <span>
              {confirmReset === "sample" ? "本当に戻す" : "サンプルに戻す"}
            </span>
          </button>
        </div>
      </section>
    </div>
  );
}

export function DiscDataShareModal({
  open,
  onClose,
  readOnly = false,
  onUsernameChanged,
  onForkDisc,
}: DiscDataShareModalProps) {
  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={readOnly ? "原盤の共有・フォーク" : "原盤の設定・データ共有"}
      maxWidthClass="max-w-xl"
    >
      {open ? (
        readOnly ? (
          <ReadOnlyShareView onClose={onClose} onForkDisc={onForkDisc} />
        ) : (
          <DiscDataShareForm
            onClose={onClose}
            onUsernameChanged={onUsernameChanged}
          />
        )
      ) : null}
    </ModalDialog>
  );
}
