// 社内用の見積シート：書き込む内容（セル・黄色・隠す行列・枠の文）を決める（2026-12-16・仮のデータ）
// 実行: node --test tests/internal_sheet_plan.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const m = require("../js/internal_sheet.js");

const settings = { baseContainerKg: 16, smallContainerKg: 4, bigContainerKg: 18 };
const ceil10 = x => Math.ceil(x / 10 - 1e-9) * 10;
// アプリと同じ形の式（製造420・缶500・販管30%・小容量は＋2kg・＋5000）
function priceAt(cost, idx, cap){
  const base = ceil10(((cost + 420) * 16 + 500) * 1.3 / idx);
  if(cap === 16) return base;
  if(cap === 4) return ceil10(base / 16 * 6 + 5000);
  return null;
}
const costs = { "EC-TEST-0001": 800, "EC-TEST-0002": 650, "EC-TEST-0003": 500 };
const std = { "EC-TEST-0001": 0.85, "EC-TEST-0002": 0.75 };
const deps = { settings, priceAt, costFor: c => costs[c] || 0, standardIndexFor: c => (c in std ? std[c] : null) };
const it = (code, name, cap, price, appliedIndex) => ({ code, name, capacity: cap, unit: "Kg", unitPrice: price, appliedIndex });
const q3 = {
  date: "2026-12-16", customerCompany: "サンプル塗料株式会社", customerPerson: "山田", theme: "テスト工業株式会社",
  trialSheetNote: "受注残あり",
  items: [
    it("EC-TEST-0001", "ﾃｽﾄ ｼﾙﾊﾞｰ", 16, 30620, 0.85), it("EC-TEST-0001", "ﾃｽﾄ ｼﾙﾊﾞｰ", 4, 16490, 0.85),
    it("EC-TEST-0002", "ﾃｽﾄ ﾌﾞﾗｯｸ", 16, 30550, 0.75), it("EC-TEST-0002", "ﾃｽﾄ ﾌﾞﾗｯｸ", 4, 16460, 0.75),
    it("EC-TEST-0003", "ﾃｽﾄ ｸﾘﾔｰ", 16, 23000)
  ]
};
const one = { date: "2026-12-16", customerCompany: "サンプル塗料株式会社", customerPerson: "", theme: "", trialSheetNote: "",
  items: [it("EC-TEST-0003", "ﾃｽﾄ ｸﾘﾔｰ", 16, 23000)] };

