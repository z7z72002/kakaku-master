// アプリを2つのタブで開いていても、片方のタブが取込んだ見積書を、もう片方の古い一覧で上書きしない（2026-11-10 平井さんの不具合）のテスト（仮のデータ）
// 実行: node --test tests/tab_sync.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs"), path = require("path"), vm = require("vm");

const SRC = fs.readFileSync(path.join(__dirname, "..", "js", "app.js"), "utf8");
const KEY = "mitsumoriApp_v1";

// 1つのタブ。store（localStorage の中身）は同じブラウザのタブどうしで共有する
function openTab(store) {
  const noop = () => {};
  const el = { addEventListener: noop, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, createElement: () => ({ style: {}, classList: { add: noop, remove: noop, toggle: noop } }), body: { appendChild: noop } };
  const ctx = {
    document: el, indexedDB: {}, navigator: {}, console, setTimeout, clearTimeout, Blob: function () {}, URL: {},
    requestAnimationFrame: noop, showDirectoryPicker: noop, addEventListener: noop,
    localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } },
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(SRC + ";this.__t={Store,App,defaultData};", ctx);
  const t = ctx.__t;
  t.renders = 0;
  t.App.render = () => { t.renders++; };   // 仮の環境には画面が無いので、描き直した回数だけ数える
  t.Store.load();
  return t;
}
const Q = (id) => ({ id, number: "", date: "2026-11-10", customerCompany: "株式会社テスト", customerPerson: "甲", items: [], seals: [null, null, null], deletedAt: null, createdAt: "2026-11-10T07:00:00.000Z", updatedAt: "2026-11-10T07:00:00.000Z" });
const ids = (store) => JSON.parse(store[KEY]).quotes.map(q => q.id).sort();
// ほかのタブが保存した時にブラウザが届ける知らせ（storage イベント）
const notify = (tab, store, key) => tab.App.onStorageChange({ key: key || KEY, newValue: store[key || KEY] });

test("片方のタブで取込んだ見積書は、もう片方のタブが後で保存しても消えない", async () => {
  const store = {};
  const a = openTab(store), b = openTab(store);
  a.Store.data.quotes.push(Q("new-1"));   // タブAが自動取込
  await a.Store.save();
  notify(b, store);                        // ブラウザがタブBに知らせる
  b.Store.data.lastSealName = "平井";      // タブBで何か操作して保存
  await b.Store.save();
  assert.ok(ids(store).includes("new-1"), "タブAが取込んだ見積書が残っている");
});

test("知らせを受けたタブは画面を描き直す（編集画面も新しい一覧の見積書を使う）", () => {
  const store = {};
  const a = openTab(store), b = openTab(store);
  a.Store.data.quotes.push(Q("new-1"));
  a.Store.save();
  const before = b.renders;
  notify(b, store);
  assert.equal(b.renders, before + 1);
  assert.ok(b.Store.data.quotes.some(q => q.id === "new-1"));
});

test("商品データファイルとつないでいるタブは、手元の商品の一覧を残す（ファイルを正とする）", () => {
  const store = {};
  const a = openTab(store), b = openTab(store);
  const prod = { id: "A-1-16", code: "A-1", name: "テスト品", specialKg: 16, specialPrice: 1000 };
  b.Store.data.products = [prod];
  b.Store.productFileActive = true;
  a.Store.data.quotes.push(Q("new-1"));
  a.Store.save();
  notify(b, store);
  assert.equal(b.Store.data.products.length, 1);
  assert.equal(b.Store.data.products[0].code, "A-1");
  assert.ok(b.Store.data.quotes.some(q => q.id === "new-1"));
});

test("ほかのキーの変更や、消された時（newValue が空）は何もしない", () => {
  const store = {};
  const b = openTab(store);
  b.Store.data.quotes.push(Q("mine"));
  const before = b.renders;
  b.App.onStorageChange({ key: "mitsumoriApp_productFileWriter", newValue: "1" });
  b.App.onStorageChange({ key: KEY, newValue: null });
  assert.ok(b.Store.data.quotes.some(q => q.id === "mine"));
  assert.equal(b.renders, before);
});

test("壊れたデータが届いても、手元の一覧はそのまま", () => {
  const store = {};
  const b = openTab(store);
  b.Store.data.quotes.push(Q("mine"));
  b.App.onStorageChange({ key: KEY, newValue: "{壊れた" });
  assert.ok(b.Store.data.quotes.some(q => q.id === "mine"));
});

test("起動時に storage イベントを受け取るよう登録している", () => {
  assert.match(SRC, /window\.addEventListener\(\s*["']storage["']\s*,[^\n]*onStorageChange/);
});
