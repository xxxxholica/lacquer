"use client";

import { useCallback, useEffect, useState } from "react";
import { LacquerCanvas } from "@/components/canvas/LacquerCanvas";
import { HeaderBar } from "@/components/layout/HeaderBar";
import { MobilePlayerSheet } from "@/components/layout/MobilePlayerSheet";
import {
  CutGrooveModal,
  type CutModalIntent,
} from "@/components/modals/CutGrooveModal";
import { DiscDataShareModal } from "@/components/modals/DiscDataShareModal";
import { EditEdgeModal } from "@/components/modals/EditEdgeModal";
import { AudioDeckEngine } from "@/components/player/AudioDeckEngine";
import { ContextPlayerPane } from "@/components/player/ContextPlayerPane";
import { useIsDesktop } from "@/hooks/useIsDesktop";
import { useDiscStore } from "@/store/useDiscStore";

export default function HomePage() {
  const hydrate = useDiscStore((s) => s.hydrate);
  const selectNode = useDiscStore((s) => s.selectNode);

  const isDesktop = useIsDesktop();
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [cutIntent, setCutIntent] = useState<CutModalIntent | null>(null);
  const [editingEdgeId, setEditingEdgeId] = useState<string | null>(null);
  const [shareOpen, setShareOpen] = useState(false);

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  const handleSelectTrack = useCallback(
    (nodeId: string) => {
      selectNode(nodeId);
      if (!isDesktop) {
        setMobileSheetOpen(true);
      }
    },
    [selectNode, isDesktop]
  );

  const handleCutNextFromNode = useCallback(
    (parentNodeId: string) => {
      selectNode(parentNodeId);
      setMobileSheetOpen(false);
      setCutIntent({ kind: "add-derived", parentNodeId });
    },
    [selectNode]
  );

  const handleEditNode = useCallback(
    (nodeId: string) => {
      selectNode(nodeId);
      setMobileSheetOpen(false);
      setCutIntent({ kind: "edit-node", nodeId });
    },
    [selectNode]
  );

  const handleEditEdge = useCallback((edgeId: string) => {
    setMobileSheetOpen(false);
    setEditingEdgeId(edgeId);
  }, []);

  const handleOpenAddRoot = useCallback(() => {
    setMobileSheetOpen(false);
    setCutIntent({ kind: "add-root" });
  }, []);

  return (
    <div className="h-dvh w-full flex flex-col overflow-hidden bg-[#FAFAFA]">
      <AudioDeckEngine />

      <HeaderBar onOpenShareModal={() => setShareOpen(true)} />

      <main className="flex-1 min-h-0 flex flex-col lg:flex-row relative">
        {/* Left Pane (70% Desktop / 100% Mobile): Orthogonal DAG Canvas */}
        <section
          aria-label="系譜マップキャンバス"
          className="flex-1 lg:w-[70%] lg:flex-none h-full min-h-0 pb-14 lg:pb-0"
        >
          <LacquerCanvas
            onSelectTrack={handleSelectTrack}
            onCutNextFromNode={handleCutNextFromNode}
            onEditNode={handleEditNode}
            onEditEdge={handleEditEdge}
            onOpenAddRoot={handleOpenAddRoot}
          />
        </section>

        {/* Right Pane (30% Desktop): Fixed Context Player */}
        {isDesktop ? (
          <section
            aria-label="文脈プレイヤー・インスペクター"
            className="hidden lg:block lg:w-[30%] h-full min-h-0 border-l border-[#111111]"
          >
            <ContextPlayerPane
              onCutNextFromNode={handleCutNextFromNode}
              onEditNode={handleEditNode}
              onOpenAddRoot={handleOpenAddRoot}
              renderDesktopYouTube={true}
            />
          </section>
        ) : (
          <MobilePlayerSheet
            open={mobileSheetOpen}
            onOpenChange={setMobileSheetOpen}
            onCutNextFromNode={handleCutNextFromNode}
            onEditNode={handleEditNode}
            onOpenAddRoot={handleOpenAddRoot}
          />
        )}
      </main>

      <CutGrooveModal
        open={cutIntent !== null}
        intent={cutIntent}
        onClose={() => setCutIntent(null)}
      />

      <EditEdgeModal
        open={editingEdgeId !== null}
        edgeId={editingEdgeId}
        onClose={() => setEditingEdgeId(null)}
      />

      <DiscDataShareModal
        open={shareOpen}
        onClose={() => setShareOpen(false)}
      />
    </div>
  );
}
