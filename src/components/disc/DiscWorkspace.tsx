"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useRouter } from "next/navigation";
import { LacquerCanvas } from "@/components/canvas/LacquerCanvas";
import { DiscNotFoundView } from "@/components/disc/DiscNotFoundView";
import { HeaderBar } from "@/components/layout/HeaderBar";
import { MobilePlayerSheet } from "@/components/layout/MobilePlayerSheet";
import {
  CutGrooveModal,
  type CutModalIntent,
} from "@/components/modals/CutGrooveModal";
import { EditEdgeModal } from "@/components/modals/EditEdgeModal";
import { ProfileModal } from "@/components/modals/ProfileModal";
import { AudioDeckEngine } from "@/components/player/AudioDeckEngine";
import { ContextPlayerPane } from "@/components/player/ContextPlayerPane";
import { DiscLoadingScreen } from "@/components/ui/DiscLoadingScreen";
import { useIsDesktop } from "@/hooks/useIsDesktop";
import { consumeSkipDiscIntro, markSkipDiscIntro } from "@/lib/discIntroState";
import { formatProfilePath, formatSharedDiscPath } from "@/lib/handle";
import {
  getMyDiscStorageSnapshot,
  hasSubstantiveDisc,
  localStorageDiscRepository,
  subscribeToMyDiscStorage,
} from "@/lib/repository/discRepository";
import { useDiscStore } from "@/store/useDiscStore";
import { usePlayerStore } from "@/store/usePlayerStore";
import type { LacquerDisc } from "@/types/lacquer";

const DISC_INTRO_DWELL_MS = 650;
const DISC_INTRO_FADE_MS = 260;

interface DiscWorkspaceProps {
  routeUsername: string;
  initialCatalogDisc: LacquerDisc | null;
  /** Pre-hydrated read-only disc restored from a shared URL hash or PNG jacket */
  sharedDisc?: LacquerDisc | null;
  /** Encoded `v1.<b64url>` payload for preserving shared links in CD/QR switching */
  sharedPayload?: string;
}

