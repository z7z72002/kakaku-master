// ポータルの写し（商品データ.json）を書く処理のテスト（仮のデータ・メモリ上の仮のファイル。2026-12-25）
// 実行: node --test tests/portal_mirror.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs"), path = require("path"), vm = require("vm");

function loadApp() {
  const noop = () => {};
  const el = { addEventListener: noop, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, createElement: () => ({ style: {} }), body: { appendChild: noop } };
  const ctx = { document: el, localStorage: { getItem: () => null, setItem: noop }, indexedDB: {}, navigator: {}, console, setTimeout, clearTimeout, Blob: function () {}, URL: {} };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "js", "app.js"), "utf8") +
    ";this.__t={mirrorPortalCopy,portalBackupName,buildProductFileJson,checkPortalMirrorTargets};", ctx);
  return ctx.__t;
}

// メモリ上の仮のファイル・フォルダ（File System Access API の必要な所だけ）
function fakeFile(name, text, opts) {
  const f = { kind: "file", name, text, writes: 0,
    async getFile() { return { text: async () => f.text, lastModified: 1 }; },
    async createWritable() {
      if (opts && opts.failWrite) throw new Error("書けません");
      let buf = "";
      return { write: async s => { buf += s; }, close: async () => { f.text = buf; f.writes++; } };
    } };
  return f;
}
function fakeDir(names, opts) {
  const files = new Map();
  for (const n of names || []) files.set(n, fakeFile(n, "old:" + n));
  const d = { kind: "directory", name: "ポータル商品データ", files,
    async *values() { for (const f of files.values()) yield f; },
    async getFileHandle(n, o) {
      if (!files.has(n)) { if (!(o && o.create)) throw new Error("無い"); files.set(n, fakeFile(n, "", opts)); }
      return files.get(n);
    },
    async removeEntry(n) { files.delete(n); } };
  return d;
}
const products = n => Array.from({ length: n }, (_, i) => ({ id: "p" + i, code: "TEST-" + i, name: "仮", specialKg: 16, specialPrice: 1000, client: "仮の会社" }));
const extras = { dealers: [["0001", "仮の販売店"]], lineCodes: [{ code: "TEST-", name: "仮", newIndex: 0.7 }] };
const NOW = new Date(2026, 11, 25, 9, 10, 5);

test("バックアップの名前：商品データ_YYYYMMDD_HHMMSS.json（ローカル時刻）", () => {
  assert.equal(loadApp().portalBackupName(NOW), "商品データ_20261225_091005.json");
});

test("1,000件以上：元の中身をバックアップしてから、同じ形式でポータルのファイルに書く", async () => {
  const t = loadApp();
  const file = fakeFile("商品データ.json", "ポータルの元の中身");
  const dir = fakeDir([]);
  const ps = products(1000);
  const r = await t.mirrorPortalCopy({ fileHandle: file, backupDir: dir, products: ps, extras, now: NOW });
  assert.equal(r.ok, true);
  assert.equal(r.count, 1000);
  assert.equal(r.backupName, "商品データ_20261225_091005.json");
  assert.equal(dir.files.get("商品データ_20261225_091005.json").text, "ポータルの元の中身");
  assert.equal(file.text, t.buildProductFileJson(ps, extras));
  assert.match(file.text, /"version":2/);
});

test("999件：何も書かない", async () => {
  const t = loadApp();
  const file = fakeFile("商品データ.json", "元");
  const dir = fakeDir([]);
  const r = await t.mirrorPortalCopy({ fileHandle: file, backupDir: dir, products: products(999), extras, now: NOW });
  assert.equal(r.ok, false);
  assert.equal(file.text, "元");
  assert.equal(dir.files.size, 0);
});

test("バックアップを書けなければ、ポータルのファイルは変えない", async () => {
  const t = loadApp();
  const file = fakeFile("商品データ.json", "元");
  const dir = fakeDir([], { failWrite: true });
  const r = await t.mirrorPortalCopy({ fileHandle: file, backupDir: dir, products: products(1200), extras, now: NOW });
  assert.equal(r.ok, false);
  assert.match(r.reason, /バックアップ/);
  assert.equal(file.text, "元");
  assert.equal(file.writes, 0);
});

