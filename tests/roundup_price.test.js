// 「10円の位を切り上げ」（2026-10-29 平井さんの指示）のテスト（仮のデータ）
// チェックが入ったまま価格を入れ直したら、その価格を「切り上げ前の価格」として覚え直し、切り上げた価格にする。外すと入れ直した価格に戻る
// 実行: node --test tests/roundup_price.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs"), path = require("path"), vm = require("vm");

function loadApp() {
  const noop = () => {};
  const el = { addEventListener: noop, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, createElement: () => ({ style: {} }), body: { appendChild: noop } };
  const ctx = { document: el, localStorage: { getItem: () => null, setItem: noop }, indexedDB: {}, navigator: {}, console, setTimeout, clearTimeout, Blob: function () {}, URL: {} };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "js", "app.js"), "utf8") + ";toast=()=>{};this.__t={setItemPrice,setItemRoundUp,ViewEditor,Store,defaultData};", ctx);
  return ctx.__t;
}
const t = loadApp();
const item = p => ({ code: "DEMO-P79", name: "テスト品 サンプル塗装", capacity: 16, unitPrice: p });

test("チェックを入れると10円の位を切り上げ、外すと元の価格に戻る", () => {
  const it = item(28010);
  t.setItemRoundUp(it, true);
  assert.equal(it.unitPrice, 28100);
  t.setItemRoundUp(it, false);
  assert.equal(it.unitPrice, 28010);
});

test("チェックが入ったまま候補・計算から価格を入れ直す：切り上げて表示し、外すと入れ直した価格に戻る", () => {
  const it = item(28010);
  t.setItemRoundUp(it, true);
  t.setItemPrice(it, 30010);
  assert.equal(it.unitPrice, 30100);
  t.setItemRoundUp(it, false);
  assert.equal(it.unitPrice, 30010);
});

test("チェックが入ったまま手入力で切りのよい価格を入れる：外してもその価格のまま（古い価格に戻らない）", () => {
  const it = item(28010);
  t.setItemRoundUp(it, true);
  t.setItemPrice(it, 30000);
  assert.equal(it.unitPrice, 30000);
  t.setItemRoundUp(it, false);
  assert.equal(it.unitPrice, 30000);
});

test("チェックが入っていない時は、入れた価格のまま", () => {
  const it = item(28010);
  t.setItemPrice(it, 30010);
  assert.equal(it.unitPrice, 30010);
  assert.equal(it.roundUp, undefined);
});

test("チェックの名前は「10円の位を切り上げ」", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "js", "app.js"), "utf8");
  assert.match(src, /data-act="roundup10"[^\n]*> 10円の位を切り上げ/);
  assert.doesNotMatch(src, /10円単位切上げ/);
});

test("16kgを手で直して4kgの行が連動する時：4kgの表示価格が変わらなくても「切り上げ前の価格」を覚え直す（外すと新しい価格）", () => {
  t.Store.data = t.defaultData();
  const s = t.Store.data.settings;
  const base = { code: "DEMO-P79", name: "テスト品", capacity: s.baseContainerKg, unitPrice: 0 };
  const small = { code: "DEMO-P79", name: "テスト品", capacity: s.smallContainerKg, unitPrice: 0 };
  const q = { items: [base, small] };
  // 4kgの換算式（16kg価格 → 4kg価格）
  const smallOf = p => Math.ceil(((p / s.baseContainerKg) * (s.smallContainerKg + s.smallAddKg) + s.smallAddFee) / 10) * 10;
  // 4kgの換算価格が「100円単位に切り上げると同じ・切り上げ前は違う」2つの16kg価格を探す
  let p1 = 0, p2 = 0;
  for (let a = 20000; a < 40000 && !p2; a += 10) {
    for (let b = a + 10; b < a + 400; b += 10) {
      const x = smallOf(a), y = smallOf(b);
      if (x !== y && Math.ceil(x / 100) === Math.ceil(y / 100)) { p1 = a; p2 = b; break; }
    }
  }
  assert.ok(p2, "条件に合う仮の価格が見つかる");
  base.unitPrice = p1;
  t.ViewEditor.syncSmallFromBase(q, 0);
  t.setItemRoundUp(small, true);
  base.unitPrice = p2;
  t.ViewEditor.syncSmallFromBase(q, 0);
  t.setItemRoundUp(small, false);
  assert.equal(small.unitPrice, smallOf(p2));
});