export function DiscWorkspace({
  routeUsername,
  initialCatalogDisc,
  sharedDisc = null,
  sharedPayload,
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
  const [profileOpen, setProfileOpen] = useState(false);
  const [introPhase, setIntroPhase] = useState<"holding" | "fading" | "done">(
    () => {
      if (typeof window === "undefined") return "holding";
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        return "done";
      }
      if (new URLSearchParams(window.location.search).get("profile") === "1") {
        return "done";
      }
      const skipKey = sharedDisc ? sharedDisc.username : routeUsername;
      return consumeSkipDiscIntro(skipKey) ? "done" : "holding";
    }
  );
  const mountedAtRef = useRef<number | null>(null);

  const storageSnapshot = useSyncExternalStore(
    subscribeToMyDiscStorage,
    getMyDiscStorageSnapshot,
    () => null
  );
  const isClient = storageSnapshot !== null;

  const {
    hasOwnDisc,
    resolvedDisc,
    resolvedReadOnly,
    notFound,
  } = useMemo(() => {
    if (sharedDisc) {
      const savedMine = isClient ? localStorageDiscRepository.loadMyDisc() : null;
      return {
        hasOwnDisc: hasSubstantiveDisc(savedMine),
        resolvedDisc: sharedDisc,
        resolvedReadOnly: true,
        notFound: false,
      };
    }

    if (!isClient) {
      return {
        hasOwnDisc: false,
        resolvedDisc: initialCatalogDisc,
        resolvedReadOnly: true,
        notFound: false,
      };
    }

    void storageSnapshot;
    const savedMine = localStorageDiscRepository.loadMyDisc();
    const hasOwn = hasSubstantiveDisc(savedMine);
    const found = localStorageDiscRepository.findDiscByUsername(routeUsername);
    const resolved = found
      ? { disc: found.disc, readOnly: !found.isOwner, notFound: false }
      : initialCatalogDisc
        ? { disc: initialCatalogDisc, readOnly: true, notFound: false }
        : { disc: null, readOnly: true, notFound: true };

    return {
      hasOwnDisc: hasOwn,
      resolvedDisc: resolved.disc,
      resolvedReadOnly: resolved.readOnly,
      notFound: resolved.notFound,
    };
  }, [isClient, storageSnapshot, routeUsername, initialCatalogDisc, sharedDisc]);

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

  const handleOpenProfile = useCallback(() => {
    setMobileSheetOpen(false);
    setProfileOpen(true);
  }, []);

  const handleUsernameChanged = useCallback(
    (nextUsername: string) => {
      setProfileOpen(false);
      markSkipDiscIntro(nextUsername);
      router.replace(formatProfilePath(nextUsername));
    },
    [router]
  );

  const handleForkDisc = useCallback(() => {
    stopPlayback();
    const forked = forkDiscAsMine(disc);
    setProfileOpen(false);
    router.push(formatProfilePath(forked.username));
  }, [disc, forkDiscAsMine, router, stopPlayback]);

  const isWaitingClient = !sharedDisc && !isClient && !initialCatalogDisc;
  const isWaitingStoreSync =
    resolvedDisc !== null &&
    (sharedDisc
      ? disc !== sharedDisc
      : disc.username.toLowerCase() !== resolvedDisc.username.toLowerCase() ||
        isReadOnly !== resolvedReadOnly);
  const isReadyToMountWorkspace =
    !isWaitingClient && !isWaitingStoreSync && !notFound;

  useEffect(() => {
    if (mountedAtRef.current === null) {
      mountedAtRef.current = Date.now();
    }
    if (introPhase === "done") return;
    if (introPhase === "holding") {
      if (!isReadyToMountWorkspace) return;
      const elapsed = Date.now() - mountedAtRef.current;
      const remaining = Math.max(0, DISC_INTRO_DWELL_MS - elapsed);
      const timer = window.setTimeout(() => {
        setIntroPhase("fading");
      }, remaining);
      return () => window.clearTimeout(timer);
    }
    const timer = window.setTimeout(() => {
      setIntroPhase("done");
    }, DISC_INTRO_FADE_MS);
    return () => window.clearTimeout(timer);
  }, [introPhase, isReadyToMountWorkspace]);

  // `?profile=1` (e.g. from the home header menu or QR header) opens the profile modal once
  useEffect(() => {
    if (!isReadyToMountWorkspace) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("profile") !== "1") return;
    const frame = window.requestAnimationFrame(() => {
      setProfileOpen(true);
      const cleanPath = sharedPayload
        ? formatSharedDiscPath(sharedPayload)
        : formatProfilePath(disc.username);
      router.replace(cleanPath, { scroll: false });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [isReadyToMountWorkspace, disc.username, sharedPayload, router]);

  if (notFound && !isWaitingClient) {
    return (
      <DiscNotFoundView routeUsername={routeUsername} hasOwnDisc={hasOwnDisc} />
    );
  }

  return (
    <div className="relative h-dvh w-full flex flex-col overflow-hidden bg-[#FAFAFA]">
      {isReadyToMountWorkspace ? (
        <>
          <AudioDeckEngine />

          <HeaderBar
            username={disc.username}
            avatarUrl={disc.avatarUrl}
            bio={disc.bio}
            activeView="cd"
            readOnly={isReadOnly}
            sharedPayload={sharedPayload}
            onOpenProfile={handleOpenProfile}
            isProfileOpen={profileOpen}
          />

          <main className="flex-1 min-h-0 flex flex-col lg:flex-row relative z-0">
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

          <ProfileModal
            open={profileOpen}
            onClose={() => setProfileOpen(false)}
            readOnly={isReadOnly}
            sharedPayload={sharedPayload}
            onSelectTrack={(nodeId) => {
              setProfileOpen(false);
              handleSelectTrack(nodeId);
            }}
            onForkDisc={
              isReadOnly
                ? () => {
                    handleForkDisc();
                  }
                : undefined
            }
            onUsernameChanged={handleUsernameChanged}
          />
        </>
      ) : null}

      {!isReadyToMountWorkspace || introPhase !== "done" ? (
        <DiscLoadingScreen
          key="disc-loading"
          overlay={true}
          fadingOut={isReadyToMountWorkspace && introPhase === "fading"}
        />
      ) : null}
    </div>
  );
}
