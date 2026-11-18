"use client";

import { useId } from "react";
import { Check } from "lucide-react";
import {
  EDGE_CATEGORY_OPTIONS,
  MAX_EDGE_NOTE_LENGTH,
} from "@/constants/presets";
import type { RouteCategory } from "@/types/lacquer";

interface EdgeFieldsSectionProps {
  category: RouteCategory;
  onCategoryChange: (category: RouteCategory) => void;
  note: string;
  onNoteChange: (note: string) => void;
}

/**
 * Shared edge category picker and 1-sentence reason input for derived tracks and edge editing.
 */
export function EdgeFieldsSection({
  category,
  onCategoryChange,
  note,
  onNoteChange,
}: EdgeFieldsSectionProps) {
  const noteInputId = useId();

  return (
    <div className="flex flex-col gap-3">
      <div>
        <p className="text-[11px] text-[#666666] mb-1.5">繋がりの種類</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          {EDGE_CATEGORY_OPTIONS.map((opt) => {
            const active = category === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onCategoryChange(opt.id)}
                className={`px-2.5 py-2 border text-left flex items-center justify-between gap-2 transition-colors ${
                  active
                    ? "border-[#111111] bg-[#111111] text-white"
                    : "border-[#CCCCCC] bg-white text-[#111111] hover:border-[#111111]"
                }`}
              >
                <span className="flex items-center gap-2 text-xs font-bold leading-tight min-w-0">
                  <span
                    className={`inline-block w-4 border-t shrink-0 ${
                      opt.id === "serendipity" ? "border-dashed" : ""
                    } border-current`}
                  />
                  <span className="truncate">{opt.label}</span>
                </span>
                {active ? <Check className="w-3.5 h-3.5 shrink-0" /> : null}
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
