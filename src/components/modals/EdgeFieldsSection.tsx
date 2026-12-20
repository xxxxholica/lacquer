"use client";

import { useId } from "react";
import { MAX_EDGE_NOTE_LENGTH } from "@/constants/presets";
import { EdgeIconGlyph } from "@/components/ui/EdgeIconGlyph";
import {
  EDGE_ICON_PRESETS,
  getEdgeIconLabel,
  type EdgeIconId,
} from "@/lib/edgeIcon";

interface EdgeFieldsSectionProps {
  icon: EdgeIconId;
  onIconChange: (icon: EdgeIconId) => void;
  note: string;
  onNoteChange: (note: string) => void;
}

/**
 * Shared edge icon preset picker and 1-sentence reason input.
 */
export function EdgeFieldsSection({
  icon,
  onIconChange,
  note,
  onNoteChange,
}: EdgeFieldsSectionProps) {
  const noteInputId = useId();
  const activeLabel = getEdgeIconLabel(icon);

  return (
    <div className="flex flex-col gap-3">
      <div>
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <p className="text-[11px] text-[#666666]">繋がりのアイコン</p>
          <p className="text-[11px] text-[#111111] flex items-center gap-1 min-w-0 truncate">
            <EdgeIconGlyph icon={icon} className="w-3 h-3 shrink-0" />
            <span className="font-bold truncate">{activeLabel}</span>
          </p>
        </div>

        <div
          role="radiogroup"
          aria-label="繋がりのアイコン"
          className="grid grid-cols-2 sm:grid-cols-4 gap-1.5"
        >
          {EDGE_ICON_PRESETS.map((preset) => {
            const active = preset.id === icon;
            return (
              <button
                key={preset.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => onIconChange(preset.id)}
                className={`px-2 py-1.5 border text-left flex items-center gap-1.5 transition-colors min-w-0 ${
                  active
                    ? "border-[#111111] bg-[#111111] text-white"
                    : "border-[#CCCCCC] bg-white text-[#111111] hover:border-[#111111]"
                }`}
              >
                <EdgeIconGlyph
                  icon={preset.id}
                  className="w-3.5 h-3.5 shrink-0"
                />
                <span className="text-[11px] font-bold leading-tight truncate">
                  {preset.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <div className="flex items-center justify-between gap-2 mb-1">
          <label
            htmlFor={noteInputId}
            className="min-w-0 text-[11px] text-[#666666] truncate"
          >
            繋ぎの一文
          </label>
          <span className="shrink-0 font-mono text-[10px] text-[#666666]">
            {note.length} / {MAX_EDGE_NOTE_LENGTH}
          </span>
        </div>
        <input
          id={noteInputId}
          name="edgeNote"
          type="text"
          maxLength={MAX_EDGE_NOTE_LENGTH}
          value={note}
          onChange={(e) => onNoteChange(e.target.value)}
          placeholder="なぜこの曲へ繋がるか（一文で）"
          className="w-full px-2.5 py-1.5 border border-[#111111] bg-white text-xs placeholder:text-xs"
        />
      </div>
    </div>
  );
}
