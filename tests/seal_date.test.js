// 検印日と見積書の日付をそろえる（2026-10-29 平井さんの指示：A 印を押した日に見積書の日付を合わせる）のテスト（仮のデータ）
// 実行: node --test tests/seal_date.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs"), path = require("path"), vm = require("vm");

function loadApp() {
  const noop = () => {};
  const el = { addEventListener: noop, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, createElement: () => ({ style: {} }), body: { appendChild: noop } };
  const ctx = { document: el, localStorage: { getItem: () => null, setItem: noop }, indexedDB: {}, navigator: {}, console, setTimeout, clearTimeout, Blob: function () {}, URL: {} };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "js", "app.js"), "utf8") + ";this.__t={applySeal};", ctx);
  return ctx.__t;
}
const t = loadApp();
const quote = () => ({ customerCompany: "サンプル塗装株式会社", date: "2026-10-26", seals: [null, null, null] });

test("印を押すと、見積書の日付が押した日になる", () => {
  const q = quote();
  t.applySeal(q, 0, "平井", "営業部", new Date(2026, 9, 29, 9, 30));
  assert.equal(q.date, "2026-10-29");
  assert.equal(q.seals[0].name, "平井");
  assert.equal(q.seals[0].dept, "営業部");
  assert.equal(new Date(q.seals[0].sealedAt).getDate(), 29);
});

test("別の日に押した場合は最後に押した日に合わせ、前の印の日付はそのまま", () => {
  const q = quote();
  t.applySeal(q, 0, "平井", "営業部", new Date(2026, 9, 28, 17, 0));
  t.applySeal(q, 1, "戸松", "営業部", new Date(2026, 9, 29, 10, 0));
  assert.equal(q.date, "2026-10-29");
  assert.equal(new Date(q.seals[0].sealedAt).getDate(), 28);
  assert.equal(new Date(q.seals[1].sealedAt).getDate(), 29);
});