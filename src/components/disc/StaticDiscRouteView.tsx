"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { DiscNotFoundView } from "@/components/disc/DiscNotFoundView";
import { DiscWorkspace } from "@/components/disc/DiscWorkspace";
import { ShareCdPage } from "@/components/disc/ShareCdPage";
import { DiscLoadingScreen } from "@/components/ui/DiscLoadingScreen";
import { getCuratedDiscByUsername } from "@/constants/catalogDiscs";
import { hydratePortableDisc } from "@/lib/catalogClient";
import { markSkipDiscIntro } from "@/lib/discIntroState";
import { formatSavedDiscPath, formatSavedQrPath } from "@/lib/handle";
import {
  getCachedHydratedDisc,
  setCachedHydratedDisc,
} from "@/lib/hydratedDiscCache";
import { decodePortableDiscPayload } from "@/lib/portableDisc";
import { localStorageDiscRepository } from "@/lib/repository/discRepository";
import type { LacquerDisc } from "@/types/lacquer";

export const HASH_NAVIGATED_EVENT = "lacquer:hash-navigated";

function subscribeToLocationHash(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("hashchange", onStoreChange);
  window.addEventListener("popstate", onStoreChange);
  window.addEventListener(HASH_NAVIGATED_EVENT, onStoreChange);
  return () => {
    window.removeEventListener("hashchange", onStoreChange);
    window.removeEventListener("popstate", onStoreChange);
    window.removeEventListener(HASH_NAVIGATED_EVENT, onStoreChange);
  };
}

