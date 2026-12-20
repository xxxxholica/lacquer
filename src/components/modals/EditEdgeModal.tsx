"use client";

import { useState } from "react";
import { AlertCircle, Trash2 } from "lucide-react";
import { EdgeFieldsSection } from "@/components/modals/EdgeFieldsSection";
import { ModalDialog } from "@/components/modals/ModalDialog";
import { EdgeIconGlyph } from "@/components/ui/EdgeIconGlyph";
import { TrackArtwork } from "@/components/ui/TrackArtwork";
import { resolveEdgeIcon, type EdgeIconId } from "@/lib/edgeIcon";
import { useDiscStore } from "@/store/useDiscStore";
import type { LacquerEdge, TrackNode } from "@/types/lacquer";

interface EditEdgeModalProps {
  open: boolean;
  edgeId: string | null;
  onClose: () => void;
}

interface EditEdgeFormProps {
  edge: LacquerEdge;
  fromNode: TrackNode;
  toNode: TrackNode;
  onClose: () => void;
}

function EditEdgeForm({ edge, fromNode, toNode, onClose }: EditEdgeFormProps) {
  const updateEdge = useDiscStore((s) => s.updateEdge);
  const deleteEdge = useDiscStore((s) => s.deleteEdge);

  const [icon, setIcon] = useState<EdgeIconId>(() => resolveEdgeIcon(edge));
  const [note, setNote] = useState(edge.note);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const result = updateEdge(edge.id, { icon, note });
    if (!result.ok) {
      setError(result.error ?? "更新に失敗しました");
      return;
    }
    onClose();
  };

  const handleDelete = () => {
    setError(null);
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    const result = deleteEdge(edge.id);
    if (!result.ok) {
      setError(result.error ?? "削除に失敗しました");
      return;
    }
    onClose();
  };

  return (
    <form onSubmit={handleSave} className="p-3 sm:p-4 flex flex-col gap-3 sm:gap-4">
      {/* Endpoint Pair Preview: ORIGIN ──▶ NEXT */}
      <div className="border border-[#111111] p-2.5 sm:p-3 bg-[#FAFAFA] grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-1.5 sm:gap-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <TrackArtwork
            src={fromNode.artworkUrl}
            sizeClass="w-9 h-9"
            iconClass="w-4 h-4"
          />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-[#111111] truncate">
              {fromNode.title}
            </p>
            <p className="text-[11px] text-[#666666] truncate">
              {fromNode.artist}
            </p>
          </div>
        </div>

        <span
          aria-hidden="true"
          className="font-mono text-[11px] leading-none text-[#666666] shrink-0 text-center py-0.5 sm:py-0 inline-flex items-center justify-center gap-1"
        >
          <span className="sm:hidden">↓</span>
          <span className="hidden sm:inline">─</span>
          <span className="w-6 h-6 border border-[#111111] bg-white text-[#111111] inline-flex items-center justify-center">
            <EdgeIconGlyph icon={icon} className="w-3.5 h-3.5" />
          </span>
          <span className="hidden sm:inline">▶</span>
          <span className="sm:hidden">↓</span>
        </span>

        <div className="flex items-center gap-2 min-w-0">
          <TrackArtwork
            src={toNode.artworkUrl}
            sizeClass="w-9 h-9"
            iconClass="w-4 h-4"
          />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-[#111111] truncate">
              {toNode.title}
            </p>
            <p className="text-[11px] text-[#666666] truncate">
              {toNode.artist}
            </p>
          </div>
        </div>
      </div>

      <EdgeFieldsSection
        icon={icon}
        onIconChange={setIcon}
        note={note}
        onNoteChange={setNote}
      />

      {error ? (
        <div className="border border-[#111111] bg-[#111111] text-white px-3 py-2 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#E5E5E5]">
        <button
          type="button"
          onClick={handleDelete}
          className={`px-2.5 sm:px-3 py-2 border border-[#111111] text-xs tracking-wider inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
            confirmDelete
              ? "bg-[#111111] text-white font-semibold"
              : "bg-white text-[#111111] hover:bg-[#FAFAFA]"
          }`}
        >
          <Trash2 className="w-3.5 h-3.5 shrink-0" />
          <span>{confirmDelete ? "本当に削除" : "削除"}</span>
        </button>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-3 sm:px-4 py-2 border border-[#111111] bg-white hover:bg-[#FAFAFA] text-xs tracking-wider whitespace-nowrap shrink-0"
          >
            キャンセル
          </button>
          <button
            type="submit"
            className="px-4 sm:px-5 py-2 border border-[#111111] bg-[#111111] text-white hover:bg-[#333333] text-xs tracking-wider font-semibold whitespace-nowrap shrink-0"
          >
            保存
          </button>
        </div>
      </div>
    </form>
  );
}

export function EditEdgeModal({ open, edgeId, onClose }: EditEdgeModalProps) {
  const disc = useDiscStore((s) => s.disc);
  const edge = edgeId ? (disc.edges.find((e) => e.id === edgeId) ?? null) : null;
  const fromNode = edge
    ? (disc.nodes.find((n) => n.id === edge.fromNodeId) ?? null)
    : null;
  const toNode = edge
    ? (disc.nodes.find((n) => n.id === edge.toNodeId) ?? null)
    : null;

  return (
    <ModalDialog
      open={open && edge !== null}
      onClose={onClose}
      title="繋がりを編集"
      maxWidthClass="max-w-lg"
    >
      {open && edge && fromNode && toNode ? (
        <EditEdgeForm
          key={edge.id}
          edge={edge}
          fromNode={fromNode}
          toNode={toNode}
          onClose={onClose}
        />
      ) : null}
    </ModalDialog>
  );
}
