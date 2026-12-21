"use client";

import { useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, ImageUp, Loader2 } from "lucide-react";
import { HASH_NAVIGATED_EVENT } from "@/components/disc/StaticDiscRouteView";
import { importDiscFromImageFile } from "@/lib/discImageImport";
import { formatSharedDiscPath } from "@/lib/handle";

/**
 * Dropzone allowing users to restore a Lacquer disc from an exported jacket PNG
 * (lossless iTXt chunk) or from an SNS-re-encoded image containing a same-origin
 * short URL QR code.
 */
export function DiscImageImportTrigger() {
  const router = useRouter();
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFile = async (file: File | undefined) => {
    if (!file || busy) return;
    setError(null);
    setBusy(true);
    try {
      const result = await importDiscFromImageFile(file);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.push(
        formatSharedDiscPath(result.encodedPayload, { autosave: true })
      );
      window.setTimeout(() => {
        window.dispatchEvent(new Event(HASH_NAVIGATED_EVENT));
      }, 0);
    } catch {
      setError("画像の読み込み中に予期しないエラーが発生しました。");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-4">
      <input
        ref={inputRef}
        id={inputId}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="sr-only"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          void handleFile(file);
        }}
      />
      <label
        htmlFor={inputId}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const file = e.dataTransfer.files?.[0];
          void handleFile(file);
        }}
        className={`block w-full border border-dashed border-[#111111] px-4 py-5 text-center cursor-pointer transition-colors ${
          dragging
            ? "bg-[#111111] text-white"
            : "bg-[#FAFAFA] hover:bg-white text-[#111111]"
        }`}
      >
        <span className="inline-flex items-center justify-center gap-2 font-mono text-xs font-bold tracking-wider">
          {busy ? (
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
          ) : (
            <ImageUp className="w-4 h-4" aria-hidden="true" />
          )}
          <span>{busy ? "解析中" : "PNGカードを選択またはドロップ"}</span>
        </span>
      </label>

      {error ? (
        <p
          role="status"
          aria-live="polite"
          className="mt-2.5 px-3 py-2 bg-[#111111] text-white text-xs flex items-start gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{error}</span>
        </p>
      ) : null}
    </div>
  );
}
