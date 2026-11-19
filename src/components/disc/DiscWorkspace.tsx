"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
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
import { DEFAULT_MY_USERNAME } from "@/constants/catalogDiscs";
import { useIsDesktop } from "@/hooks/useIsDesktop";
import { formatProfilePath } from "@/lib/handle";
import {
  getMyDiscStorageSnapshot,
  hasSubstantiveDisc,
  localStorageDiscRepository,
  subscribeToMyDiscStorage,
} from "@/lib/repository/discRepository";
import { useDiscStore } from "@/store/useDiscStore";
import { usePlayerStore } from "@/store/usePlayerStore";
import type { LacquerDisc } from "@/types/lacquer";

interface DiscWorkspaceProps {
  routeUsername: string;
  initialCatalogDisc: LacquerDisc | null;
}

export function DiscWorkspace({
  routeUsername,
  initialCatalogDisc,
}: DiscWorkspaceProps) {
  const router = useRouter();
  const isDesktop = useIsDesktop();

  const disc = useDiscStore((s) => s.disc);
  const isReadOnly = useDiscStore((s) => s.isReadOnly);
  const loadDiscForView = useDiscStore((s) => s.loadDiscForView);
  const forkDiscAsMine = useDiscStore((s) => s.forkDiscAsMine);
  const selectNode = useDiscStore((s) => s.selectNode);
  const stopPlayback = usePlayerStore((s) => s.stopPlayback);

  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [cutIntent, setCutIntent] = useState<CutModalIntent | null>(null);
  const [editingEdgeId, setEditingEdgeId] = useState<string | null>(null);
  const [shareOpen, setShareOpen] = useState(false);

  const storageSnapshot = useSyncExternalStore(
    subscribeToMyDiscStorage,
    getMyDiscStorageSnapshot,
    () => null
  );
  const isClient = storageSnapshot !== null;

  const {
    myUsername,
    hasOwnDisc,
    resolvedDisc,
    resolvedReadOnly,
    notFound,
  } = useMemo(() => {
    if (!isClient) {
      return {
        myUsername: DEFAULT_MY_USERNAME,
        hasOwnDisc: false,
        resolvedDisc: initialCatalogDisc,
        resolvedReadOnly: true,
        notFound: false,
      };
    }

    void storageSnapshot;
    const savedMine = localStorageDiscRepository.loadMyDisc();
    const hasOwn = hasSubstantiveDisc(savedMine);
    const fallbackUsername =
      hasOwn && savedMine ? savedMine.username : DEFAULT_MY_USERNAME;
    const found = localStorageDiscRepository.findDiscByUsername(routeUsername);
    const resolved = found
      ? { disc: found.disc, readOnly: !found.isOwner, notFound: false }
      : initialCatalogDisc
        ? { disc: initialCatalogDisc, readOnly: true, notFound: false }
        : { disc: null, readOnly: true, notFound: true };

    return {
      myUsername: fallbackUsername,
      hasOwnDisc: hasOwn,
      resolvedDisc: resolved.disc,
      resolvedReadOnly: resolved.readOnly,
      notFound: resolved.notFound,
    };
  }, [isClient, storageSnapshot, routeUsername, initialCatalogDisc]);

  useEffect(() => {
    if (resolvedDisc) {
      loadDiscForView(resolvedDisc, { readOnly: resolvedReadOnly });
    }
    return () => {
      stopPlayback();
    };
  }, [resolvedDisc, resolvedReadOnly, loadDiscForView, stopPlayback]);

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
      if (isReadOnly) return;
      selectNode(parentNodeId);
      setMobileSheetOpen(false);
      setCutIntent({ kind: "add-derived", parentNodeId });
    },
    [isReadOnly, selectNode]
  );

  const handleEditNode = useCallback(
    (nodeId: string) => {
      if (isReadOnly) return;
      selectNode(nodeId);
      setMobileSheetOpen(false);
      setCutIntent({ kind: "edit-node", nodeId });
    },
    [isReadOnly, selectNode]
  );

  const handleEditEdge = useCallback(
    (edgeId: string) => {
      if (isReadOnly) return;
      setMobileSheetOpen(false);
      setEditingEdgeId(edgeId);
    },
    [isReadOnly]
  );

  const handleOpenAddRoot = useCallback(() => {
    if (isReadOnly) return;
    setMobileSheetOpen(false);
    setCutIntent({ kind: "add-root" });
  }, [isReadOnly]);

  const handleUsernameChanged = useCallback(
    (nextUsername: string) => {
      setShareOpen(false);
      router.replace(formatProfilePath(nextUsername));
    },
    [router]
  );

  const handleForkDisc = useCallback(() => {
    stopPlayback();
    const forked = forkDiscAsMine(disc);
    setShareOpen(false);
    router.push(formatProfilePath(forked.username));
  }, [disc, forkDiscAsMine, router, stopPlayback]);

  const isWaitingClient = !isClient && !initialCatalogDisc;
  const isWaitingStoreSync =
    resolvedDisc !== null &&
    disc.username.toLowerCase() !== resolvedDisc.username.toLowerCase();

  if (isWaitingClient || isWaitingStoreSync) {
    return (
      <div className="h-dvh w-full bg-[#FAFAFA] flex items-center justify-center font-mono text-xs text-[#666666]">
        LOADING DISC...
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="min-h-dvh w-full flex flex-col bg-[#FAFAFA] text-[#111111]">
        <header className="h-11 px-4 bg-white border-b border-[#111111] flex items-center justify-between">
          <Link
            href="/"
            className="font-mono text-xs font-bold tracking-wider text-[#111111] hover:underline"
          >
            LACQUER
          </Link>
          <Link
            href="/studio"
            className="px-2.5 py-1 border border-[#111111] bg-[#111111] text-white font-mono text-[10px] tracking-wider"
          >
            {hasOwnDisc ? "自分の原盤" : "新規作成"}
          </Link>
        </header>

        <main className="flex-1 lacquer-grid-bg flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white border-2 border-[#111111] shadow-[6px_6px_0px_#111111] p-6">
            <p className="font-mono text-[10px] tracking-widest text-[#666666] uppercase">
              404 / DISC NOT FOUND
            </p>
            <h1 className="text-lg font-bold text-[#111111] mt-1">
              @{routeUsername} の原盤が見つかりません
            </h1>
            <p className="text-xs text-[#555555] leading-relaxed mt-2">
              URLに誤りがあるか、まだこのユーザー名の原盤が登録されていません。
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <Link
                href="/"
                className="px-4 py-2 bg-[#111111] text-white text-xs font-bold tracking-wider hover:bg-[#333333]"
              >
                トップギャラリーへ
              </Link>
              <Link
                href="/studio"
                className="px-4 py-2 border border-[#111111] bg-white text-[#111111] text-xs font-bold tracking-wider hover:bg-[#FAFAFA]"
              >
                {hasOwnDisc ? "自分の原盤を開く" : "新規作成"}
              </Link>
            </div>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="h-dvh w-full flex flex-col overflow-hidden bg-[#FAFAFA]">
      <AudioDeckEngine />

      <HeaderBar
        onOpenShareModal={() => setShareOpen(true)}
        readOnly={isReadOnly}
        myUsername={myUsername}
        hasOwnDisc={hasOwnDisc}
      />

      <main className="flex-1 min-h-0 flex flex-col lg:flex-row relative">
        {/* Left Pane (70% Desktop / 100% Mobile): Orthogonal DAG Canvas */}
        <section
          aria-label="系譜マップキャンバス"
          className="flex-1 lg:w-[70%] lg:flex-none h-full min-h-0 pb-14 lg:pb-0"
        >
          <LacquerCanvas
            readOnly={isReadOnly}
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
              readOnly={isReadOnly}
              onCutNextFromNode={handleCutNextFromNode}
              onEditNode={handleEditNode}
              onOpenAddRoot={handleOpenAddRoot}
              renderDesktopYouTube={true}
            />
          </section>
        ) : (
          <MobilePlayerSheet
            readOnly={isReadOnly}
            open={mobileSheetOpen}
            onOpenChange={setMobileSheetOpen}
            onCutNextFromNode={handleCutNextFromNode}
            onEditNode={handleEditNode}
            onOpenAddRoot={handleOpenAddRoot}
          />
        )}
      </main>

      {!isReadOnly ? (
        <>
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
        </>
      ) : null}

      <DiscDataShareModal
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        readOnly={isReadOnly}
        onUsernameChanged={handleUsernameChanged}
        onForkDisc={handleForkDisc}
      />
    </div>
  );
}
