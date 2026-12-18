"use client";

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Check,
  ImageUp,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { EmptyDiscSlotCard } from "@/components/gallery/CdCaseSlotCard";
import { CdJewelCaseCard } from "@/components/gallery/CdJewelCaseCard";
import { AccountMenu } from "@/components/layout/AccountMenu";
import { ProfileModal } from "@/components/modals/ProfileModal";
import { importDiscFromImageFile } from "@/lib/discImageImport";
import { clearSkipDiscIntro, markSkipDiscIntro } from "@/lib/discIntroState";
import {
  formatCreatedDiscPath,
  formatDiscHref,
  formatNewDiscPath,
  formatSharedDiscPath,
  type DiscRouteRef,
} from "@/lib/handle";
import {
  createDefaultStarterSavedDiscs,
  getMyDiscStorageSnapshot,
  localStorageDiscRepository,
  MAX_CREATED_DISCS,
  MAX_SAVED_DISCS,
  subscribeToMyDiscStorage,
} from "@/lib/repository/discRepository";
import { useDiscStore } from "@/store/useDiscStore";
import type { CatalogDiscEntry } from "@/types/lacquer";

const INITIAL_SAVED_ENTRIES: CatalogDiscEntry[] =
  createDefaultStarterSavedDiscs().map(
    ({ id, disc, encodedPayload, sampleUsername, savedAt }) => ({
      id,
      kind: "saved",
      disc,
      isOwner: false,
      isCurated: Boolean(sampleUsername),
      encodedPayload,
      sampleUsername,
      savedAt,
    })
  );

function getEntryRouteRef(entry: CatalogDiscEntry): DiscRouteRef {
  if (entry.kind === "created") {
    return { kind: "created", id: entry.id };
  }
  if (entry.kind === "saved") {
    return { kind: "saved", id: entry.id };
  }
  return { kind: "sample", username: entry.disc.username };
}

function matchesSearchQuery(entry: CatalogDiscEntry, lowerQuery: string): boolean {
  const { disc } = entry;
  if (disc.username.toLowerCase().includes(lowerQuery)) return true;
  if (disc.bio?.toLowerCase().includes(lowerQuery)) return true;
  return disc.nodes.some(
    (node) =>
      node.title.toLowerCase().includes(lowerQuery) ||
      node.artist.toLowerCase().includes(lowerQuery)
  );
}

function computeTrailingEmptySlotIndices(
  filledCount: number,
  columns = 3
): number[] {
  const targetCount =
    filledCount === 0
      ? columns
      : Math.ceil(filledCount / columns) * columns;
  const trailingCount = Math.max(0, targetCount - filledCount);
  return Array.from({ length: trailingCount }, (_, idx) => filledCount + idx + 1);
}

const SHELF_ICON_PRIMARY_CLASS =
  "w-7 h-7 border border-[#111111] bg-[#111111] text-white hover:bg-[#333333] inline-flex items-center justify-center cursor-pointer transition-colors active:scale-[0.95] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111]";

const SHELF_ICON_DANGER_CLASS =
  "w-7 h-7 border border-[#DC2626] bg-[#DC2626] text-white hover:bg-[#B91C1C] hover:border-[#B91C1C] inline-flex items-center justify-center cursor-pointer transition-colors active:scale-[0.95] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DC2626]";

const SHELF_ICON_DANGER_DISABLED_CLASS =
  "w-7 h-7 border border-[#DC2626]/35 bg-white/75 text-[#DC2626]/40 inline-flex items-center justify-center cursor-not-allowed focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111]";