test("3品番：品番・品名・原価・入目・決定価格を基準と小容量の行に入れる", () => {
  const r = m.planInternalSheet(q3, deps); assert.ok(r.ok, r.message);
  const c = r.plan.trialCells;
  assert.equal(c.A4, "サンプル塗料株式会社"); assert.equal(c.D4, "山田様"); assert.equal(c.J4, "テスト工業株式会社");
  assert.equal(c.A7, "EC-TEST-0001"); assert.equal(c.B7, "ﾃｽﾄ ｼﾙﾊﾞｰ"); assert.equal(c.C7, "製品原価");
  assert.equal(c.D7, 800); assert.equal(c.F7, 16); assert.equal(c.P7, 30620);
  assert.equal(c.F8, 4); assert.equal(c.P8, 16490);
  assert.equal(c.A9, "EC-TEST-0002"); assert.equal(c.D9, 650);
  assert.equal(c.A11, "EC-TEST-0003"); assert.equal(c.F12, null); assert.equal(c.P12, null);
  assert.equal(c.I12, null); assert.equal(c.O12, null); // 見積に無い容量の行は指数ごとの価格も空（式を消す）
  assert.equal(c.A13, null); assert.equal(c.B13, null);  // 使わない品番は空
  assert.ok(!("I13" in c));                               // 使わない品番の行の式は見本のまま
});
test("使わない品番の行も入目は 16・4 を入れる（空だと小容量の式が #DIV/0! になる。デモと同じ見た目）", () => {
  const c = m.planInternalSheet(q3, deps).plan.trialCells;
  assert.equal(c.F13, 16); assert.equal(c.F14, 4);
  assert.equal(c.F25, 16); assert.equal(c.F26, 4);
  assert.ok(!("P13" in c));
});
test("見出し：I6 から7段（0.65〜0.95）を入れ、隠す列は無い", () => {
  const p = m.planInternalSheet(q3, deps).plan;
  assert.deepEqual(["I6","J6","K6","L6","M6","N6","O6"].map(a => p.trialCells[a]), [0.65,0.7,0.75,0.8,0.85,0.9,0.95]);
  assert.deepEqual(p.hiddenTrialCols, []);
});
test("5段なら N・O 列（14・15）を隠し、N6・O6 は空", () => {
  const p = m.planInternalSheet(one, deps).plan;
  assert.deepEqual(p.hiddenTrialCols, [14, 15]);
  assert.deepEqual(["I6","J6","K6","L6","M6"].map(a => p.trialCells[a]), [0.75,0.8,0.85,0.9,0.95]);
  assert.equal(p.trialCells.N6, null); assert.equal(p.trialCells.O6, null);
});
test("黄色は真ん中の指数の価格セルと入目のセル。見積に無い容量の行には付けない", () => {
  const y = m.planInternalSheet(q3, deps).plan.yellow;
  for(const a of ["M7","F7","M8","F8","K9","F9","K10","F10","M11","F11"]) assert.ok(y.includes(a), a);
  assert.ok(!y.includes("F12") && !y.includes("M12"));
  assert.equal(y.length, 10);
});
test("見積書：使う行（20〜24）を表示、25〜47 は隠す。日付は J4 に Excel の日付の数値", () => {
  const p = m.planInternalSheet(q3, deps).plan;
  assert.deepEqual(p.shownQuoteRows, [20,21,22,23,24]);
  assert.equal(p.hiddenQuoteRows[0], 25); assert.equal(p.hiddenQuoteRows[p.hiddenQuoteRows.length - 1], 47);
  assert.equal(p.hiddenQuoteRows.length, 23);
  assert.equal(p.quoteCells.J4, 46372);
});
test("4kg だけの品番：16kg の行は入目16と式を残し、決定価格は空・見積書の行は隠す", () => {
  const q = Object.assign({}, one, { items: [it("EC-TEST-0001", "ﾃｽﾄ ｼﾙﾊﾞｰ", 4, 16490, 0.85)] });
  const p = m.planInternalSheet(q, deps).plan;
  assert.equal(p.trialCells.F7, 16); assert.equal(p.trialCells.P7, null); assert.ok(!("I7" in p.trialCells));
  assert.equal(p.trialCells.F8, 4); assert.equal(p.trialCells.P8, 16490);
  assert.deepEqual(p.shownQuoteRows, [21]);
  assert.ok(p.yellow.includes("F8") && !p.yellow.includes("F7"));
});
test("枠の文：【標準指数】の一覧と【備考】。標準指数の無い品番と最低価格は書かない", () => {
  assert.equal(m.planInternalSheet(q3, deps).plan.boxText,
    "【標準指数】\nEC-TEST-0001：標準指数 0.85\nEC-TEST-0002：標準指数 0.75\n\n【備考】\n受注残あり");
});
test("備考も標準指数も無ければ枠は空", () => {
  assert.equal(m.planInternalSheet(one, deps).plan.boxText, "");
});
test("担当者が空なら D4 は空、「様」付きならそのまま", () => {
  assert.equal(m.planInternalSheet(one, deps).plan.trialCells.D4, null);
  const q = Object.assign({}, one, { customerPerson: "山田様" });
  assert.equal(m.planInternalSheet(q, deps).plan.trialCells.D4, "山田様");
});
test("枠の位置は最後の品番の行のすぐ下（3品番なら 0 始まりで 12）", () => {
  assert.equal(m.planInternalSheet(q3, deps).plan.boxTopRow, 12);
  assert.equal(m.planInternalSheet(one, deps).plan.boxTopRow, 8);
});
test("表の範囲外の指数は枠に『品番：指数 0.95 は表の範囲外』", () => {
  const q = Object.assign({}, one, { items: [it("EC-TEST-0001", "a", 16, 1, 0.6), it("EC-TEST-0002", "b", 16, 1, 0.95)] });
  const p = m.planInternalSheet(q, deps).plan;
  assert.match(p.boxText, /EC-TEST-0002：指数 0\.95 は表の範囲外/);
  assert.ok(!p.yellow.some(a => /^[I-O]9$/.test(a)), "範囲外の品目に価格の黄色は付けない");
});
test("18kg の品目があれば出力しない（品番を知らせる）", () => {
  const q = Object.assign({}, one, { items: [it("EC-TEST-0001", "a", 18, 30000, 0.85)] });
  const r = m.planInternalSheet(q, deps);
  assert.equal(r.ok, false); assert.match(r.message, /16kg・4kg 以外/); assert.match(r.message, /EC-TEST-0001/);
});
test("11品番なら出力しない", () => {
  const items = Array.from({ length: 11 }, (_, k) => it("EC-TEST-1" + String(k).padStart(3, "0"), "x", 16, 20000));
  const r = m.planInternalSheet(Object.assign({}, one, { items }), deps);
  assert.equal(r.ok, false); assert.match(r.message, /10品番まで/); assert.match(r.message, /11/);
});
test("品目が無ければ出力しない", () => {
  assert.equal(m.planInternalSheet(Object.assign({}, one, { items: [] }), deps).ok, false);
});
test("原価の無い品目は見出しに使わず黄色も付けない。原価の欄は空", () => {
  const q = Object.assign({}, one, { items: [it("EC-TEST-0001", "a", 16, 30620, 0.85), it("EC-TEST-9999", "z", 16, 20000)] });
  const p = m.planInternalSheet(q, deps).plan;
  assert.deepEqual(p.trialCells.I6, 0.75);
  assert.equal(p.trialCells.D9, null);
  assert.ok(!p.yellow.includes("F9"));
});

test("原価0の品目は、適用した指数があっても見出しの計算と黄色の印に使わない（Focus 5）", () => {
  const q = JSON.parse(JSON.stringify(q3));
  q.items.push(it("EC-TEST-0009", "ﾃｽﾄ ｾﾞﾛ", 16, 0, 0.5));
  const p = m.planInternalSheet(q, deps).plan;
  assert.deepEqual(["I6","J6","K6","L6","M6","N6","O6"].map(a => p.trialCells[a]), [0.65,0.7,0.75,0.8,0.85,0.9,0.95]);
  assert.ok(!p.yellow.includes("F13"));
  assert.doesNotMatch(p.boxText, /注意|範囲外/);
  assert.equal(p.trialCells.A13, "EC-TEST-0009");
});
test("同じ品番・同じ容量が2行あれば、書かずに知らせる（黙って落とさない）", () => {
  const q = { date: "2026-12-16", customerCompany: "サンプル塗料株式会社", items: [it("EC-TEST-0001", "ﾃｽﾄ", 16, 30000), it("EC-TEST-0001", "ﾃｽﾄ", 16, 28000)] };
  const r = m.planInternalSheet(q, deps);
  assert.equal(r.ok, false);
  assert.equal(r.message, "同じ品番・容量が2行あります（見本には1行しか入りません）：EC-TEST-0001（16kg）");
});