test("バックアップは新しい5つだけ残し、名前の形が違うファイルは消さない", async () => {
  const t = loadApp();
  const old = ["商品データ_20261201_080000.json", "商品データ_20261202_080000.json", "商品データ_20261203_080000.json",
               "商品データ_20261204_080000.json", "商品データ_20261205_080000.json", "商品データ_20261206_080000.json"];
  const dir = fakeDir(old.concat(["メモ.txt", "商品データ.json"]));
  const r = await t.mirrorPortalCopy({ fileHandle: fakeFile("商品データ.json", "元"), backupDir: dir, products: products(1000), extras, now: NOW });
  assert.equal(r.ok, true);
  const backups = [...dir.files.keys()].filter(n => /^商品データ_\d{8}_\d{6}\.json$/.test(n)).sort();
  assert.deepEqual(backups, ["商品データ_20261203_080000.json", "商品データ_20261204_080000.json", "商品データ_20261205_080000.json",
                             "商品データ_20261206_080000.json", "商品データ_20261225_091005.json"]);
  assert.ok(dir.files.has("メモ.txt"));
  assert.ok(dir.files.has("商品データ.json"));
});
test("バックアップの書き込みに失敗したら、作りかけのバックアップを消し、書き込みを取り消す（最終レビュー M4・M5）", async () => {
  const t = loadApp();
  let aborted = 0;
  const dir = fakeDir([]);
  dir.getFileHandle = async (n) => { const f = { kind: "file", name: n, async createWritable() { return { write: async () => { throw new Error("容量不足"); }, close: async () => {}, abort: async () => { aborted++; } }; } }; dir.files.set(n, f); return f; };
  const r = await t.mirrorPortalCopy({ fileHandle: fakeFile("商品データ.json", "元"), backupDir: dir, products: products(1000), extras, now: NOW });
  assert.equal(r.ok, false);
  assert.equal(aborted, 1);
  assert.equal(dir.files.has("商品データ_20261225_091005.json"), false, "作りかけのバックアップが残っている");
});
test("ポータルのファイルの書き込みに失敗したら、取り消して ok:false を返す（最終レビュー M5）", async () => {
  const t = loadApp();
  let aborted = 0;
  const file = fakeFile("商品データ.json", "元");
  file.createWritable = async () => ({ write: async () => { throw new Error("同期中"); }, close: async () => {}, abort: async () => { aborted++; } });
  const r = await t.mirrorPortalCopy({ fileHandle: file, backupDir: fakeDir([]), products: products(1000), extras, now: NOW });
  assert.equal(r.ok, false);
  assert.match(r.reason, /同期中/);
  assert.equal(aborted, 1);
  assert.equal(file.text, "元");
});
test("写しの選び方の確かめ：バックアップ先が写しのあるフォルダ・社内ポータルのフォルダ、写しが平井さんの商品データと同じファイルなら断る（最終レビュー I1・M1）", async () => {
  const t = loadApp();
  const fh = { name: "商品データ.json", isSameEntry: async o => o === fh };
  const mine = { name: "商品データ.json", isSameEntry: async o => o === mine };
  const ok = { name: "ポータル商品データ", resolve: async () => null };
  assert.equal(await t.checkPortalMirrorTargets(fh, ok, mine), "");
  assert.match(await t.checkPortalMirrorTargets(fh, { name: "x", resolve: async () => ["商品データ.json"] }, mine), /写しと同じフォルダ/);
  assert.match(await t.checkPortalMirrorTargets(fh, { name: "社内ポータル - 見積りアプリ（試作用）", resolve: async () => null }, mine), /社内ポータル/);
  assert.match(await t.checkPortalMirrorTargets(fh, ok, fh), /同じファイル/);
});
