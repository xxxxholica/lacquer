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
  ArrowRight,
  Check,
  Disc3,
  ImageUp,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { EmptyDiscSlotCard } from "@/components/gallery/CdCaseSlotCard";
import { CdJewelCaseCard } from "@/components/gallery/CdJewelCaseCard";
import { DiscLoadingScreen } from "@/components/ui/DiscLoadingScreen";
import { useIntroLoadingPhase } from "@/hooks/useIntroLoadingPhase";
import { importDiscFromImageFile } from "@/lib/discImageImport";
import {
  clearSkipDiscIntro,
  consumeSkipShelfIntro,
} from "@/lib/discIntroState";
import {
  formatNewDiscPath,
  formatSharedDiscPath,
  matchesDiscSearchQuery,
} from "@/lib/handle";
import {
  createDefaultStarterSavedDiscs,
  getMyDiscStorageSnapshot,
  localStorageDiscRepository,
  MAX_CREATED_DISCS,
  MAX_SAVED_DISCS,
  subscribeToMyDiscStorage,
} from "@/lib/repository/discRepository";
import type {
  CatalogDiscEntry,
  StoredCreatedDisc,
  StoredSavedDisc,
} from "@/types/lacquer";

type DeletedShelfUndoState =
  | {
      kind: "created";
      record: StoredCreatedDisc;
      index: number;
      username: string;
    }
  | {
      kind: "saved";
      record: StoredSavedDisc;
      index: number;
      username: string;
    };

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

const UNDO_TOAST_DURATION_MS = 9000;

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
  "w-7 h-7 border border-[#111111] bg-white text-[#111111] hover:border-[#DC2626] hover:bg-[#DC2626] hover:text-white inline-flex items-center justify-center cursor-pointer transition-colors active:scale-[0.95] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111]";

const SHELF_ICON_DANGER_DISABLED_CLASS =
  "w-7 h-7 border border-[#CCCCCC] bg-white/75 text-[#BBBBBB] inline-flex items-center justify-center cursor-not-allowed focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111]";

