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
import { InteractiveLineageCanvas } from "@/components/canvas/InteractiveLineageCanvas";
import { DiscNotFoundView } from "@/components/disc/DiscNotFoundView";
import { HeaderBar } from "@/components/layout/HeaderBar";
import { MobilePlayerSheet } from "@/components/layout/MobilePlayerSheet";
import { ProfileModal } from "@/components/modals/ProfileModal";
import { AudioDeckEngine } from "@/components/player/AudioDeckEngine";
import { ContextPlayerPane } from "@/components/player/ContextPlayerPane";
import { DiscLoadingScreen } from "@/components/ui/DiscLoadingScreen";
import { useIsDesktop } from "@/hooks/useIsDesktop";
import { consumeSkipDiscIntro, markSkipDiscIntro } from "@/lib/discIntroState";
import {
  formatCreatedDiscPath,
  formatDiscHref,
  formatProfilePath,
  formatSharedDiscPath,
  type DiscRouteRef,
} from "@/lib/handle";
import { setCachedHydratedDisc } from "@/lib/hydratedDiscCache";
import {
  getMyDiscStorageSnapshot,
  localStorageDiscRepository,
  subscribeToMyDiscStorage,
} from "@/lib/repository/discRepository";
import { useDiscStore } from "@/store/useDiscStore";
import { usePlayerStore } from "@/store/usePlayerStore";
import type { DiscPlateIndex, LacquerDisc } from "@/types/lacquer";

const DISC_INTRO_DWELL_MS = 650;
const DISC_INTRO_FADE_MS = 260;

interface DiscWorkspaceProps {
  routeRef: DiscRouteRef;
  routeUsername?: string;
  createdDiscId?: string;
  savedDiscId?: string;
  isNewDraft?: boolean;
  initialCatalogDisc?: LacquerDisc | null;
  /** Pre-hydrated read-only disc restored from a shared URL hash or PNG jacket */
  sharedDisc?: LacquerDisc | null;
  /** Encoded `v1.<b64url>` payload for preserving shared links in CD/QR switching */
  sharedPayload?: string;
}

