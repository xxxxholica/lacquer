import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import type * as HandleModule from "../src/lib/handle";
import type * as PortableModule from "../src/lib/portableDisc";
import type * as RepoModule from "../src/lib/repository/discRepository";
import type * as SampleModule from "../src/constants/sampleDisc";
import type { LacquerDisc } from "../src/types/lacquer";

let handleMod: typeof HandleModule;
let portableMod: typeof PortableModule;
let repoMod: typeof RepoModule;
let sampleMod: typeof SampleModule;

function createMemoryStorage(initial?: Record<string, string>) {
  const map = new Map<string, string>(Object.entries(initial ?? {}));
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
    dump: () => Object.fromEntries(map.entries()),
  };
}

function makeDisc(overrides?: Partial<LacquerDisc>): LacquerDisc {
  return {
    username: "my_disc",
    bio: "深夜の電子音楽",
    avatarUrl: "preset:vinyl",
    nodes: [sampleMod.SAMPLE_DISC.nodes[0]],
    edges: [],
    updatedAt: "2026-12-18T00:00:00.000Z",
    ...overrides,
  };
}

before(async () => {
  const handlePath = "../src/lib/handle.ts";
  const portablePath = "../src/lib/portableDisc.ts";
  const repoPath = "../src/lib/repository/discRepository.ts";
  const samplePath = "../src/constants/sampleDisc.ts";
  handleMod = (await import(handlePath)) as typeof HandleModule;
  portableMod = (await import(portablePath)) as typeof PortableModule;
  repoMod = (await import(repoPath)) as typeof RepoModule;
  sampleMod = (await import(samplePath)) as typeof SampleModule;
});