export function TopGalleryPage() {
  const router = useRouter();

  const [query, setQuery] = useState("");
  const [deleteShelf, setDeleteShelf] = useState<"created" | "saved" | null>(
    null
  );
  const [undoDeleted, setUndoDeleted] = useState<DeletedShelfUndoState | null>(
    null
  );
  const [shelfStatusMessage, setShelfStatusMessage] = useState("");
  const [dropActive, setDropActive] = useState(false);
  const [dropError, setDropError] = useState<string | null>(null);
  const searchId = useId();
  const savedImportInputRef = useRef<HTMLInputElement | null>(null);
  const undoTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (undoTimerRef.current !== null) {
        window.clearTimeout(undoTimerRef.current);
      }
    };
  }, []);

  const scheduleUndoToast = (nextUndo: DeletedShelfUndoState) => {
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
    }
    setUndoDeleted(nextUndo);
    undoTimerRef.current = window.setTimeout(() => {
      undoTimerRef.current = null;
      setUndoDeleted(null);
    }, UNDO_TOAST_DURATION_MS);
  };

  const handleUndoDelete = () => {
    if (!undoDeleted) return;
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
    if (undoDeleted.kind === "created") {
      localStorageDiscRepository.restoreCreatedDisc(
        undoDeleted.record,
        undoDeleted.index
      );
      setShelfStatusMessage(`@${undoDeleted.username} のCDを元に戻しました`);
    } else {
      localStorageDiscRepository.restoreSavedDisc(
        undoDeleted.record,
        undoDeleted.index
      );
      setShelfStatusMessage(
        `@${undoDeleted.username} のCDをSAVEDに戻しました`
      );
    }
    setUndoDeleted(null);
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
  const introPhase = useIntroLoadingPhase({
    isReady: isClient,
    shouldSkipInitially: consumeSkipShelfIntro,
  });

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

  const trimmedQuery = query.trim();
  const isSearching = trimmedQuery.length > 0;

  const filteredCreated = useMemo(
    () =>
      isSearching
        ? createdEntries.filter((entry) =>
            matchesDiscSearchQuery(entry.disc, trimmedQuery)
          )
        : createdEntries,
    [createdEntries, isSearching, trimmedQuery]
  );

  const filteredSaved = useMemo(
    () =>
      isSearching
        ? savedEntries.filter((entry) =>
            matchesDiscSearchQuery(entry.disc, trimmedQuery)
          )
        : savedEntries,
    [savedEntries, isSearching, trimmedQuery]
  );

  const totalSearchMatches = filteredCreated.length + filteredSaved.length;
  const hasCreatedDiscs = createdEntries.length > 0;
  const createActionLabel = hasCreatedDiscs ? "CDを追加" : "新規作成";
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
      const createdList = localStorageDiscRepository.listCreatedDiscs();
      const originalIndex = createdList.findIndex((item) => item.id === entry.id);
      const record = originalIndex >= 0 ? createdList[originalIndex] : null;
      localStorageDiscRepository.deleteCreatedDisc(entry.id);
      if (record) {
        scheduleUndoToast({
          kind: "created",
          record,
          index: originalIndex,
          username: entry.disc.username,
        });
      }
      if (filteredCreated.length <= 1) {
        setDeleteShelf(null);
      }
      setShelfStatusMessage(`@${entry.disc.username} のCDを削除しました`);
      return;
    }
    if (entry.kind === "saved") {
      const savedList = localStorageDiscRepository.listSavedDiscs();
      const originalIndex = savedList.findIndex((item) => item.id === entry.id);
      const record = originalIndex >= 0 ? savedList[originalIndex] : null;
      localStorageDiscRepository.removeSavedDisc(entry.id);
      if (record) {
        scheduleUndoToast({
          kind: "saved",
          record,
          index: originalIndex,
          username: entry.disc.username,
        });
      }
      if (filteredSaved.length <= 1) {
        setDeleteShelf(null);
      }
      setShelfStatusMessage(
        `@${entry.disc.username} のCDをSAVEDから削除しました`
      );
    }
  };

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
          className="lacquer-backdrop-enter fixed inset-0 z-50 bg-[#111111]/80 backdrop-blur-[1.5px] flex items-center justify-center p-6 pointer-events-none"
        >
          <div className="lacquer-palette-enter bg-white border-2 border-[#111111] shadow-[6px_6px_0px_#111111] px-8 py-6 text-center">
            <ImageUp className="w-8 h-8 mx-auto text-[#111111]" aria-hidden="true" />
            <p className="mt-2 font-mono text-sm font-bold tracking-wider text-[#111111]">
              PNGカードをドロップして読み込む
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
      <header className="h-11 px-3 lg:px-4 bg-white border-b border-[#111111] flex items-center justify-between gap-2 shrink-0 sticky top-0 z-40">
        <Link
          href="/"
          className="inline-flex items-center font-mono text-xs font-bold leading-none tracking-wider text-[#111111] whitespace-nowrap shrink-0"
        >
          LACQUER
        </Link>
      </header>

      {/* Continuous Editorial Grid Canvas: Hero + 2 Shelves (CREATED / SAVED) */}
      <main className="flex-1 lacquer-grid-bg relative z-0 isolate">
        {/* Hero: Title + Description + CTA/Search */}
        <section>
          <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-8 sm:pt-11 pb-6 sm:pb-8">
            <p className="font-mono text-[10px] tracking-[0.2em] text-[#666666] uppercase">
              MASTER DISC ARCHIVE
            </p>
            <h1 className="font-mono text-3xl sm:text-5xl font-bold tracking-[0.14em] text-[#111111] mt-1.5">
              LACQUER
            </h1>
            <p className="mt-3 text-[clamp(11.5px,3.6vw,15px)] leading-relaxed text-[#333333]">
              <span className="block">
                この曲が好きになったのは、あの曲があったから。
              </span>
              <span className="block">
                辿ってきた音の系譜をCDに刻み、共有する。
              </span>
            </p>

            <div className="mt-6 flex flex-col sm:flex-row sm:items-center gap-3">
              <div
                className={`grid gap-2.5 shrink-0 w-full sm:w-auto sm:inline-grid sm:grid-flow-col sm:auto-cols-fr ${
                  canCreateMore ? "grid-cols-2" : "grid-cols-1"
                }`}
              >
                {canCreateMore ? (
                  <Link
                    href={formatNewDiscPath()}
                    className="w-full h-10 px-4 border border-[#111111] bg-[#111111] text-white text-xs font-bold tracking-wider inline-flex items-center justify-center gap-2 hover:bg-[#333333] hover:border-[#333333] whitespace-nowrap transition-colors active:scale-[0.97] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111]"
                  >
                    <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{createActionLabel}</span>
                  </Link>
                ) : null}

                <button
                  type="button"
                  onClick={() => savedImportInputRef.current?.click()}
                  title="LACQUERで保存したPNGカードからCDを読み込む"
                  className="w-full h-10 px-4 border border-[#111111] bg-white text-[#111111] hover:bg-[#111111] hover:text-white text-xs font-bold tracking-wider inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer transition-colors active:scale-[0.97] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111]"
                >
                  <ImageUp className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>PNGを読み込む</span>
                </button>
              </div>

              <search className="flex-1 max-w-md">
                <div className="relative flex items-center">
                  <label htmlFor={searchId} className="sr-only">
                    CDを検索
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
                    placeholder="ユーザー名・アーティスト・曲名で絞り込み"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    className="w-full h-10 pl-8 pr-8 border border-[#111111] bg-white text-xs placeholder:text-[#767676] appearance-none [&::-webkit-search-cancel-button]:hidden [&::-webkit-search-decoration]:hidden"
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
                  一致するCDが見つかりませんでした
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
                <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-2 pb-6 sm:pb-8">
                  <div className="flex items-center justify-between gap-3 mb-3.5">
                    <h2 className="font-mono text-xs font-bold tracking-widest text-[#111111] uppercase">
                      CREATED
                    </h2>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {isDeletingCreated ? (
                        <span className="text-[11px] font-bold text-[#DC2626] mr-1">
                          削除するCDを選択
                        </span>
                      ) : null}
                      {canCreateMore && !isDeletingCreated ? (
                        <Link
                          href={formatNewDiscPath()}
                          aria-label={`CREATEDに${createActionLabel}`}
                          title={createActionLabel}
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
                              ? "削除できるCDがありません"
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

                  {filteredCreated.length === 0 && !isSearching ? (
                    <Link
                      href={formatNewDiscPath()}
                      className="group w-full border border-dashed border-[#999999] hover:border-solid hover:border-[#111111] bg-white/80 hover:bg-white hover:shadow-[3px_3px_0px_#111111] px-4 py-3.5 flex items-center justify-between gap-3 transition-[border-color,background-color,box-shadow] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111]"
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        <span
                          aria-hidden="true"
                          className="w-9 h-9 shrink-0 border border-[#CCCCCC] group-hover:border-[#111111] bg-[#FAFAFA] flex items-center justify-center text-[#666666] group-hover:text-[#111111] transition-colors"
                        >
                          <Disc3 className="w-4 h-4" />
                        </span>
                        <span className="min-w-0">
                          <span className="block text-xs font-bold text-[#111111]">
                            まだ自分のCDがありません
                          </span>
                          <span className="block text-[11px] text-[#666666] mt-0.5 truncate">
                            好きな曲を選んで最初の1枚を作成する
                          </span>
                        </span>
                      </span>
                      <ArrowRight
                        aria-hidden="true"
                        className="w-4 h-4 shrink-0 text-[#666666] group-hover:text-[#111111] group-hover:translate-x-0.5 transition-all"
                      />
                    </Link>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-x-5 lg:gap-x-7 gap-y-6 lg:gap-y-8">
                      {filteredCreated.map((entry, index) => (
                        <CdJewelCaseCard
                          key={`created_${entry.id}`}
                          entry={entry}
                          priority={index < 2}
                          deleteMode={isDeletingCreated}
                          onDelete={handleDeleteEntry}
                        />
                      ))}

                      {createdEmptySlots.map((slotNumber) => (
                        <EmptyDiscSlotCard
                          key={`created-empty-${slotNumber}`}
                          slotNumber={slotNumber}
                          href={
                            canCreateMore && !isDeletingCreated
                              ? formatNewDiscPath()
                              : undefined
                          }
                          actionLabel={
                            canCreateMore && !isDeletingCreated
                              ? createActionLabel
                              : undefined
                          }
                        />
                      ))}
                    </div>
                  )}
                </div>
              </section>
            ) : null}

            {/* Shelf 2: SAVED (default 5 starter discs + 1 empty slot; newly loaded/saved discs prepend to front) */}
            {!isSearching || filteredSaved.length > 0 ? (
              <section>
                <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-2 pb-10 sm:pb-12">
                  <div className="flex items-center justify-between gap-3 mb-4">
                    <div className="flex items-baseline gap-2 min-w-0">
                      <h2 className="font-mono text-xs font-bold tracking-widest text-[#111111] uppercase">
                        SAVED
                      </h2>
                      {savedEntries.length > 0 &&
                      savedEntries.every((entry) => entry.isCurated) ? (
                        <span className="font-mono text-[10px] tracking-wider text-[#767676] uppercase">
                          SAMPLE
                        </span>
                      ) : null}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {isDeletingSaved ? (
                        <span className="text-[11px] font-bold text-[#DC2626] mr-1">
                          削除するCDを選択
                        </span>
                      ) : null}
                      {canSaveMore && !isDeletingSaved ? (
                        <button
                          type="button"
                          onClick={() => savedImportInputRef.current?.click()}
                          aria-label="SAVEDへPNGを読み込む"
                          title="PNGを読み込む"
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
                              ? "削除できるCDがありません"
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
                          canSaveMore && !isDeletingSaved
                            ? () => savedImportInputRef.current?.click()
                            : undefined
                        }
                        actionLabel={
                          canSaveMore && !isDeletingSaved
                            ? "PNGを読み込む"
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

        <nav
          aria-label="サイト情報"
          className="max-w-6xl mx-auto px-4 sm:px-6 pt-2 pb-[calc(3.5rem+env(safe-area-inset-bottom))] flex items-center justify-center"
        >
          <Link
            href="/"
            className="h-9 px-4 border border-[#CCCCCC] hover:border-[#111111] bg-white/90 hover:bg-white text-[#525252] hover:text-[#111111] text-xs font-medium tracking-wider inline-flex items-center justify-center transition-colors active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111]"
          >
            LACQUER について
          </Link>
        </nav>
      </main>

      {/* Floating Bottom Controls: Delete-Mode Done Pill & Undo Delete Toast */}
      {isDeletingCreated || isDeletingSaved || undoDeleted ? (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 w-[min(calc(100vw-1.5rem),28rem)] flex flex-col items-center gap-2 pointer-events-none pb-[env(safe-area-inset-bottom)]">
          {undoDeleted ? (
            <div
              role="status"
              aria-live="polite"
              className="lacquer-chip-enter pointer-events-auto w-full bg-[#111111] text-white border border-[#111111] shadow-[4px_4px_0px_rgba(17,24,39,0.28)] px-3.5 py-2 flex items-center justify-between gap-2.5"
            >
              <span className="text-xs font-medium truncate min-w-0">
                @{undoDeleted.username} を削除しました
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={handleUndoDelete}
                  className="h-7 px-2.5 border border-white/80 bg-white text-[#111111] hover:bg-[#EFEFEF] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <RotateCcw className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span>元に戻す</span>
                </button>
                <button
                  type="button"
                  onClick={() => setUndoDeleted(null)}
                  aria-label="通知を閉じる"
                  className="w-6 h-6 inline-flex items-center justify-center text-white/75 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          ) : null}

          {isDeletingCreated || isDeletingSaved ? (
            <button
              type="button"
              onClick={() => setDeleteShelf(null)}
              className="lacquer-chip-enter pointer-events-auto h-9 px-4 border-2 border-[#111111] bg-white hover:bg-[#111111] text-[#111111] hover:text-white shadow-[3px_3px_0px_#111111] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>削除モードを終了</span>
            </button>
          ) : null}
        </div>
      ) : null}

      {!isClient || introPhase !== "done" ? (
        <DiscLoadingScreen
          key="shelf-loading"
          label="LOADING SHELF..."
          overlay="fixed"
          fadingOut={isClient && introPhase === "fading"}
        />
      ) : null}
    </div>
  );
}
