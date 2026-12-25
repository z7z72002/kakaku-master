// 16kg欄の「18kg UN缶を算出」と、4kg欄の「4kg UN缶を算出」のテスト（仮のデータ・2026-12-25）
// 実行: node --test tests/un_can_calc.test.js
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
    ";this.__t={Store,defaultData,ViewEditor,App,bigUnItemFrom,smallUnItemFrom,canCalcSmallUN};", ctx);
  const t = ctx.__t;
  t.Store.data = t.defaultData();
  t.Store.save = () => {};
  return t;
}
const plain = v => JSON.parse(JSON.stringify(v));
const I = (capacity, unitPrice, note) => ({ code: "TEST-200", name: "仮の塗料", capacity, unit: "Kg", unitPrice, note: note || "(国内缶)" });
function render(t, items) {
  const q = { id: "q1", number: "MT-TEST", date: "2026-12-25", customerCompany: "仮の会社", customerPerson: "", officeIndex: 0, theme: "",
    seals: [null, null, null], items, freightNotes: [], createdAt: "2026-12-25T00:00:00.000Z", updatedAt: "2026-12-25T00:00:00.000Z" };
  t.Store.data.quotes = [q];
  t.App.editingQuoteId = "q1";
  return t.ViewEditor.render();
}

test("18kg UN缶：16kg の単価から今の式（÷16×18＋大容量換算の加算額）で出し、備考は (UN缶)", () => {
  const t = loadApp(); const s = t.Store.data.settings;
  assert.deepEqual(plain(t.bigUnItemFrom(I(16, 40000), s)),
    { code: "TEST-200", name: "仮の塗料", capacity: 18, unit: "Kg", unitPrice: 46200, note: "(UN缶)" });
});

test("4kg UN缶：4kg 国内缶の単価に UN缶代 600円を足し、備考は (UN缶)", () => {
  const t = loadApp(); const s = t.Store.data.settings;
  assert.deepEqual(plain(t.smallUnItemFrom(I(4, 19920), s)),
    { code: "TEST-200", name: "仮の塗料", capacity: 4, unit: "Kg", unitPrice: 20520, note: "(UN缶)" });
});

test("4kg UN缶のボタンを出す条件", () => {
  const t = loadApp(); const s = t.Store.data.settings;
  const small = I(4, 19920);
  assert.equal(t.canCalcSmallUN([I(16, 40000), small], small, s), true);
  assert.equal(t.canCalcSmallUN([small, I(4, 20520, "(UN缶)")], small, s), false, "UN缶の行を足した後は出さない");
  const zero = I(4, 0);
  assert.equal(t.canCalcSmallUN([zero], zero, s), false, "単価0は出さない");
  const big = I(16, 40000);
  assert.equal(t.canCalcSmallUN([big], big, s), false, "16kg には出さない");
  const un = I(4, 20520, "(UN缶)");
  assert.equal(t.canCalcSmallUN([un], un, s), false, "UN缶の行自身には出さない");
  const other = Object.assign(I(4, 20520, "(UN缶)"), { code: "TEST-999" });
  assert.equal(t.canCalcSmallUN([small, other], small, s), true, "別の品番の UN缶の行は関係ない");
});

test("品目表：16kg欄は「18kg UN缶を算出」、4kg欄は「4kg UN缶を算出」。「18kgも算出」は出ない", () => {
  const t = loadApp();
  const html = render(t, [I(16, 40000), I(4, 19920)]);
  assert.match(html, /data-act="calc-big"[^>]*>18kg UN缶を算出</);
  assert.match(html, /data-act="calc-small-un"[^>]*>4kg UN缶を算出</);
  assert.doesNotMatch(html, /kgも算出/);
});

test("品目表：4kg UN缶の行が既にあれば、4kg のボタンは出さない", () => {
  const t = loadApp();
  const html = render(t, [I(16, 40000), I(4, 19920), I(4, 20520, "(UN缶)")]);
  assert.doesNotMatch(html, /data-act="calc-small-un"/);
});
test("4kg UN缶のボタン：品番の前後の空白・備考の書き方（（UN缶）・UN缶）の違いでも UN缶の行とみなす。L の行には出さない（最終レビュー M2）", () => {
  const t = loadApp(); const s = t.Store.data.settings;
  const small = Object.assign(I(4, 19920), { code: "TEST-200 " });
  assert.equal(t.canCalcSmallUN([small, I(4, 20520, "(UN缶)")], small, s), false, "品番の空白の違い");
  const zen = I(4, 20520, "（UN缶）");
  assert.equal(t.canCalcSmallUN([zen], zen, s), false, "全角括弧の UN缶の行自身");
  assert.equal(t.canCalcSmallUN([I(4, 19920), I(4, 20520, "UN缶")], I(4, 19920), s), false, "括弧なしの UN缶の行");
  const liter = Object.assign(I(4, 19920), { unit: "L" });
  assert.equal(t.canCalcSmallUN([liter], liter, s), false, "L の行");
});
test("4kg UN缶のボタン：押した時に条件を確かめ直し、合わなければ行を足さない（最終レビュー M3）", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "js", "app.js"), "utf8");
  const h = src.slice(src.indexOf('data-act="calc-small-un"]'), src.indexOf('data-act="calc-small-un"]') + 400);
  assert.match(h, /if\(!canCalcSmallUN\(q\.items, q\.items\[i\], s\)\) return;/);
});