describe("discRepository (CREATED / SAVED)", () => {
  it("複数の CREATED ディスクを作成・更新・削除でき、盤ごとの名前とアイコンが独立して保持される", () => {
    const storage = createMemoryStorage();
    let updateCount = 0;
    const repo = new repoMod.LocalStorageDiscRepository({
      storage,
      onUpdate: () => {
        updateCount += 1;
      },
    });

    const first = repo.saveCreatedDisc(
      "disc_one",
      makeDisc({ username: "first_side", avatarUrl: "preset:vinyl", bio: "1枚目" })
    );
    const second = repo.saveCreatedDisc(
      "disc_two",
      makeDisc({ username: "second_side", avatarUrl: "preset:grid", bio: "2枚目" })
    );

    assert.equal(repo.listCreatedDiscs().length, 2);
    assert.equal(repo.findCreatedDiscById(first.id)?.disc.bio, "1枚目");
    assert.equal(repo.findCreatedDiscById(second.id)?.disc.bio, "2枚目");

    // Updating username & avatar on one disc keeps other CREATED discs independent
    repo.saveCreatedDisc(
      "disc_two",
      makeDisc({
        username: "kuro_dj",
        avatarUrl: "preset:wave",
        bio: "2枚目改訂",
      })
    );
    assert.equal(repo.loadProfile().username, "kuro_dj");
    assert.equal(repo.findCreatedDiscById("disc_one")?.disc.username, "first_side");
    assert.equal(repo.findCreatedDiscById("disc_one")?.disc.avatarUrl, "preset:vinyl");
    assert.equal(repo.findCreatedDiscById("disc_one")?.disc.bio, "1枚目");
    assert.equal(repo.findCreatedDiscById("disc_two")?.disc.username, "kuro_dj");
    assert.equal(repo.findCreatedDiscById("disc_two")?.disc.avatarUrl, "preset:wave");
    assert.equal(repo.findCreatedDiscById("disc_two")?.disc.bio, "2枚目改訂");

    // New drafts inherit the most recent handle and receive a random preset icon
    const draft = repo.createDraftDisc();
    assert.equal(draft.disc.username, "kuro_dj");
    assert.match(draft.disc.avatarUrl ?? "", /^preset:(vinyl|wave|grid|prism|needle|ring)$/);

    // Delete one disc without affecting the other
    assert.equal(repo.deleteCreatedDisc("disc_one"), true);
    assert.equal(repo.listCreatedDiscs().length, 1);
    assert.equal(repo.findCreatedDiscById("disc_one"), null);
    assert.equal(repo.findCreatedDiscById("disc_two")?.disc.bio, "2枚目改訂");
    assert.ok(updateCount >= 4);
  });

  it("旧 lacquer:my-disc:v1 から CREATED とプロフィールを自動移行し、削除後に復活しない", () => {
    const legacyDisc = makeDisc({
      username: "legacy_user",
      bio: "移行前の盤",
      avatarUrl: "preset:grid",
    });
    const storage = createMemoryStorage({
      "lacquer:my-disc:v1": JSON.stringify(legacyDisc),
    });
    const repo = new repoMod.LocalStorageDiscRepository({
      storage,
      onUpdate: () => undefined,
    });

    const migrated = repo.listCreatedDiscs();
    assert.equal(migrated.length, 1);
    assert.equal(migrated[0].id, "disc_primary");
    assert.equal(migrated[0].disc.username, "legacy_user");
    assert.equal(migrated[0].disc.bio, "移行前の盤");
    assert.equal(repo.loadProfile().username, "legacy_user");

    // Deleting the migrated disc writes empty array so legacy data does not resurrect
    assert.equal(repo.deleteCreatedDisc("disc_primary"), true);
    assert.equal(repo.listCreatedDiscs().length, 0);
  });

  it("初回アクセス時の SAVED には初期サンプル5枚が入り、新規保存は先頭へ追加される", async () => {
    const storage = createMemoryStorage();
    const repo = new repoMod.LocalStorageDiscRepository({
      storage,
      onUpdate: () => undefined,
    });

    const initialSaved = repo.listSavedDiscs();
    assert.equal(initialSaved.length, repoMod.DEFAULT_STARTER_SAVED_COUNT);
    assert.deepEqual(
      initialSaved.map((e) => e.sampleUsername),
      ["master_cut", "ambient_press", "wax_digga", "guitar_tape", "city_breeze"]
    );

    const friendDisc = makeDisc({
      username: "friend_a",
      bio: "友達からもらった1枚",
    });
    const payload = await portableMod.encodePortableDiscPayload(
      portableMod.toPortableDisc(friendDisc)
    );

    const saved1 = repo.saveExternalDisc({
      disc: friendDisc,
      encodedPayload: payload,
    });
    const afterAdd = repo.listSavedDiscs();
    assert.equal(afterAdd.length, 6);
    assert.equal(afterAdd[0].id, saved1.id);
    assert.equal(afterAdd[0].disc.username, "friend_a");
    assert.equal(afterAdd[1].sampleUsername, "master_cut");
    assert.equal(repo.findSavedDiscById(saved1.id)?.disc.username, "friend_a");
    assert.equal(repo.findSavedDiscByPayload(payload)?.id, saved1.id);

    // Re-saving identical payload deduplicates, keeps the same ID, and keeps it at the front
    const saved2 = repo.saveExternalDisc({
      disc: friendDisc,
      encodedPayload: payload,
    });
    assert.equal(saved2.id, saved1.id);
    assert.equal(repo.listSavedDiscs().length, 6);
    assert.equal(repo.listSavedDiscs()[0].id, saved1.id);

    // Catalog entries expose only created and saved shelves (2-shelf layout)
    const catalog = repo.listCatalogEntries();
    assert.equal(catalog.filter((e) => e.kind === "created").length, 0);
    assert.equal(catalog.filter((e) => e.kind === "saved").length, 6);
    assert.equal(catalog.filter((e) => e.kind === "sample").length, 0);

    assert.equal(repo.removeSavedDiscByPayload(payload), true);
    assert.equal(repo.listSavedDiscs().length, 5);
    assert.equal(repo.listSavedDiscs()[0].sampleUsername, "master_cut");
  });

  it("初期サンプルを削除した後は復活せず、再保存すると先頭に追加される", () => {
    const storage = createMemoryStorage();
    const repo = new repoMod.LocalStorageDiscRepository({
      storage,
      onUpdate: () => undefined,
    });

    const starters = repo.listSavedDiscs();
    assert.equal(starters.length, 5);

    for (const starter of starters) {
      assert.equal(repo.removeSavedDisc(starter.id), true);
    }
    assert.equal(repo.listSavedDiscs().length, 0);
    assert.equal(storage.getItem(repoMod.SAVED_DISCS_STORAGE_KEY), "[]");

    // Re-instantiating repository with persisted "[]" must NOT resurrect starter samples
    const reloadedRepo = new repoMod.LocalStorageDiscRepository({
      storage,
      onUpdate: () => undefined,
    });
    assert.equal(reloadedRepo.listSavedDiscs().length, 0);

    // Re-saving a sample adds it back at index 0
    const reAdded = reloadedRepo.saveSampleDisc(starters[0].disc);
    assert.equal(reloadedRepo.listSavedDiscs().length, 1);
    assert.equal(reloadedRepo.listSavedDiscs()[0].id, reAdded.id);
    assert.equal(
      reloadedRepo.findSavedDiscBySampleUsername("master_cut")?.id,
      reAdded.id
    );
  });

  it("破損したエントリや危険なURLを含むローカル保存データを安全にスキップする", () => {
    const valid = makeDisc({ username: "safe_user" });
    const storage = createMemoryStorage({
      [repoMod.CREATED_DISCS_STORAGE_KEY]: JSON.stringify([
        { id: "bad/id", disc: valid },
        { id: "disc_ok", disc: valid },
        { id: "disc_bad", disc: { username: "bad user!" } },
      ]),
      [repoMod.SAVED_DISCS_STORAGE_KEY]: JSON.stringify([
        {
          id: "saved_bad_payload",
          savedAt: "2026-12-18T00:00:00.000Z",
          encodedPayload: "javascript:alert(1)",
          disc: valid,
        },
        {
          id: "saved_missing_source",
          savedAt: "2026-12-18T00:00:00.000Z",
          disc: valid,
        },
      ]),
    });
    const repo = new repoMod.LocalStorageDiscRepository({
      storage,
      onUpdate: () => undefined,
    });

    const created = repo.listCreatedDiscs();
    assert.equal(created.length, 1);
    assert.equal(created[0].id, "disc_ok");
    assert.equal(repo.listSavedDiscs().length, 0);
  });

  it("restoreCreatedDisc / restoreSavedDisc は削除した原盤を元の並び順へ復元できる", () => {
    const storage = createMemoryStorage();
    const repo = new repoMod.LocalStorageDiscRepository({
      storage,
      onUpdate: () => undefined,
    });

    const a = repo.saveCreatedDisc("disc_a", makeDisc({ username: "user_a" }));
    const b = repo.saveCreatedDisc("disc_b", makeDisc({ username: "user_b" }));
    const c = repo.saveCreatedDisc("disc_c", makeDisc({ username: "user_c" }));
    // Most recently added is first: [c, b, a]
    assert.deepEqual(
      repo.listCreatedDiscs().map((e) => e.id),
      [c.id, b.id, a.id]
    );

    assert.equal(repo.deleteCreatedDisc(b.id), true);
    assert.deepEqual(
      repo.listCreatedDiscs().map((e) => e.id),
      [c.id, a.id]
    );

    assert.equal(repo.restoreCreatedDisc(b, 1), true);
    assert.deepEqual(
      repo.listCreatedDiscs().map((e) => e.id),
      [c.id, b.id, a.id]
    );

    const saved = repo.listSavedDiscs();
    const secondSaved = saved[1];
    assert.equal(repo.removeSavedDisc(secondSaved.id), true);
    assert.equal(repo.listSavedDiscs().length, saved.length - 1);
    assert.equal(repo.restoreSavedDisc(secondSaved, 1), true);
    assert.equal(repo.listSavedDiscs()[1].id, secondSaved.id);

    // Malformed payloads or missing source metadata must be rejected on restore
    assert.equal(
      repo.restoreSavedDisc({
        id: "saved_bad",
        savedAt: "2026-12-21T00:00:00.000Z",
        encodedPayload: "javascript:alert(1)",
        disc: makeDisc({ username: "bad_restore" }),
      }),
      false
    );
    assert.equal(
      repo.restoreSavedDisc({
        id: "saved_missing_src",
        savedAt: "2026-12-21T00:00:00.000Z",
        disc: makeDisc({ username: "no_src" }),
      }),
      false
    );
  });
});