function makeClientDraftId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `disc_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `disc_${Math.random().toString(36).slice(2, 10)}`;
}

export function DiscWorkspace({
  routeRef,
  routeUsername = "",
  createdDiscId,
  savedDiscId,
  isNewDraft = false,
  initialCatalogDisc = null,
  sharedDisc = null,
  sharedPayload,
}: DiscWorkspaceProps) {
  const router = useRouter();
  const isDesktop = useIsDesktop();

  const disc = useDiscStore((s) => s.disc);
  const activeDiscId = useDiscStore((s) => s.activeDiscId);
  const isDraftUnsaved = useDiscStore((s) => s.isDraftUnsaved);
  const isReadOnly = useDiscStore((s) => s.isReadOnly);
  const loadDiscForView = useDiscStore((s) => s.loadDiscForView);
  const forkDiscAsMine = useDiscStore((s) => s.forkDiscAsMine);
  const selectNode = useDiscStore((s) => s.selectNode);
  const setActivePlate = useDiscStore((s) => s.setActivePlate);
  const stopPlayback = usePlayerStore((s) => s.stopPlayback);

  const [draftId] = useState<string>(makeClientDraftId);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [addTargetParentId, setAddTargetParentId] = useState<string | null>(
    null
  );
  const [profileOpen, setProfileOpen] = useState(false);
  const [saveStatusMessage, setSaveStatusMessage] = useState("");
  const skipKey =
    createdDiscId ?? savedDiscId ?? (sharedDisc ? sharedDisc.username : routeUsername || "new");
  const [introPhase, setIntroPhase] = useState<"holding" | "fading" | "done">(
    () => {
      if (typeof window === "undefined") return "holding";
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        return "done";
      }
      if (new URLSearchParams(window.location.search).get("profile") === "1") {
        return "done";
      }
      return consumeSkipDiscIntro(skipKey) ||
        (routeUsername && consumeSkipDiscIntro(routeUsername))
        ? "done"
        : "holding";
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
    resolvedDiscId,
    resolvedIsDraft,
    resolvedReadOnly,
    resolvedPayload,
    resolvedSampleUsername,
    resolvedRouteRef,
    resolvedSavedId,
    notFound,
  } = useMemo(() => {
    if (sharedDisc && sharedPayload) {
      const hasOwn = isClient
        ? localStorageDiscRepository.listCreatedDiscs().length > 0
        : false;
      const savedMatch = isClient
        ? localStorageDiscRepository.findSavedDiscByPayload(sharedPayload)
        : null;
      return {
        hasOwnDisc: hasOwn,
        resolvedDisc: sharedDisc,
        resolvedDiscId: null as string | null,
        resolvedIsDraft: false,
        resolvedReadOnly: true,
        resolvedPayload: sharedPayload,
        resolvedSampleUsername: undefined as string | undefined,
        resolvedRouteRef: routeRef,
        resolvedSavedId: savedMatch?.id ?? null,
        notFound: false,
      };
    }

    if (!isClient) {
      return {
        hasOwnDisc: false,
        resolvedDisc: initialCatalogDisc,
        resolvedDiscId: null as string | null,
        resolvedIsDraft: false,
        resolvedReadOnly: true,
        resolvedPayload: undefined as string | undefined,
        resolvedSampleUsername: initialCatalogDisc?.username,
        resolvedRouteRef: routeRef,
        resolvedSavedId: null as string | null,
        notFound: false,
      };
    }

    void storageSnapshot;
    const createdList = localStorageDiscRepository.listCreatedDiscs();
    const hasOwn = createdList.length > 0;

    // 1. Fresh unsaved draft (`/disc?new=1`)
    if (isNewDraft) {
      const existingDraft = localStorageDiscRepository.findCreatedDiscById(draftId);
      if (existingDraft) {
        return {
          hasOwnDisc: hasOwn,
          resolvedDisc: existingDraft.disc,
          resolvedDiscId: existingDraft.id,
          resolvedIsDraft: false,
          resolvedReadOnly: false,
          resolvedPayload: undefined,
          resolvedSampleUsername: undefined,
          resolvedRouteRef: { kind: "created", id: existingDraft.id } as DiscRouteRef,
          resolvedSavedId: null,
          notFound: false,
        };
      }
      const draft = localStorageDiscRepository.createDraftDisc(draftId);
      return {
        hasOwnDisc: hasOwn,
        resolvedDisc: draft.disc,
        resolvedDiscId: draft.id,
        resolvedIsDraft: true,
        resolvedReadOnly: false,
        resolvedPayload: undefined,
        resolvedSampleUsername: undefined,
        resolvedRouteRef: { kind: "new" } as DiscRouteRef,
        resolvedSavedId: null,
        notFound: false,
      };
    }

    // 2. Persisted created disc (`/disc?id=<id>`)
    if (createdDiscId) {
      const found = localStorageDiscRepository.findCreatedDiscById(createdDiscId);
      if (found) {
        return {
          hasOwnDisc: hasOwn,
          resolvedDisc: found.disc,
          resolvedDiscId: found.id,
          resolvedIsDraft: false,
          resolvedReadOnly: false,
          resolvedPayload: undefined,
          resolvedSampleUsername: undefined,
          resolvedRouteRef: { kind: "created", id: found.id } as DiscRouteRef,
          resolvedSavedId: null,
          notFound: false,
        };
      }
      return {
        hasOwnDisc: hasOwn,
        resolvedDisc: null,
        resolvedDiscId: null,
        resolvedIsDraft: false,
        resolvedReadOnly: true,
        resolvedPayload: undefined,
        resolvedSampleUsername: undefined,
        resolvedRouteRef: routeRef,
        resolvedSavedId: null,
        notFound: true,
      };
    }

    // 3. Saved external or starter sample disc (`/disc?s=<id>`)
    if (savedDiscId) {
      const foundSaved = localStorageDiscRepository.findSavedDiscById(savedDiscId);
      if (foundSaved) {
        return {
          hasOwnDisc: hasOwn,
          resolvedDisc: foundSaved.disc,
          resolvedDiscId: null,
          resolvedIsDraft: false,
          resolvedReadOnly: true,
          resolvedPayload: foundSaved.encodedPayload,
          resolvedSampleUsername: foundSaved.sampleUsername,
          resolvedRouteRef: { kind: "saved", id: foundSaved.id } as DiscRouteRef,
          resolvedSavedId: foundSaved.id,
          notFound: false,
        };
      }
      return {
        hasOwnDisc: hasOwn,
        resolvedDisc: null,
        resolvedDiscId: null,
        resolvedIsDraft: false,
        resolvedReadOnly: true,
        resolvedPayload: undefined,
        resolvedSampleUsername: undefined,
        resolvedRouteRef: routeRef,
        resolvedSavedId: null,
        notFound: true,
      };
    }

    // 4. Sample or legacy `?u=<username>` / bare `/disc`
    if (initialCatalogDisc) {
      const savedSampleMatch =
        localStorageDiscRepository.findSavedDiscBySampleUsername(
          initialCatalogDisc.username
        );
      return {
        hasOwnDisc: hasOwn,
        resolvedDisc: initialCatalogDisc,
        resolvedDiscId: null,
        resolvedIsDraft: false,
        resolvedReadOnly: true,
        resolvedPayload: undefined,
        resolvedSampleUsername: initialCatalogDisc.username,
        resolvedRouteRef: {
          kind: "sample",
          username: initialCatalogDisc.username,
        } as DiscRouteRef,
        resolvedSavedId: savedSampleMatch?.id ?? null,
        notFound: false,
      };
    }

    if (!routeUsername) {
      if (createdList.length > 0) {
        return {
          hasOwnDisc: hasOwn,
          resolvedDisc: createdList[0].disc,
          resolvedDiscId: createdList[0].id,
          resolvedIsDraft: false,
          resolvedReadOnly: false,
          resolvedPayload: undefined,
          resolvedSampleUsername: undefined,
          resolvedRouteRef: {
            kind: "created",
            id: createdList[0].id,
          } as DiscRouteRef,
          resolvedSavedId: null,
          notFound: false,
        };
      }
      const draft = localStorageDiscRepository.createDraftDisc(draftId);
      return {
        hasOwnDisc: hasOwn,
        resolvedDisc: draft.disc,
        resolvedDiscId: draft.id,
        resolvedIsDraft: true,
        resolvedReadOnly: false,
        resolvedPayload: undefined,
        resolvedSampleUsername: undefined,
        resolvedRouteRef: { kind: "new" } as DiscRouteRef,
        resolvedSavedId: null,
        notFound: false,
      };
    }

    const foundByName =
      localStorageDiscRepository.findDiscByUsername(routeUsername);
    if (foundByName) {
      const isOwnedDraft =
        foundByName.isOwner &&
        (!foundByName.id ||
          !localStorageDiscRepository.findCreatedDiscById(foundByName.id));
      const effectiveId = foundByName.isOwner
        ? (foundByName.id ?? draftId)
        : null;
      const savedSampleMatch = !foundByName.isOwner
        ? localStorageDiscRepository.findSavedDiscBySampleUsername(
            foundByName.disc.username
          )
        : null;
      return {
        hasOwnDisc: hasOwn,
        resolvedDisc: foundByName.disc,
        resolvedDiscId: effectiveId,
        resolvedIsDraft: isOwnedDraft,
        resolvedReadOnly: !foundByName.isOwner,
        resolvedPayload: undefined,
        resolvedSampleUsername: foundByName.isOwner
          ? undefined
          : foundByName.disc.username,
        resolvedRouteRef: foundByName.isOwner
          ? isOwnedDraft
            ? ({ kind: "new" } as DiscRouteRef)
            : ({ kind: "created", id: effectiveId! } as DiscRouteRef)
          : ({ kind: "sample", username: foundByName.disc.username } as DiscRouteRef),
        resolvedSavedId: savedSampleMatch?.id ?? null,
        notFound: false,
      };
    }

    return {
      hasOwnDisc: hasOwn,
      resolvedDisc: null,
      resolvedDiscId: null,
      resolvedIsDraft: false,
      resolvedReadOnly: true,
      resolvedPayload: undefined,
      resolvedSampleUsername: undefined,
      resolvedRouteRef: routeRef,
      resolvedSavedId: null,
      notFound: true,
    };
  }, [
    isClient,
    storageSnapshot,
    routeRef,
    routeUsername,
    createdDiscId,
    savedDiscId,
    isNewDraft,
    draftId,
    initialCatalogDisc,
    sharedDisc,
    sharedPayload,
  ]);

  // Sync resolved disc into editor store (avoid clobbering in-progress edits on the same created disc,
  // and keep active plate/track when toggling save/unsave on the same read-only disc)
  useEffect(() => {
    if (!resolvedDisc) return;
    const current = useDiscStore.getState();
    const alreadyLoadedCreated =
      !resolvedReadOnly &&
      !current.isReadOnly &&
      resolvedDiscId !== null &&
      current.activeDiscId === resolvedDiscId;

    if (!alreadyLoadedCreated) {
      const sameReadOnlyDisc =
        resolvedReadOnly &&
        current.isReadOnly &&
        current.disc.username.toLowerCase() ===
          resolvedDisc.username.toLowerCase() &&
        current.disc.nodes.length === resolvedDisc.nodes.length &&
        current.disc.nodes.every(
          (node, idx) => node.id === resolvedDisc.nodes[idx]?.id
        );

      loadDiscForView(resolvedDisc, {
        readOnly: resolvedReadOnly,
        discId: resolvedDiscId,
        isDraft: resolvedIsDraft,
        preservePosition: sameReadOnlyDisc,
      });
    }
  }, [resolvedDisc, resolvedReadOnly, resolvedDiscId, resolvedIsDraft, loadDiscForView]);

  // Stop playback only when unmounting the workspace
  useEffect(() => {
    return () => {
      stopPlayback();
    };
  }, [stopPlayback]);

  // Upgrade `/disc?new=1` to `/disc?id=<id>` only after THIS draft has been saved
  useEffect(() => {
    if (
      !isNewDraft ||
      isReadOnly ||
      isDraftUnsaved ||
      !activeDiscId ||
      activeDiscId !== draftId
    ) {
      return;
    }
    markSkipDiscIntro(activeDiscId);
    router.replace(formatCreatedDiscPath(activeDiscId), { scroll: false });
  }, [isNewDraft, isReadOnly, isDraftUnsaved, activeDiscId, draftId, router]);

  const handleSelectTrack = useCallback(
    (nodeId: string) => {
      selectNode(nodeId);
      const { playingNodeId } = usePlayerStore.getState();
      if (playingNodeId && playingNodeId !== nodeId) {
        stopPlayback();
      }
      if (!isDesktop) {
        setMobileSheetOpen(true);
      }
    },
    [selectNode, stopPlayback, isDesktop]
  );

  const handleMobileSheetOpenChange = useCallback(
    (open: boolean) => {
      setMobileSheetOpen(open);
      if (!open) {
        stopPlayback();
      }
    },
    [stopPlayback]
  );

  const handleOpenSearch = useCallback(
    (parentNodeId?: string | null) => {
      if (isReadOnly) return;
      setAddTargetParentId(parentNodeId ?? null);
      setSearchOpen(true);
    },
    [isReadOnly]
  );

  const handleCloseSearch = useCallback(() => {
    setSearchOpen(false);
    setAddTargetParentId(null);
  }, []);

  const handleAddNextFromNode = useCallback(
    (parentNodeId: string) => {
      if (isReadOnly) return;
      selectNode(parentNodeId);
      setAddTargetParentId(parentNodeId);
      setSearchOpen(true);
    },
    [isReadOnly, selectNode]
  );

  const handleAddTrackFromProfile = useCallback(
    (plateIndex: DiscPlateIndex) => {
      if (isReadOnly) return;
      if (useDiscStore.getState().activePlateIndex !== plateIndex) {
        stopPlayback();
        setActivePlate(plateIndex);
      }
      setProfileOpen(false);
      setAddTargetParentId(null);
      setSearchOpen(true);
    },
    [isReadOnly, setActivePlate, stopPlayback]
  );

  const handleOpenProfile = useCallback(() => {
    stopPlayback();
    setMobileSheetOpen(false);
    setSearchOpen(false);
    setAddTargetParentId(null);
    setProfileOpen(true);
  }, [stopPlayback]);

  const handleUsernameChanged = useCallback(() => {
    if (activeDiscId && routeRef.kind !== "created") {
      markSkipDiscIntro(activeDiscId);
      router.replace(formatCreatedDiscPath(activeDiscId), { scroll: false });
    }
  }, [activeDiscId, routeRef.kind, router]);

  const handleForkDisc = useCallback(() => {
    stopPlayback();
    const forked = forkDiscAsMine(disc);
    setProfileOpen(false);
    markSkipDiscIntro(forked.id);
    router.push(formatCreatedDiscPath(forked.id));
  }, [disc, forkDiscAsMine, router, stopPlayback]);

  const canSaveExternal = Boolean(
    resolvedReadOnly &&
      resolvedDisc &&
      (resolvedPayload || resolvedSampleUsername)
  );
  const isSavedExternal = Boolean(resolvedSavedId);

  const handleToggleSave = useCallback(() => {
    if (!resolvedDisc) return;

    if (resolvedSavedId) {
      if (resolvedPayload) {
        setCachedHydratedDisc(resolvedPayload, resolvedDisc);
      }
      localStorageDiscRepository.removeSavedDisc(resolvedSavedId);
      setSaveStatusMessage("SAVEDから外しました");
      if (savedDiscId) {
        markSkipDiscIntro(resolvedDisc.username);
        if (resolvedPayload) {
          router.replace(formatSharedDiscPath(resolvedPayload), {
            scroll: false,
          });
        } else if (resolvedSampleUsername) {
          router.replace(formatProfilePath(resolvedSampleUsername), {
            scroll: false,
          });
        }
      }
      return;
    }

    if (resolvedPayload) {
      localStorageDiscRepository.saveExternalDisc({
        disc: resolvedDisc,
        encodedPayload: resolvedPayload,
      });
      setSaveStatusMessage("SAVEDに保存しました");
    } else if (resolvedSampleUsername) {
      localStorageDiscRepository.saveSampleDisc(resolvedDisc);
      setSaveStatusMessage("SAVEDに保存しました");
    }
  }, [
    resolvedDisc,
    resolvedPayload,
    resolvedSampleUsername,
    resolvedSavedId,
    savedDiscId,
    router,
  ]);

  const isWaitingClient = !sharedDisc && !isClient && !initialCatalogDisc;
  const isWaitingStoreSync =
    resolvedDisc !== null &&
    (resolvedReadOnly
      ? disc !== resolvedDisc || isReadOnly !== true
      : activeDiscId !== resolvedDiscId || isReadOnly !== false);
  const isReadyToMountWorkspace =
    !isWaitingClient && !isWaitingStoreSync && !notFound;

  const effectiveRouteRef = useMemo<DiscRouteRef>(
    () =>
      !isReadOnly && activeDiscId && !isDraftUnsaved
        ? { kind: "created", id: activeDiscId }
        : resolvedRouteRef,
    [isReadOnly, activeDiscId, isDraftUnsaved, resolvedRouteRef]
  );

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

  // `?profile=1` opens the profile modal once and removes the query flag
  useEffect(() => {
    if (!isReadyToMountWorkspace) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("profile") !== "1") return;
    const frame = window.requestAnimationFrame(() => {
      setProfileOpen(true);
      router.replace(formatDiscHref(effectiveRouteRef), { scroll: false });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [isReadyToMountWorkspace, effectiveRouteRef, router]);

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
            activeView="cd"
            readOnly={isReadOnly}
            routeRef={effectiveRouteRef}
            sharedPayload={resolvedPayload}
            isSaved={isSavedExternal}
            onToggleSave={canSaveExternal ? handleToggleSave : undefined}
            saveStatusMessage={saveStatusMessage}
            onOpenProfile={handleOpenProfile}
            isProfileOpen={profileOpen}
          />

          <main className="flex-1 min-h-0 flex flex-col lg:flex-row relative z-0">
            {isDesktop ? (
              <>
                {/* Left Pane (70% Desktop): Unified Interactive Lineage Canvas */}
                <section
                  aria-label="系譜マップキャンバス"
                  className="lg:w-[70%] lg:flex-none h-full min-h-0"
                >
                  <InteractiveLineageCanvas
                    key={activeDiscId ?? "view"}
                    isDesktop={true}
                    readOnly={isReadOnly}
                    searchOpen={searchOpen}
                    addTargetParentId={addTargetParentId}
                    onOpenSearch={handleOpenSearch}
                    onClearAddTargetParent={() => setAddTargetParentId(null)}
                    onCloseSearch={handleCloseSearch}
                    onSelectTrack={handleSelectTrack}
                  />
                </section>

                {/* Right Pane (30% Desktop): Unified Context Player & Inline Editor */}
                <section
                  aria-label="文脈プレイヤー・インスペクター"
                  className="lg:w-[30%] h-full min-h-0 border-l border-[#111111]"
                >
                  <ContextPlayerPane
                    readOnly={isReadOnly}
                    onAddNextFromNode={handleAddNextFromNode}
                    renderDesktopYouTube={true}
                  />
                </section>
              </>
            ) : (
              /* Mobile Full-Viewport Interactive Correlation Map + Bottom Detail & Editor Sheet */
              <>
                <section
                  aria-label="系譜マップキャンバス"
                  className="flex-1 h-full min-h-0"
                >
                  <InteractiveLineageCanvas
                    key={activeDiscId ?? "view"}
                    isDesktop={false}
                    readOnly={isReadOnly}
                    searchOpen={searchOpen}
                    addTargetParentId={addTargetParentId}
                    onOpenSearch={handleOpenSearch}
                    onClearAddTargetParent={() => setAddTargetParentId(null)}
                    onCloseSearch={handleCloseSearch}
                    onSelectTrack={handleSelectTrack}
                  />
                </section>
                <MobilePlayerSheet
                  readOnly={isReadOnly}
                  open={mobileSheetOpen}
                  onOpenChange={handleMobileSheetOpenChange}
                  onAddNextFromNode={handleAddNextFromNode}
                />
              </>
            )}
          </main>

          <ProfileModal
            open={profileOpen}
            onClose={() => setProfileOpen(false)}
            readOnly={isReadOnly}
            routeRef={effectiveRouteRef}
            sharedPayload={resolvedPayload}
            isSaved={isSavedExternal}
            onToggleSave={canSaveExternal ? handleToggleSave : undefined}
            onSelectTrack={(nodeId) => {
              setProfileOpen(false);
              handleSelectTrack(nodeId);
            }}
            onAddTrack={!isReadOnly ? handleAddTrackFromProfile : undefined}
            onForkDisc={isReadOnly ? handleForkDisc : undefined}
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