export function TopGalleryPage() {
  const router = useRouter();
  const loadDiscForView = useDiscStore((s) => s.loadDiscForView);
  const forkDiscAsMine = useDiscStore((s) => s.forkDiscAsMine);

  const [profileEntry, setProfileEntry] = useState<CatalogDiscEntry | null>(
    null
  );
  const [query, setQuery] = useState("");
  const [deleteShelf, setDeleteShelf] = useState<"created" | "saved" | null>(
    null
  );
  const [shelfStatusMessage, setShelfStatusMessage] = useState("");
  const [dropActive, setDropActive] = useState(false);
  const [dropError, setDropError] = useState<string | null>(null);
  const searchId = useId();
  const savedImportInputRef = useRef<HTMLInputElement | null>(null);

  const openProfile = (target: CatalogDiscEntry) => {
    if (target.kind === "created") {
      loadDiscForView(target.disc, {
        readOnly: false,
        discId: target.id,
        isDraft: false,
      });
    }
    setProfileEntry(target);
  };

  const handleImportedImage = async (file: File | undefined) => {
    if (!file) return;
    setDropError(null);
    const result = await importDiscFromImageFile(file);
    if (!result.ok) {
      setDropError(result.error);
      return;
    }
    router.push(
      formatSharedDiscPath(result.encodedPayload, { autosave: true })
    );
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

  const { createdEntries, savedEntries } = useMemo(() => {
    if (!isClient) {
      return {
        createdEntries: [] as CatalogDiscEntry[],
        savedEntries: INITIAL_SAVED_ENTRIES,
      };
    }

    void storageSnapshot;
    const all = localStorageDiscRepository.listCatalogEntries();
    return {
      createdEntries: all.filter((e) => e.kind === "created"),
      savedEntries: all.filter((e) => e.kind === "saved"),
    };
  }, [isClient, storageSnapshot]);

  const trimmedQuery = query.trim().toLowerCase();
  const isSearching = trimmedQuery.length > 0;

  const filteredCreated = useMemo(
    () =>
      isSearching
        ? createdEntries.filter((entry) =>
            matchesSearchQuery(entry, trimmedQuery)
          )
        : createdEntries,
    [createdEntries, isSearching, trimmedQuery]
  );

  const filteredSaved = useMemo(
    () =>
      isSearching
        ? savedEntries.filter((entry) =>
            matchesSearchQuery(entry, trimmedQuery)
          )
        : savedEntries,
    [savedEntries, isSearching, trimmedQuery]
  );

  const totalSearchMatches = filteredCreated.length + filteredSaved.length;
  const canCreateMore = createdEntries.length < MAX_CREATED_DISCS;
  const canSaveMore = savedEntries.length < MAX_SAVED_DISCS;

  const isDeletingCreated =
    deleteShelf === "created" && filteredCreated.length > 0;
  const isDeletingSaved = deleteShelf === "saved" && filteredSaved.length > 0;

  const createdEmptySlots = isSearching
    ? []
    : computeTrailingEmptySlotIndices(filteredCreated.length, 3);
  const savedEmptySlots = isSearching
    ? []
    : computeTrailingEmptySlotIndices(filteredSaved.length, 3);

  const handleDeleteEntry = (entry: CatalogDiscEntry) => {
    if (entry.kind === "created") {
      localStorageDiscRepository.deleteCreatedDisc(entry.id);
      if (filteredCreated.length <= 1) {
        setDeleteShelf(null);
      }
      setShelfStatusMessage(`@${entry.disc.username} の原盤を削除しました`);
      return;
    }
    if (entry.kind === "saved") {
      localStorageDiscRepository.removeSavedDisc(entry.id);
      if (filteredSaved.length <= 1) {
        setDeleteShelf(null);
      }
      setShelfStatusMessage(
        `@${entry.disc.username} の原盤をSAVEDから削除しました`
      );
    }
  };

  const activeProfileRouteRef = profileEntry
    ? getEntryRouteRef(profileEntry)
    : undefined;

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
        void handleImportedImage(e.dataTransfer.files[0]);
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
              PNG原本メタデータまたは画像内QRからSAVEDへ追加して開きます
            </p>
          </div>
        </div>
      ) : null}

      {/* Shared hidden file picker for SAVED shelf import */}
      <input
        ref={savedImportInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          void handleImportedImage(file);
        }}
        hidden
        tabIndex={-1}
      />

      {/* Polite status announcer for shelf deletions */}
      <span role="status" aria-live="polite" className="sr-only">
        {shelfStatusMessage}
      </span>

      {/* Top Utility Bar */}
      <header className="h-11 px-3 lg:px-4 bg-white border-b border-[#111111] flex items-center justify-between gap-2.5 sticky top-0 z-40">
        <Link
          href="/"
          className="font-mono text-xs font-bold tracking-wider text-[#111111] whitespace-nowrap"
        >
          LACQUER
        </Link>

        <AccountMenu onOpenProfile={openProfile} />
      </header>

      {/* Continuous Editorial Grid Canvas: Hero + 2 Shelves (CREATED / SAVED) */}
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
                {canCreateMore ? (
                  <Link
                    href={formatNewDiscPath()}
                    className="px-4 py-2.5 border border-[#111111] bg-[#111111] text-white text-xs font-bold tracking-wider inline-flex items-center justify-center gap-2 hover:bg-[#333333] hover:border-[#333333] whitespace-nowrap shrink-0 transition-colors active:scale-[0.97] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111]"
                  >
                    <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>新規作成</span>
                  </Link>
                ) : null}

                <button
                  type="button"
                  onClick={() => savedImportInputRef.current?.click()}
                  title="ジャケット画像を読み込む"
                  className="px-4 py-2.5 border border-[#111111] bg-white text-[#111111] hover:bg-[#111111] hover:text-white text-xs font-bold tracking-wider inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors active:scale-[0.97] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111]"
                >
                  <ImageUp className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>読み込む</span>
                </button>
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
                <AlertCircle
                  className="w-4 h-4 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <span>{dropError}</span>
              </p>
            ) : null}
          </div>
        </section>

        {isSearching && totalSearchMatches === 0 ? (
          <section>
            <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-2 pb-12">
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
            </div>
          </section>
        ) : (
          <>
            {/* Shelf 1: CREATED */}
            {!isSearching || filteredCreated.length > 0 ? (
              <section>
                <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-2 pb-8 sm:pb-10">
                  <div className="flex items-center justify-between gap-3 mb-4">
                    <h2 className="font-mono text-xs font-bold tracking-widest text-[#111111] uppercase">
                      CREATED
                    </h2>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {canCreateMore && !isDeletingCreated ? (
                        <Link
                          href={formatNewDiscPath()}
                          aria-label="CREATEDに新規作成"
                          title="新規作成"
                          className={SHELF_ICON_PRIMARY_CLASS}
                        >
                          <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        </Link>
                      ) : null}
                      <button
                        type="button"
                        aria-disabled={filteredCreated.length === 0 || undefined}
                        onClick={() => {
                          if (filteredCreated.length === 0) return;
                          setDeleteShelf((prev) =>
                            prev === "created" ? null : "created"
                          );
                        }}
                        aria-label={
                          isDeletingCreated
                            ? "CREATEDの削除を完了"
                            : "CREATEDから削除"
                        }
                        title={
                          isDeletingCreated
                            ? "削除モードを終了"
                            : filteredCreated.length === 0
                              ? "削除できる原盤がありません"
                              : "削除"
                        }
                        className={
                          isDeletingCreated
                            ? SHELF_ICON_PRIMARY_CLASS
                            : filteredCreated.length === 0
                              ? SHELF_ICON_DANGER_DISABLED_CLASS
                              : SHELF_ICON_DANGER_CLASS
                        }
                      >
                        {isDeletingCreated ? (
                          <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        ) : (
                          <Trash2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-x-5 lg:gap-x-7 gap-y-6 lg:gap-y-8">
                    {filteredCreated.map((entry, index) => (
                      <CdJewelCaseCard
                        key={`created_${entry.id}`}
                        entry={entry}
                        priority={index < 2}
                        onOpenProfile={openProfile}
                        deleteMode={isDeletingCreated}
                        onDelete={handleDeleteEntry}
                      />
                    ))}

                    {createdEmptySlots.map((slotNumber, idx) => (
                      <EmptyDiscSlotCard
                        key={`created-empty-${slotNumber}`}
                        slotNumber={slotNumber}
                        showOnMobile={filteredCreated.length === 0 && idx === 0}
                        href={
                          idx === 0 && canCreateMore && !isDeletingCreated
                            ? formatNewDiscPath()
                            : undefined
                        }
                        actionLabel={
                          idx === 0 && canCreateMore && !isDeletingCreated
                            ? "新規作成"
                            : undefined
                        }
                      />
                    ))}
                  </div>
                </div>
              </section>
            ) : null}

            {/* Shelf 2: SAVED (default 5 starter discs + 1 empty slot; newly loaded/saved discs prepend to front) */}
            {!isSearching || filteredSaved.length > 0 ? (
              <section>
                <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-2 pb-10 sm:pb-12">
                  <div className="flex items-center justify-between gap-3 mb-4">
                    <h2 className="font-mono text-xs font-bold tracking-widest text-[#111111] uppercase">
                      SAVED
                    </h2>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {canSaveMore && !isDeletingSaved ? (
                        <button
                          type="button"
                          onClick={() => savedImportInputRef.current?.click()}
                          aria-label="SAVEDへ読み込む"
                          title="読み込む"
                          className={SHELF_ICON_PRIMARY_CLASS}
                        >
                          <ImageUp className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        </button>
                      ) : null}
                      <button
                        type="button"
                        aria-disabled={filteredSaved.length === 0 || undefined}
                        onClick={() => {
                          if (filteredSaved.length === 0) return;
                          setDeleteShelf((prev) =>
                            prev === "saved" ? null : "saved"
                          );
                        }}
                        aria-label={
                          isDeletingSaved
                            ? "SAVEDの削除を完了"
                            : "SAVEDから削除"
                        }
                        title={
                          isDeletingSaved
                            ? "削除モードを終了"
                            : filteredSaved.length === 0
                              ? "削除できる原盤がありません"
                              : "削除"
                        }
                        className={
                          isDeletingSaved
                            ? SHELF_ICON_PRIMARY_CLASS
                            : filteredSaved.length === 0
                              ? SHELF_ICON_DANGER_DISABLED_CLASS
                              : SHELF_ICON_DANGER_CLASS
                        }
                      >
                        {isDeletingSaved ? (
                          <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        ) : (
                          <Trash2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-x-5 lg:gap-x-7 gap-y-6 lg:gap-y-8">
                    {filteredSaved.map((entry, index) => (
                      <CdJewelCaseCard
                        key={`saved_${entry.id}`}
                        entry={entry}
                        priority={filteredCreated.length === 0 && index < 2}
                        onOpenProfile={openProfile}
                        deleteMode={isDeletingSaved}
                        onDelete={handleDeleteEntry}
                      />
                    ))}

                    {savedEmptySlots.map((slotNumber, idx) => (
                      <EmptyDiscSlotCard
                        key={`saved-empty-${slotNumber}`}
                        slotNumber={slotNumber}
                        showOnMobile={filteredSaved.length === 0 && idx === 0}
                        onClick={
                          idx === 0 && canSaveMore && !isDeletingSaved
                            ? () => savedImportInputRef.current?.click()
                            : undefined
                        }
                        actionLabel={
                          idx === 0 && canSaveMore && !isDeletingSaved
                            ? "読み込む"
                            : undefined
                        }
                      />
                    ))}
                  </div>
                </div>
              </section>
            ) : null}
          </>
        )}
      </main>

      <ProfileModal
        open={profileEntry !== null}
        onClose={() => setProfileEntry(null)}
        readOnly={profileEntry?.kind !== "created"}
        discOverride={
          profileEntry?.kind === "created" ? undefined : profileEntry?.disc
        }
        routeRef={activeProfileRouteRef}
        sharedPayload={profileEntry?.encodedPayload}
        isSaved={profileEntry?.kind === "saved"}
        onToggleSave={
          profileEntry?.kind === "saved"
            ? () => {
                localStorageDiscRepository.removeSavedDisc(profileEntry.id);
                setProfileEntry(null);
              }
            : undefined
        }
        onForkDisc={
          profileEntry && profileEntry.kind !== "created"
            ? () => {
                const forked = forkDiscAsMine(profileEntry.disc);
                setProfileEntry(null);
                markSkipDiscIntro(forked.id);
                router.push(formatCreatedDiscPath(forked.id));
              }
            : undefined
        }
        onDeleteDisc={
          profileEntry?.kind === "created"
            ? () => {
                setProfileEntry(null);
              }
            : undefined
        }
        showOpenLink={true}
        onSelectTrack={() => {
          if (!profileEntry) return;
          const path = formatDiscHref(getEntryRouteRef(profileEntry));
          setProfileEntry(null);
          router.push(path);
        }}
      />
    </div>
  );
}