describe("DiscRouteRef helpers", () => {
  it("created / new / saved / shared / sample の各ルートパスを正しく生成する", () => {
    assert.equal(
      handleMod.formatDiscHref({ kind: "created", id: "disc_abc" }),
      "/disc?id=disc_abc"
    );
    assert.equal(
      handleMod.formatQrHref({ kind: "created", id: "disc_abc" }),
      "/qr?id=disc_abc"
    );
    assert.equal(handleMod.formatDiscHref({ kind: "new" }), "/disc?new=1");
    assert.equal(
      handleMod.formatDiscHref({ kind: "saved", id: "saved_123" }),
      "/disc?s=saved_123"
    );
    assert.equal(
      handleMod.formatQrHref({ kind: "saved", id: "saved_123" }),
      "/qr?s=saved_123"
    );
    assert.equal(
      handleMod.formatDiscHref({ kind: "shared", payload: "v1.xyz" }),
      "/disc#v1.xyz"
    );
    assert.equal(
      handleMod.formatSharedDiscPath("v1.xyz", { autosave: true }),
      "/disc?autosave=1#v1.xyz"
    );
    assert.equal(
      handleMod.formatDiscHref({ kind: "sample", username: "master_cut" }),
      "/disc?u=master_cut"
    );
    assert.equal(handleMod.isValidLocalDiscId("disc_abc-123"), true);
    assert.equal(handleMod.isValidLocalDiscId("../evil"), false);
  });
});
