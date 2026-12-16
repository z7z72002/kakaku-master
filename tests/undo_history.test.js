// 見積書編集の「元に戻す」：控えの部品 createUndoHistory のテスト（仮のデータ）
// 実行: node --test tests/undo_history.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs"), path = require("path"), vm = require("vm");

const SRC = fs.readFileSync(path.join(__dirname, "..", "js", "app.js"), "utf8");

function loadHistory() {
  const noop = () => {};
  const el = { addEventListener: noop, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, createElement: () => ({ style: {} }), body: { appendChild: noop } };
  const ctx = { document: el, localStorage: { getItem: () => null, setItem: noop }, indexedDB: {}, navigator: {}, console, setTimeout, clearTimeout, Blob: function () {}, URL: {} };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(SRC + ";this.__t={createUndoHistory};", ctx);
  return ctx.__t.createUndoHistory;
}

function sampleQuote() {
  return { id: "q1", seals: [null, null, null], updatedAt: "2026-12-16T00:00:00.000Z",
    items: [{ code: "TEST-100", capacity: 16, unitPrice: 3000 }, { code: "TEST-100", capacity: 4, unitPrice: 840 }] };
}

test("何も変えていなければ戻せない", () => {
  const h = loadHistory()(30); const q = sampleQuote();
  h.reset(q);
  assert.equal(h.canUndo(), false);
  assert.equal(h.undo(q), false);
  assert.equal(h.quoteId, "q1");
});

test("同じ欄に続けて打った分は1回で戻る", () => {
  const h = loadHistory()(30); const q = sampleQuote();
  h.reset(q);
  for (const v of [3, 32, 320, 3200]) { q.items[0].unitPrice = v; h.record(q, "item:0:unitPrice"); }
  assert.equal(h.undo(q), true);
  assert.equal(q.items[0].unitPrice, 3000);
  assert.equal(h.canUndo(), false);
});

test("自動の変更は別の1回（1回目は自動で変わった 4kg だけ戻る）", () => {
  const h = loadHistory()(30); const q = sampleQuote();
  h.reset(q);
  for (const v of [3, 32, 320, 3200]) { q.items[0].unitPrice = v; h.record(q, "item:0:unitPrice"); }
  q.items[1].unitPrice = 890; h.record(q);
  assert.equal(h.undo(q), true);
  assert.equal(q.items[0].unitPrice, 3200);
  assert.equal(q.items[1].unitPrice, 840);
  assert.equal(h.undo(q), true);
  assert.equal(q.items[0].unitPrice, 3000);
});

test("戻した後の入力は新しい1回", () => {
  const h = loadHistory()(30); const q = sampleQuote();
  h.reset(q);
  q.items[0].unitPrice = 1; h.record(q, "k");
  h.undo(q);
  q.items[0].unitPrice = 2; h.record(q, "k");
  assert.equal(h.canUndo(), true);
  assert.equal(h.undo(q), true);
  assert.equal(q.items[0].unitPrice, 3000);
});

test("行の削除も戻る", () => {
  const h = loadHistory()(30); const q = sampleQuote();
  h.reset(q);
  q.items.splice(0, 1); h.record(q);
  assert.equal(h.undo(q), true);
  assert.equal(q.items.length, 2);
  assert.equal(q.items[0].capacity, 16);
});

test("30回まで", () => {
  const h = loadHistory()(30); const q = sampleQuote();
  h.reset(q);
  for (let n = 1; n <= 35; n++) { q.items[0].unitPrice = 3000 + n; h.record(q); }
  for (let n = 0; n < 30; n++) assert.equal(h.undo(q), true);
  assert.equal(h.undo(q), false);
  assert.equal(q.items[0].unitPrice, 3005);
});

test("検印が変わったら控えを消す", () => {
  const h = loadHistory()(30); const q = sampleQuote();
  h.reset(q);
  q.items[0].unitPrice = 3100; h.record(q);
  q.seals[0] = { name: "検" }; h.record(q);
  assert.equal(h.canUndo(), false);
});

test("updatedAt だけの違いは1回にしない", () => {
  const h = loadHistory()(30); const q = sampleQuote();
  h.reset(q);
  q.updatedAt = "2026-12-16T01:00:00.000Z"; h.record(q);
  assert.equal(h.canUndo(), false);
});

test("戻しても見積書の id は変わらず、同じ入れ物のまま", () => {
  const h = loadHistory()(30); const q = sampleQuote();
  h.reset(q);
  q.theme = "仮のテーマ"; h.record(q);
  assert.equal(h.undo(q), true);
  assert.equal(q.id, "q1");
  assert.equal("theme" in q, false);
});

test("ensure：開いている見積書の中身が控えと違えば控えを消す（別のタブ・自動取込で変わった時）", () => {
  const h = loadHistory()(30); const q = sampleQuote();
  h.ensure(q);
  q.items[0].unitPrice = 3200; h.record(q);
  h.ensure(q);                       // 自分の変更だけなら消さない
  assert.equal(h.canUndo(), true);
  const other = JSON.parse(JSON.stringify(q)); other.theme = "他のタブで入力";
  h.ensure(other);                   // 中身が違う（別のオブジェクトに入れ替わった）
  assert.equal(h.canUndo(), false);
  assert.equal(h.quoteId, "q1");
});

test("ensure：別の見積書なら控えを消す", () => {
  const h = loadHistory()(30); const q = sampleQuote();
  h.ensure(q);
  q.items[0].unitPrice = 3200; h.record(q);
  const q2 = sampleQuote(); q2.id = "q2";
  h.ensure(q2);
  assert.equal(h.canUndo(), false);
  assert.equal(h.quoteId, "q2");
});
