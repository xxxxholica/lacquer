"use client";

import { memo } from "react";
import { Plus } from "lucide-react";
import { useCanvasActions } from "@/components/canvas/CanvasContext";

function LacquerAddRootNodeComponent() {
  const { onOpenAddRoot } = useCanvasActions();

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onOpenAddRoot();
      }}
      aria-label="起点（ROOT）の楽曲を追加"
      title="起点（ROOT）の楽曲を追加"
      className="group nodrag nopan pointer-events-auto w-[136px] h-[174px] bg-white border border-dashed border-[#111111] hover:border-solid flex flex-col select-none cursor-pointer text-left transition-colors"
    >
      <div className="w-full h-[132px] border-b border-dashed border-[#CCCCCC] group-hover:border-[#111111] bg-[#F3F3F3] group-hover:bg-[#EAEAEA] flex items-center justify-center shrink-0 transition-colors">
        <span className="w-9 h-9 border border-[#111111] bg-white text-[#111111] group-hover:bg-[#111111] group-hover:text-white flex items-center justify-center transition-colors">
          <Plus className="w-4 h-4 stroke-[2]" />
        </span>
      </div>
      <div className="flex-1 w-full px-2 py-1 flex items-center justify-center min-h-0 bg-white">
        <span className="text-[11px] font-bold leading-tight text-[#111111] truncate">
          原点を追加
        </span>
      </div>
    </button>
  );
}

export const LacquerAddRootNode = memo(LacquerAddRootNodeComponent);
