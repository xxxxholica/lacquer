"use client";

import { useId, useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Plus, Search, X } from "lucide-react";
import { CdJewelCaseCard } from "@/components/gallery/CdJewelCaseCard";
import { UserAvatar } from "@/components/ui/UserAvatar";
import {
  CURATED_DISCS,
  DEFAULT_MY_USERNAME,
} from "@/constants/catalogDiscs";
import { formatProfilePath } from "@/lib/handle";
import {
  getMyDiscStorageSnapshot,
  hasSubstantiveDisc,
  localStorageDiscRepository,
  subscribeToMyDiscStorage,
} from "@/lib/repository/discRepository";
import type { CatalogDiscEntry } from "@/types/lacquer";

const INITIAL_CURATED_ENTRIES: CatalogDiscEntry[] = CURATED_DISCS.map(
  (disc) => ({
    disc,
    isOwner: false,
    isCurated: true,
  })
);

export function TopGalleryPage() {
  const [query, setQuery] = useState("");
  const searchId = useId();

  const storageSnapshot = useSyncExternalStore(
    subscribeToMyDiscStorage,
    getMyDiscStorageSnapshot,
    () => null
  );
  const isClient = storageSnapshot !== null;

  const { entries, myUsername, myAvatarUrl, hasOwnDisc } = useMemo(() => {
    if (!isClient) {
      return {
        entries: INITIAL_CURATED_ENTRIES,
        myUsername: DEFAULT_MY_USERNAME,
        myAvatarUrl: undefined as string | undefined,
        hasOwnDisc: false,
      };
    }

    // Recompute from repository whenever localStorage snapshot changes.
    void storageSnapshot;
    const mine = localStorageDiscRepository.loadMyDisc();
    const hasOwn = hasSubstantiveDisc(mine);
    const catalog = localStorageDiscRepository.listCatalogEntries();
    return {
      entries: catalog,
      myUsername: hasOwn && mine ? mine.username : DEFAULT_MY_USERNAME,
      myAvatarUrl: hasOwn ? mine?.avatarUrl : undefined,
      hasOwnDisc: hasOwn,
    };
  }, [isClient, storageSnapshot]);

  const filteredEntries = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter(({ disc }) => {
      if (disc.username.toLowerCase().includes(q)) return true;
      if (disc.bio?.toLowerCase().includes(q)) return true;
      return disc.nodes.some(
        (node) =>
          node.title.toLowerCase().includes(q) ||
          node.artist.toLowerCase().includes(q)
      );
    });
  }, [entries, query]);

  return (
    <div className="min-h-dvh w-full flex flex-col bg-[#FAFAFA] text-[#111111]">
      {/* Top Utility Bar */}
      <header className="h-11 px-3 lg:px-4 bg-white border-b border-[#111111] flex items-center justify-between gap-2.5 sticky top-0 z-30">
        <Link
          href="/"
          className="font-mono text-xs font-bold tracking-wider text-[#111111] whitespace-nowrap"
        >
          LACQUER
        </Link>

        {hasOwnDisc ? (
          <Link
            href={formatProfilePath(myUsername)}
            className="inline-flex items-center gap-2 px-2.5 py-1 border border-[#111111] bg-white hover:bg-[#111111] hover:text-white transition-colors font-mono text-[11px]"
          >
            <UserAvatar
              username={myUsername}
              avatarUrl={myAvatarUrl}
              sizeClass="w-4 h-4"
              decorative={true}
            />
            <span>@{myUsername}</span>
          </Link>
        ) : (
          <Link
            href={formatProfilePath(DEFAULT_MY_USERNAME)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 border border-[#111111] bg-[#111111] text-white hover:bg-[#333333] transition-colors font-mono text-[11px] font-bold tracking-wider"
          >
            <Plus className="w-3.5 h-3.5 shrink-0" />
            <span>新規作成</span>
          </Link>
        )}
      </header>

      {/* Continuous Editorial Grid Canvas: Hero + Gallery */}
      <main className="flex-1 lacquer-grid-bg">
        {/* Hero: Title + Description + CTA/Search */}
        <section>
          <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-8 sm:pt-11 pb-6 sm:pb-8">
          <p className="font-mono text-[10px] tracking-[0.2em] text-[#666666] uppercase">
            12&quot; MASTER DISC ARCHIVE &amp; CONTEXT PLAYER
          </p>
          <h1 className="font-mono text-3xl sm:text-5xl font-bold tracking-[0.14em] text-[#111111] mt-1.5">
            LACQUER
          </h1>
          <p className="mt-3 max-w-2xl text-[13px] sm:text-[15px] leading-relaxed text-[#333333]">
            再生数ランキングではなく、どの曲からどの曲へどんな美学で辿り着いたかの文脈を最大12曲の系譜図（DAG）として刻む音楽ポートレート。みんなのCDケースを開いて、音の繋がりを辿りながら試聴できます。
          </p>

          <div className="mt-6 flex flex-col sm:flex-row sm:items-center gap-3">
            <Link
              href={formatProfilePath(myUsername)}
              className="px-4 py-2.5 bg-[#111111] text-white text-xs font-bold tracking-wider inline-flex items-center justify-center gap-2 hover:bg-[#333333] whitespace-nowrap shrink-0 transition-colors"
            >
              {hasOwnDisc ? null : <Plus className="w-4 h-4 shrink-0" />}
              <span>{hasOwnDisc ? "自分の原盤を編む" : "新規作成"}</span>
            </Link>

            <search className="flex-1 max-w-md">
              <div className="relative flex items-center">
                <label htmlFor={searchId} className="sr-only">
                  原盤を検索
                </label>
                <Search
                  aria-hidden="true"
                  className="w-3.5 h-3.5 text-[#666666] absolute left-3 pointer-events-none"
                />
                <input
                  id={searchId}
                  name="q"
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="ユーザー名・アーティスト・曲名で絞り込み..."
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  className="w-full pl-8 pr-8 py-2 border border-[#111111] bg-white text-xs placeholder:text-[#767676]"
                />
                {query ? (
                  <button
                    type="button"
                    onClick={() => setQuery("")}
                    aria-label="検索条件をクリア"
                    className="absolute right-2 w-6 h-6 inline-flex items-center justify-center text-[#666666] hover:text-[#111111]"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                ) : null}
              </div>
            </search>
          </div>
          </div>
        </section>

        {/* Gallery Grid */}
        <section>
          <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-2 pb-10 sm:pb-12">
          <div className="flex items-center justify-between gap-2 mb-5">
            <h2 className="font-mono text-xs font-bold tracking-widest text-[#111111] uppercase">
              GALLERY — {String(filteredEntries.length).padStart(2, "0")} DISCS
            </h2>
            {query ? (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="font-mono text-[11px] text-[#666666] hover:text-[#111111] underline"
              >
                すべて表示
              </button>
            ) : null}
          </div>

          {filteredEntries.length === 0 ? (
            <div className="border border-[#111111] bg-white p-8 text-center max-w-md mx-auto">
              <p className="text-sm font-bold text-[#111111]">
                一致する原盤が見つかりませんでした
              </p>
              <p className="mt-1.5 text-xs text-[#666666]">
                別のユーザー名やアーティスト名でお試しください。
              </p>
              <button
                type="button"
                onClick={() => setQuery("")}
                className="mt-4 px-4 py-2 border border-[#111111] bg-[#111111] text-white text-xs font-bold tracking-wider hover:bg-[#333333]"
              >
                検索をリセット
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-7 gap-y-8">
              {filteredEntries.map((entry, index) => (
                <CdJewelCaseCard
                  key={`${entry.isOwner ? "own" : "curated"}_${entry.disc.username}`}
                  entry={entry}
                  priority={index < 2}
                />
              ))}
            </div>
          )}
          </div>
        </section>
      </main>
    </div>
  );
}
