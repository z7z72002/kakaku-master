// 社内用の見積シート：指数の見出し（5〜7段）と、品目ごとの真ん中の指数（2026-12-16・仮のデータ）
// 実行: node --test tests/internal_sheet_index.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const m = require("../js/internal_sheet.js");

// 架空の価格式（原価・指数・容量から10円単位の切り上げ）
const pa = (cost, idx, cap) => Math.ceil((cost * 20 * (cap === 4 ? 0.4 : 1)) / idx / 10) * 10;

test("真ん中が1つなら±0.10の5段", () => {
  assert.deepEqual(m.indexHeaderPlan([0.85], 0.85, 0.75).steps, [0.75, 0.8, 0.85, 0.9, 0.95]);
});
test("0.75 と 0.85 なら 0.65〜0.95 の7段", () => {
  assert.deepEqual(m.indexHeaderPlan([0.85, 0.75, 0.85], 0.85, 0.75).steps, [0.65, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95]);
});
test("7段を超えるなら余白を±0.05に（0.70 と 0.90 → 0.65〜0.95）", () => {
  const p = m.indexHeaderPlan([0.7, 0.9], 0.7, 0.75);
  assert.deepEqual(p.steps, [0.65, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95]);
  assert.deepEqual(p.outOfRange, []);
});
test("それでも超えるなら1品目めを真ん中に7段、外れた指数を返す（0.60 と 0.95）", () => {
  const p = m.indexHeaderPlan([0.6, 0.95], 0.6, 0.75);
  assert.deepEqual(p.steps, [0.45, 0.5, 0.55, 0.6, 0.65, 0.7, 0.75]);
  assert.deepEqual(p.outOfRange, [0.95]);
});
test("1品目めを真ん中にすると 0 以下になる時は上にずらす（0.10 と 0.90）", () => {
  const p = m.indexHeaderPlan([0.1, 0.9], 0.1, 0.75);
  assert.deepEqual(p.steps, [0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35]);
});
test("真ん中が無ければ fallback を真ん中に5段", () => {
  assert.deepEqual(m.indexHeaderPlan([null], null, 0.8).steps, [0.7, 0.75, 0.8, 0.85, 0.9]);
});
test("null の品目は見出しの計算に使わない", () => {
  assert.deepEqual(m.indexHeaderPlan([null, 0.8], null, 0.75).steps, [0.7, 0.75, 0.8, 0.85, 0.9]);
});
test("roundToStep：0.83 → 0.85、0.825 → 0.85、0.81 → 0.8", () => {
  assert.equal(m.roundToStep(0.83), 0.85);
  assert.equal(m.roundToStep(0.825), 0.85);
  assert.equal(m.roundToStep(0.81), 0.8);
});
test("カスタム指数 0.83 を適用した品目の真ん中は 0.85", () => {
  assert.equal(m.centerIndexFor({ appliedIndex: 0.83, price: 1, cost: 500, capacity: 16 }, pa), 0.85);
});
test("金額を直接入れた品目は逆算（いちばん近い 0.05 刻み）", () => {
  const price = pa(500, 0.85, 16) + 120;
  assert.equal(m.centerIndexFor({ price, cost: 500, capacity: 16 }, pa), 0.85);
  const small = pa(500, 0.7, 4) - 30;
  assert.equal(m.centerIndexFor({ price: small, cost: 500, capacity: 4 }, pa), 0.7);
});
test("原価も指数も無ければ null。単価0も null", () => {
  assert.equal(m.centerIndexFor({ price: 23000, cost: 0, capacity: 16 }, pa), null);
  assert.equal(m.centerIndexFor({ price: 0, cost: 500, capacity: 16 }, pa), null);
});