function getLocationHashSnapshot(): string {
  if (typeof window === "undefined") return "";
  return window.location.hash.replace(/^#/, "").trim();
}

type ResolvedHashEntry =
  | { payload: string; kind: "ready"; disc: LacquerDisc }
  | { payload: string; kind: "error"; message: string };

interface StaticDiscRouteViewProps {
  mode: "disc" | "qr";
}

/**
 * Shared client controller for static `/disc` and `/qr` pages.
 * Resolves:
 * 1. `#v1.<payload>` shared portable disc (from cache / SAVED / batch iTunes+YouTube hydration),
 * 2. `?status=expired` expired short URL landing view,
 * 3. `?new=1` brand-new unsaved draft disc,
 * 4. `?id=<createdId>` locally created disc,
 * 5. `?s=<savedId>` locally saved external disc, or
 * 6. `?u=<username>` sample or legacy local disc.
 */
export function StaticDiscRouteView({ mode }: StaticDiscRouteViewProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const searchKey = searchParams.toString();
  const queryId = (searchParams.get("id") ?? "").trim();
  const querySavedId = (searchParams.get("s") ?? "").trim();
  const queryUsername = (searchParams.get("u") ?? "").trim();
  const statusParam = (searchParams.get("status") ?? "").trim();
  const isNewParam = searchParams.get("new") === "1";
  const autosaveParam = searchParams.get("autosave") === "1";
  const hasExplicitQueryRoute = Boolean(
    queryId || querySavedId || isNewParam || statusParam || queryUsername
  );

  // Next.js App Router transitions update searchParams before history.pushState
  // clears window.location.hash, without firing hashchange/popstate. Sync hash
  // snapshots after commit so `#v1...` -> `?id=...` navigations never stall.
  useEffect(() => {
    window.dispatchEvent(new Event(HASH_NAVIGATED_EVENT));
  }, [searchKey]);

  const hashSnapshot = useSyncExternalStore(
    subscribeToLocationHash,
    getLocationHashSnapshot,
    () => null
  );
  const hashPayload = hasExplicitQueryRoute ? "" : (hashSnapshot ?? "");

  const [resolvedHash, setResolvedHash] = useState<ResolvedHashEntry | null>(
    null
  );

  const instantCachedDisc = hashPayload
    ? (getCachedHydratedDisc(hashPayload) ??
      localStorageDiscRepository.findSavedDiscByPayload(hashPayload)?.disc ??
      null)
    : null;

  const resolvedReadyDisc = hashPayload
    ? (instantCachedDisc ??
      (resolvedHash &&
      resolvedHash.payload === hashPayload &&
      resolvedHash.kind === "ready"
        ? resolvedHash.disc
        : null))
    : null;

  useEffect(() => {
    if (!hashPayload || !autosaveParam || !resolvedReadyDisc) return;
    setCachedHydratedDisc(hashPayload, resolvedReadyDisc);
    const saved = localStorageDiscRepository.saveExternalDisc({
      disc: resolvedReadyDisc,
      encodedPayload: hashPayload,
    });
    markSkipDiscIntro(saved.id);
    router.replace(
      mode === "qr"
        ? formatSavedQrPath(saved.id)
        : formatSavedDiscPath(saved.id),
      { scroll: false }
    );
  }, [hashPayload, autosaveParam, resolvedReadyDisc, mode, router]);

  useEffect(() => {
    if (!hashPayload || instantCachedDisc) return;

    let cancelled = false;
    const controller = new AbortController();

    void (async () => {
      const decoded = await decodePortableDiscPayload(hashPayload);
      if (cancelled) return;
      if (!decoded.success) {
        setResolvedHash({
          payload: hashPayload,
          kind: "error",
          message: decoded.error,
        });
        return;
      }

      try {
        const hydrated = await hydratePortableDisc(
          decoded.data,
          controller.signal
        );
        if (cancelled) return;
        setCachedHydratedDisc(hashPayload, hydrated);
        setResolvedHash({
          payload: hashPayload,
          kind: "ready",
          disc: hydrated,
        });
      } catch {
        if (cancelled || controller.signal.aborted) return;
        setResolvedHash({
          payload: hashPayload,
          kind: "error",
          message:
            "楽曲情報の取得に失敗しました。時間をおいて再度お試しください。",
        });
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [hashPayload, instantCachedDisc]);

  if (hashSnapshot === null) {
    return <DiscLoadingScreen />;
  }

  // 1. Shared portable disc from `#v1.<payload>`
  if (hashPayload) {
    const readyDisc = resolvedReadyDisc;

    if (!readyDisc) {
      if (
        resolvedHash &&
        resolvedHash.payload === hashPayload &&
        resolvedHash.kind === "error"
      ) {
        const hasOwnDisc =
          localStorageDiscRepository.listCreatedDiscs().length > 0;
        return (
          <DiscNotFoundView
            variant="invalid"
            detailMessage={resolvedHash.message}
            hasOwnDisc={hasOwnDisc}
          />
        );
      }
      return <DiscLoadingScreen label="RESOLVING TRACKS FROM DISC..." />;
    }

    if (autosaveParam) {
      return <DiscLoadingScreen label="SAVING TO COLLECTION..." />;
    }

    if (mode === "qr") {
      return (
        <ShareCdPage
          routeRef={{ kind: "shared", payload: hashPayload }}
          routeUsername={readyDisc.username}
          initialCatalogDisc={null}
          sharedDisc={readyDisc}
          sharedPayload={hashPayload}
        />
      );
    }

    return (
      <DiscWorkspace
        routeRef={{ kind: "shared", payload: hashPayload }}
        routeUsername={readyDisc.username}
        initialCatalogDisc={null}
        sharedDisc={readyDisc}
        sharedPayload={hashPayload}
      />
    );
  }

  // 2. Expired short URL redirect landing (`/disc?status=expired`)
  if (statusParam === "expired") {
    const hasOwnDisc =
      localStorageDiscRepository.listCreatedDiscs().length > 0;
    return <DiscNotFoundView variant="expired" hasOwnDisc={hasOwnDisc} />;
  }

  // 3. New unsaved draft (`/disc?new=1` or `/qr?new=1`)
  if (isNewParam) {
    if (mode === "qr") {
      return (
        <ShareCdPage
          routeRef={{ kind: "new" }}
          isNewDraft={true}
          initialCatalogDisc={null}
        />
      );
    }
    return (
      <DiscWorkspace
        routeRef={{ kind: "new" }}
        isNewDraft={true}
        initialCatalogDisc={null}
      />
    );
  }

  // 4. Locally created disc (`/disc?id=<id>` or `/qr?id=<id>`)
  if (queryId) {
    if (mode === "qr") {
      return (
        <ShareCdPage
          routeRef={{ kind: "created", id: queryId }}
          createdDiscId={queryId}
          initialCatalogDisc={null}
        />
      );
    }
    return (
      <DiscWorkspace
        routeRef={{ kind: "created", id: queryId }}
        createdDiscId={queryId}
        initialCatalogDisc={null}
      />
    );
  }

  // 5. Locally saved external disc (`/disc?s=<id>` or `/qr?s=<id>`)
  if (querySavedId) {
    if (mode === "qr") {
      return (
        <ShareCdPage
          routeRef={{ kind: "saved", id: querySavedId }}
          savedDiscId={querySavedId}
          initialCatalogDisc={null}
        />
      );
    }
    return (
      <DiscWorkspace
        routeRef={{ kind: "saved", id: querySavedId }}
        savedDiscId={querySavedId}
        initialCatalogDisc={null}
      />
    );
  }

  // 6. Sample or legacy local disc (`/disc?u=<username>` or `/disc`)
  const curated = queryUsername ? getCuratedDiscByUsername(queryUsername) : null;
  if (curated) {
    if (mode === "qr") {
      return (
        <ShareCdPage
          routeRef={{ kind: "sample", username: curated.username }}
          routeUsername={curated.username}
          initialCatalogDisc={curated}
        />
      );
    }
    return (
      <DiscWorkspace
        routeRef={{ kind: "sample", username: curated.username }}
        routeUsername={curated.username}
        initialCatalogDisc={curated}
      />
    );
  }

  if (mode === "qr") {
    return (
      <ShareCdPage
        routeRef={
          queryUsername
            ? { kind: "sample", username: queryUsername }
            : { kind: "new" }
        }
        routeUsername={queryUsername}
        initialCatalogDisc={null}
      />
    );
  }

  return (
    <DiscWorkspace
      routeRef={
        queryUsername
          ? { kind: "sample", username: queryUsername }
          : { kind: "new" }
      }
      routeUsername={queryUsername}
      initialCatalogDisc={null}
    />
  );
}
