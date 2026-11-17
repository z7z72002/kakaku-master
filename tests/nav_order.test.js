// 左側の一覧の順番・「特価マスタ（標準価格含む）」への名前の変更・最初の画面（2026-10-22）のテスト
// 実行: node --test tests/nav_order.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs"), path = require("path"), vm = require("vm");

const ROOT = path.join(__dirname, "..");
const NEW_NAME = "特価マスタ（標準価格含む）";

function loadApp() {
  const noop = () => {};
  const el = { addEventListener: noop, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, createElement: () => ({ style: {} }), body: { appendChild: noop } };
  const ctx = { document: el, localStorage: { getItem: () => null, setItem: noop }, indexedDB: {}, navigator: {}, console, setTimeout, clearTimeout, Blob: function () {}, URL: {}, addEventListener: noop };   // window.addEventListener（別タブの保存の知らせ。2026-11-10）
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "js", "app.js"), "utf8") + ";this.__t={Store,defaultData,App,ViewProducts};", ctx);
  const t = ctx.__t;
  t.Store.data = t.defaultData();
  return t;
}

test("左側の一覧の順番：特価マスタ → 見積書一覧 → 指数・最低価格 → 設定", () => {
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  const nav = html.match(/<nav class="nav">([\s\S]*?)<\/nav>/)[1];
  assert.deepEqual([...nav.matchAll(/data-view="(\w+)"/g)].map(m => m[1]), ["products", "quotes", "linecodes", "settings"]);
});

test("左側の一覧の名前：「特価マスタ」と「（標準価格含む）」の2行に分ける", () => {
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  const btn = html.match(/<button class="nav-btn" data-view="products">([\s\S]*?)<\/button>/)[1];
  assert.match(btn, /特価マスタ<span class="nav-sub">（標準価格含む）<\/span>/);
  assert.doesNotMatch(html, /特価\/原価管理リスト/);
});

test("アプリを開いた時の最初の画面は「特価マスタ」", () => {
  const t = loadApp();
  assert.equal(t.App.view, "products");
  const calls = [];
  t.App.go = v => calls.push(v);
  t.App.init();
  assert.equal(calls[0], "products");
});

test("特価マスタの画面の見出しは「特価マスタ（標準価格含む）」", () => {
  const t = loadApp();
  Object.assign(t.ViewProducts, { filterCode: "", filterClient: "", filterKg: "" });
  assert.match(t.ViewProducts.render(), new RegExp(`<h1>${NEW_NAME}</h1>`));
});

test("画面に出る文言に古い名前「特価/原価管理リスト」が残っていない（プログラムの説明書きは除く）", () => {
  const src = fs.readFileSync(path.join(ROOT, "js", "app.js"), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")          // 説明書き /* … */
    .split(/\r?\n/).map(l => l.replace(/(^|\s)\/\/.*$/, "")).join("\n");   // 説明書き // …
  const left = src.split(/\r?\n/).filter(l => l.includes("特価/原価管理リスト"));
  assert.deepEqual(left, []);
});
