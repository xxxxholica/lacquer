"use client";

import { useEffect, useId, useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ImageUp, Pencil, Plus, Search, X } from "lucide-react";
import { DiscImageImportTrigger } from "@/components/disc/DiscImageImportTrigger";
import { CdJewelCaseCard } from "@/components/gallery/CdJewelCaseCard";
import { AccountMenu } from "@/components/layout/AccountMenu";
import { ProfileModal } from "@/components/modals/ProfileModal";
import { useDiscStore } from "@/store/useDiscStore";
import {
  CURATED_DISCS,
  DEFAULT_MY_USERNAME,
} from "@/constants/catalogDiscs";
import { importDiscFromImageFile } from "@/lib/discImageImport";
import { clearSkipDiscIntro } from "@/lib/discIntroState";
import { formatProfilePath, formatSharedDiscPath } from "@/lib/handle";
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
  const router = useRouter();
  const loadDiscForView = useDiscStore((s) => s.loadDiscForView);
  const openProfile = (target: CatalogDiscEntry) => {
    // Own disc: load into the editor store so edit / reset work in place
    if (target.isOwner) {
      loadDiscForView(target.disc, { readOnly: false });
    }
    setProfileEntry(target);
  };
  const [profileEntry, setProfileEntry] = useState<CatalogDiscEntry | null>(
    null
  );
  const [query, setQuery] = useState("");
  const [dropActive, setDropActive] = useState(false);
  const [dropError, setDropError] = useState<string | null>(null);
  const searchId = useId();

  const handleDroppedImage = async (file: File | undefined) => {
    if (!file) return;
    setDropError(null);
    const result = await importDiscFromImageFile(file);
    if (!result.ok) {
      setDropError(result.error);
      return;
    }
    router.push(formatSharedDiscPath(result.encodedPayload));
  };

  useEffect(() => {
    clearSkipDiscIntro();
  }, []);

  const storageSnapshot = useSyncExternalStore(
    subscribeToMyDiscStorage,
    getMyDiscStorageSnapshot,
    () => null
  );
  const isClient = storageSnapshot !== null;

  const { entries, myUsername, hasOwnDisc } = useMemo(() => {
    if (!isClient) {
      return {
        entries: INITIAL_CURATED_ENTRIES,
        myUsername: DEFAULT_MY_USERNAME,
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
      hasOwnDisc: hasOwn,
    };
  }, [isClient, storageSnapshot]);

  const myEntry = hasOwnDisc
    ? entries.find((entry) => entry.isOwner) ?? null
    : null;
  const galleryEntries = useMemo(
    () => entries.filter((entry) => !entry.isOwner),
    [entries]
  );

  const filteredEntries = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return galleryEntries;
    return galleryEntries.filter(({ disc }) => {
      if (disc.username.toLowerCase().includes(q)) return true;
      if (disc.bio?.toLowerCase().includes(q)) return true;
      return disc.nodes.some(
        (node) =>
          node.title.toLowerCase().includes(q) ||
          node.artist.toLowerCase().includes(q)
      );
    });
  }, [galleryEntries, query]);

  return (
    <div
      className="min-h-dvh w-full flex flex-col bg-[#FAFAFA] text-[#111111] relative"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setDropActive(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) {
          setDropActive(false);
        }
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.files?.length) return;
        e.preventDefault();
        setDropActive(false);
        void handleDroppedImage(e.dataTransfer.files[0]);
      }}
    >
      {dropActive ? (
        <div
          aria-live="polite"
          className="fixed inset-0 z-50 bg-[#111111]/80 flex items-center justify-center p-6 pointer-events-none"
        >
          <div className="bg-white border-2 border-[#111111] shadow-[6px_6px_0px_#111111] px-8 py-6 text-center">
            <ImageUp className="w-8 h-8 mx-auto text-[#111111]" aria-hidden="true" />
            <p className="mt-2 font-mono text-sm font-bold tracking-wider text-[#111111]">
              ジャケット画像をドロップして復元
            </p>
            <p className="mt-1 text-xs text-[#666666]">
              PNG原本メタデータまたは画像内QRからディスクを開きます
            </p>
          </div>
        </div>
      ) : null}
      {/* Top Utility Bar */}
      <header className="h-11 px-3 lg:px-4 bg-white border-b border-[#111111] flex items-center justify-between gap-2.5 sticky top-0 z-40">
        <Link
          href="/"
          className="font-mono text-xs font-bold tracking-wider text-[#111111] whitespace-nowrap"
        >
          LACQUER
        </Link>

        <AccountMenu
          onOpenProfile={(myDisc) =>
            openProfile({ disc: myDisc, isOwner: true, isCurated: false })
          }
        />
      </header>

      {/* Continuous Editorial Grid Canvas: Hero + Gallery */}
      <main className="flex-1 lacquer-grid-bg relative z-0 isolate">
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
            この曲が好きになったのは、あの曲があったから。そんなつながりを12曲で一枚のCDに。みんなのCDを開いて、音の道すじを聴いてみよう。
          </p>

          <div className="mt-6 flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <Link
                href={formatProfilePath(myUsername)}
                className="px-4 py-2.5 bg-[#111111] text-white text-xs font-bold tracking-wider inline-flex items-center justify-center gap-2 hover:bg-[#333333] whitespace-nowrap shrink-0 transition-colors"
              >
                {hasOwnDisc ? (
                  <Pencil className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
                )}
                <span>{hasOwnDisc ? "原盤を編む" : "新規作成"}</span>
              </Link>

              <DiscImageImportTrigger variant="button" />
            </div>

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

          {dropError ? (
            <p
              role="status"
              aria-live="polite"
              className="mt-3 max-w-lg px-3 py-2 bg-[#111111] text-white text-xs flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{dropError}</span>
            </p>
          ) : null}

          </div>
        </section>

        {/* My Disc */}
        <section aria-labelledby="my-disc-heading">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-2 pb-8 sm:pb-10">
            <h2
              id="my-disc-heading"
              className="font-mono text-xs font-bold tracking-widest text-[#111111] uppercase mb-5"
            >
              MY DISC
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-7 gap-y-8">
              {myEntry ? (
                <CdJewelCaseCard
                  entry={myEntry}
                  priority={true}
                  onOpenProfile={openProfile}
                />
              ) : (
                <Link
                  href={formatProfilePath(DEFAULT_MY_USERNAME)}
                  className="group aspect-[142/125] w-full border border-dashed border-[#111111] bg-white/70 hover:bg-white hover:border-solid flex flex-col items-center justify-center gap-3 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#111111]"
                >
                  <span className="w-10 h-10 border border-[#111111] bg-white text-[#111111] group-hover:bg-[#111111] group-hover:text-white inline-flex items-center justify-center transition-colors">
                    <Plus className="w-4 h-4" aria-hidden="true" />
                  </span>
                  <span className="text-xs font-bold tracking-wider text-[#111111]">
                    新規作成
                  </span>
                  <span className="text-[11px] text-[#666666]">
                    好きな曲のつながりを12曲で一枚のCDに
                  </span>
                </Link>
              )}
            </div>
          </div>
        </section>

        {/* Gallery Grid */}
        <section aria-labelledby="gallery-heading">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-2 pb-10 sm:pb-12">
          <div className="mb-5">
            <h2
              id="gallery-heading"
              className="font-mono text-xs font-bold tracking-widest text-[#111111] uppercase shrink-0"
            >
              GALLERY — {String(filteredEntries.length).padStart(2, "0")} DISCS
            </h2>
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
                  priority={!myEntry && index < 2}
                  onOpenProfile={openProfile}
                />
              ))}
            </div>
          )}
          </div>
        </section>
      </main>

      <ProfileModal
        open={profileEntry !== null}
        onClose={() => setProfileEntry(null)}
        readOnly={!profileEntry?.isOwner}
        discOverride={profileEntry?.isOwner ? undefined : profileEntry?.disc}
        showOpenLink={true}
        onSelectTrack={() => {
          if (!profileEntry) return;
          const targetUsername = profileEntry.isOwner
            ? useDiscStore.getState().disc.username
            : profileEntry.disc.username;
          const path = formatProfilePath(targetUsername);
          setProfileEntry(null);
          router.push(path);
        }}
      />
    </div>
  );
}
