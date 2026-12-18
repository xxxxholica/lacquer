"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useSearchParams } from "next/navigation";
import { DiscNotFoundView } from "@/components/disc/DiscNotFoundView";
import { DiscWorkspace } from "@/components/disc/DiscWorkspace";
import { ShareCdPage } from "@/components/disc/ShareCdPage";
import { DiscLoadingScreen } from "@/components/ui/DiscLoadingScreen";
import {
  DEFAULT_MY_USERNAME,
  getCuratedDiscByUsername,
} from "@/constants/catalogDiscs";
import { hydratePortableDisc } from "@/lib/catalogClient";
import { decodePortableDiscPayload } from "@/lib/portableDisc";
import {
  hasSubstantiveDisc,
  localStorageDiscRepository,
} from "@/lib/repository/discRepository";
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
 * Resolves either:
 * 1. `#v1.<payload>` shared portable disc (hydrated via batch iTunes + YouTube lookups),
 * 2. `?status=expired` expired short URL landing view, or
 * 3. `?u=<username>` local / curated disc.
 */
export function StaticDiscRouteView({ mode }: StaticDiscRouteViewProps) {
  const searchParams = useSearchParams();
  const queryUsername = (searchParams.get("u") ?? "").trim();
  const statusParam = (searchParams.get("status") ?? "").trim();

  const hashSnapshot = useSyncExternalStore(
    subscribeToLocationHash,
    getLocationHashSnapshot,
    () => null
  );
  const hashPayload = hashSnapshot ?? "";

  const [resolvedHash, setResolvedHash] = useState<ResolvedHashEntry | null>(
    null
  );

  useEffect(() => {
    if (!hashPayload) return;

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
  }, [hashPayload]);

  if (hashSnapshot === null) {
    return <DiscLoadingScreen />;
  }

  // 1. Shared portable disc from `#v1.<payload>`
  if (hashPayload) {
    if (!resolvedHash || resolvedHash.payload !== hashPayload) {
      return <DiscLoadingScreen label="RESOLVING TRACKS FROM DISC..." />;
    }

    if (resolvedHash.kind === "error") {
      const hasOwnDisc = hasSubstantiveDisc(
        localStorageDiscRepository.loadMyDisc()
      );
      return (
        <DiscNotFoundView
          variant="invalid"
          detailMessage={resolvedHash.message}
          hasOwnDisc={hasOwnDisc}
        />
      );
    }

    if (mode === "qr") {
      return (
        <ShareCdPage
          routeUsername={resolvedHash.disc.username}
          initialCatalogDisc={null}
          sharedDisc={resolvedHash.disc}
          sharedPayload={resolvedHash.payload}
        />
      );
    }

    return (
      <DiscWorkspace
        routeUsername={resolvedHash.disc.username}
        initialCatalogDisc={null}
        sharedDisc={resolvedHash.disc}
        sharedPayload={resolvedHash.payload}
      />
    );
  }

  // 2. Expired short URL redirect landing (`/disc?status=expired`)
  if (statusParam === "expired") {
    const hasOwnDisc = hasSubstantiveDisc(
      localStorageDiscRepository.loadMyDisc()
    );
    return <DiscNotFoundView variant="expired" hasOwnDisc={hasOwnDisc} />;
  }

  // 3. Local or curated disc (`/disc?u=<username>` or `/qr?u=<username>`)
  const resolvedUsername =
    queryUsername ||
    localStorageDiscRepository.loadMyDisc()?.username ||
    DEFAULT_MY_USERNAME;
  const curated = getCuratedDiscByUsername(resolvedUsername);

  if (mode === "qr") {
    return (
      <ShareCdPage
        routeUsername={resolvedUsername}
        initialCatalogDisc={curated}
      />
    );
  }

  return (
    <DiscWorkspace
      routeUsername={resolvedUsername}
      initialCatalogDisc={curated}
    />
  );
}
