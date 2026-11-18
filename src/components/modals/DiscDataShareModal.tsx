"use client";

import { useId, useRef, useState } from "react";
import {
  Copy,
  Check,
  Download,
  Upload,
  RotateCcw,
  FilePlus,
  AlertCircle,
} from "lucide-react";
import { validateDiscJson } from "@/lib/schema";
import { ModalDialog } from "@/components/modals/ModalDialog";
import { useDiscStore } from "@/store/useDiscStore";
import { usePlayerStore } from "@/store/usePlayerStore";

interface DiscDataShareModalProps {
  open: boolean;
  onClose: () => void;
}

function DiscDataShareForm({ onClose }: { onClose: () => void }) {
  const disc = useDiscStore((s) => s.disc);
  const updateDiscMeta = useDiscStore((s) => s.updateDiscMeta);
  const replaceDisc = useDiscStore((s) => s.replaceDisc);
  const resetToSample = useDiscStore((s) => s.resetToSample);
  const resetToBlank = useDiscStore((s) => s.resetToBlank);
  const stopPlayback = usePlayerStore((s) => s.stopPlayback);

  const [username, setUsername] = useState(disc.username);
  const [bio, setBio] = useState(disc.bio ?? "");
  const [metaSaved, setMetaSaved] = useState(false);

  const [copied, setCopied] = useState(false);
  const [importText, setImportText] = useState("");
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState<"sample" | "blank" | null>(
    null
  );

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const usernameId = useId();
  const bioId = useId();
  const importId = useId();

  const serializedJson = JSON.stringify(disc, null, 2);

  const handleSaveMeta = (e: React.FormEvent) => {
    e.preventDefault();
    updateDiscMeta({ username, bio });
    setMetaSaved(true);
    window.setTimeout(() => setMetaSaved(false), 2000);
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(serializedJson);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setImportError("クリップボードへのコピーに失敗しました。");
    }
  };

  const handleDownloadJson = () => {
    const blob = new Blob([serializedJson], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${disc.username || "lacquer"}-master.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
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
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setImportText(reader.result);
        setImportError(null);
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="p-3 sm:p-4 flex flex-col gap-3 sm:gap-4">
      {/* 1. Master Disc Spec */}
      <form
        onSubmit={handleSaveMeta}
        className="border border-[#111111] p-2.5 sm:p-3 bg-white flex flex-col gap-3"
      >
        <div>
          <label
            htmlFor={usernameId}
            className="block text-[11px] text-[#666666] mb-1"
          >
            @ユーザー名
          </label>
          <input
            id={usernameId}
            name="username"
            type="text"
            maxLength={32}
            autoComplete="username"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            className="w-full px-2.5 py-1.5 border border-[#111111] font-mono text-xs"
          />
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

        <div className="flex items-center justify-end gap-2">
          {metaSaved ? (
            <span className="text-[11px] text-[#111111]">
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
              className="hidden"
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
            <p className="mt-2 px-2.5 py-1.5 bg-[#111111] text-white text-xs flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{importError}</span>
            </p>
          ) : null}
          {importSuccess ? (
            <p className="mt-2 px-2.5 py-1.5 border border-[#111111] bg-white text-xs font-mono">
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

export function DiscDataShareModal({ open, onClose }: DiscDataShareModalProps) {
  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="原盤の設定・データ共有"
      maxWidthClass="max-w-xl"
    >
      {open ? <DiscDataShareForm onClose={onClose} /> : null}
    </ModalDialog>
  );
}
