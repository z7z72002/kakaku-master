// 商品データをブラウザに保存できなかった時のメッセージ（2026-10-26 平井さんの指示）のテスト（仮のデータ）
// 連携が切れている時は「連携が切れています → 【今すぐ再連携】」、一度も連携していない時は今までどおり
// 実行: node --test tests/relink_message.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs"), path = require("path"), vm = require("vm");

function loadApp() {
  const noop = () => {};
  const store = {};
  const el = { addEventListener: noop, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, createElement: () => ({ style: {}, classList: { add: noop, remove: noop, toggle: noop } }), body: { appendChild: noop } };
  const ctx = {
    document: el, indexedDB: {}, navigator: {}, console: { error: noop, log: noop, warn: noop }, setTimeout, clearTimeout, Blob: function () {}, URL: {},
    // ブラウザの保存の上限：商品データが入った保存は失敗する（商品データを除いた保存は通る）
    localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { if (String(v).includes('"code":"DEMO-')) { const e = new Error("quota"); e.name = "QuotaExceededError"; throw e; } store[k] = String(v); }, removeItem: k => { delete store[k]; } },
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "js", "app.js"), "utf8") +
    ";this.__toasts=[];toast=(m,err)=>{this.__toasts.push(m);};this.__t={Store,defaultData,App};", ctx);
  const t = ctx.__t;
  t.Store.data = t.defaultData();
  t.Store.data.products = Array.from({ length: 50 }, (_, i) => ({ id: "P" + i, code: "DEMO-" + i, name: "テスト品 サンプル塗装", specialKg: 16, specialPrice: 1000, client: "サンプル塗装株式会社", costPerKg: 900, standardPrice: 0, note: "" }));
  t.App.render = () => {};
  t.toasts = ctx.__toasts;
  return t;
}

test("連携が切れている時：「連携が切れています」→【今すぐ再連携】を押すよう案内する", async () => {
  const t = loadApp();
  t.Store.productFileActive = false;
  t.Store.pendingProductFileHandle = { name: "商品データ.json" };
  await t.Store.save();
  const msg = t.toasts.join("\n");
  assert.match(msg, /商品データファイルとの連携が切れています。左の「📦 特価マスタ（標準価格含む）」を開き、【今すぐ再連携】を押してください（見積書・設定は保存済みです）/);
  assert.doesNotMatch(msg, /件数が多いため/);
});

test("一度も連携していない時：今までどおり「商品データファイルと連携してください」", async () => {
  const t = loadApp();
  t.Store.productFileActive = false;
  t.Store.pendingProductFileHandle = null;
  await t.Store.save();
  assert.match(t.toasts.join("\n"), /で商品データファイルと連携してください/);
});