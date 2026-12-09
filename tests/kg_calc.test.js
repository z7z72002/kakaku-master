// 別の入り目（4/16/18kg）の単価から計算する価格候補のテスト（仮のデータ）
// 実行: node --test tests/kg_calc.test.js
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
    ";this.__t={Store,defaultData,sameQuoteKgCandidates,itemCandidateList,noteForChosenCandidate};", ctx);
  const t = ctx.__t;
  t.Store.data = t.defaultData();
  return t;
}
const plain = v => JSON.parse(JSON.stringify(v));
const I = (capacity, unitPrice, extra) => Object.assign({ code: "EC-P79-00000", name: "テスト製品", capacity, unit: "Kg", unitPrice }, extra || {});

test("16kg の単価から 18kg・4kg の候補を出す", () => {
  const t = loadApp(); const s = t.Store.data.settings;
  const items = [I(16, 42000), I(18, 0), I(4, 0)];
  assert.deepEqual(plain(t.sameQuoteKgCandidates(items, items[1], s)), [{ label: "16kg価格（¥42,000）から計算", price: 48450 }]);
  assert.deepEqual(plain(t.sameQuoteKgCandidates(items, items[2], s)), [{ label: "16kg価格（¥42,000）から計算", price: 20750 }]);
});

test("18kg・4kg の単価から 16kg の候補を逆算する", () => {
  const t = loadApp(); const s = t.Store.data.settings;
  const a = [I(18, 48450), I(16, 0)];
  assert.deepEqual(plain(t.sameQuoteKgCandidates(a, a[1], s)), [{ label: "18kg価格（¥48,450）から計算", price: 42000 }]);
  const b = [I(4, 20750), I(16, 0)];
  assert.deepEqual(plain(t.sameQuoteKgCandidates(b, b[1], s)), [{ label: "4kg価格（¥20,750）から計算", price: 42000 }]);
});

test("4kg と 18kg の間は 16kg に戻してから計算する", () => {
  const t = loadApp(); const s = t.Store.data.settings;
  const a = [I(18, 48450), I(4, 0)];
  assert.equal(t.sameQuoteKgCandidates(a, a[1], s)[0].price, 20750);
});

test("元が 16kg と 18kg の両方ある時は2件で 16kg が先", () => {
  const t = loadApp(); const s = t.Store.data.settings;
  const a = [I(18, 50000), I(4, 0), I(16, 42000)];
  const c = plain(t.sameQuoteKgCandidates(a, a[1], s));
  assert.equal(c.length, 2);
  assert.match(c[0].label, /^16kg価格/);
  assert.match(c[1].label, /^18kg価格/);
});

test("単価0・別の品番・L単位・14kg・自分の容量の行は元にしない／対象外の行には出さない", () => {
  const t = loadApp(); const s = t.Store.data.settings;
  assert.equal(t.sameQuoteKgCandidates([I(16, 0), I(18, 0)], I(18, 0), s).length, 0);
  const other = [I(16, 42000, { code: "EC-P79-11111" })]; assert.equal(t.sameQuoteKgCandidates(other, I(18, 0), s).length, 0);
  const lunit = [I(16, 42000, { unit: "L" })]; assert.equal(t.sameQuoteKgCandidates(lunit, I(18, 0), s).length, 0);
  const k14 = [I(14, 42000)]; assert.equal(t.sameQuoteKgCandidates(k14, I(18, 0), s).length, 0);
  const own = [I(18, 42000)]; const tgt = I(18, 0); assert.equal(t.sameQuoteKgCandidates(own.concat([tgt]), tgt, s).length, 0);
  const a = [I(16, 42000), I(14, 0)]; assert.equal(t.sameQuoteKgCandidates(a, a[1], s).length, 0);
  const b = [I(16, 42000), I(18, 0, { unit: "L" })]; assert.equal(t.sameQuoteKgCandidates(b, b[1], s).length, 0);
});

test("上乗せ額以下の 18kg・4kg の価格からは出さない", () => {
  const t = loadApp(); const s = t.Store.data.settings;
  const a = [I(18, 1200), I(16, 0)]; assert.equal(t.sameQuoteKgCandidates(a, a[1], s).length, 0);
  const b = [I(4, 5000), I(16, 0)]; assert.equal(t.sameQuoteKgCandidates(b, b[1], s).length, 0);
});

test("品番の前後の空白は同じ品番とみなす", () => {
  const t = loadApp(); const s = t.Store.data.settings;
  const a = [I(16, 42000, { code: " EC-P79-00000\n" }), I(18, 0)];
  assert.equal(t.sameQuoteKgCandidates(a, a[1], s)[0].price, 48450);
});

test("同じ容量の行が2つある時は最初の行だけを元にする", () => {
  const t = loadApp(); const s = t.Store.data.settings;
  const a = [I(16, 42000), I(16, 80000), I(18, 0)];
  const c = plain(t.sameQuoteKgCandidates(a, a[2], s));
  assert.equal(c.length, 1); assert.equal(c[0].price, 48450);
});

test("itemCandidateList は新しい候補の後に今までの候補が続く", () => {
  const t = loadApp(); const s = t.Store.data.settings;
  const a = [I(16, 42000), I(18, 0, { calcCandidates: [{ label: "UN缶", price: 1 }] })];
  const c = plain(t.itemCandidateList(a, a[1], s));
  assert.equal(c.length, 2); assert.equal(c[0].price, 48450); assert.equal(c[1].label, "UN缶");
  assert.equal(t.itemCandidateList([I(16, 0)], I(16, 0), s).length, 0);
});

test("画面：候補欄は itemCandidateList で作り、data-cand-i の囲みに入る／選択も同じ一覧から選ぶ", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "js", "app.js"), "utf8");
  assert.match(src, /data-cand-i="\$\{i\}"/);
  assert.match(src, /candidateSelectHtml\(itemCandidateList\(q\.items, it, s\)\)/);
  assert.match(src, /itemCandidateList\(q\.items, q\.items\[i\], Store\.data\.settings\)\[idx\]/);
  assert.ok(!/q\.items\[i\]\.calcCandidates\[idx\]/.test(src), "選択は calcCandidates を直接見ない");
});

test("画面：単価・品番・容量の入力で他の行の候補欄を作り直す", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "js", "app.js"), "utf8");
  assert.match(src, /refreshKgCandidateCells\(/);
  assert.match(src, /f==="unitPrice"\s*\|\|\s*f==="code"\s*\|\|\s*f==="capacity"[^)]*\)\s*this\.refreshKgCandidateCells\(q\)/);
});

test("最終レビュー I1：単位の変更・品名で自動で L にした時も候補欄を作り直す", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "js", "app.js"), "utf8");
  assert.match(src, /f==="unitPrice"\s*\|\|\s*f==="code"\s*\|\|\s*f==="capacity"\s*\|\|\s*f==="unit"\s*\|\|\s*f==="name"\)\s*this\.refreshKgCandidateCells\(q\)/);
  const i = src.indexOf("if(unitSelect) unitSelect.value = nu;");
  const j = src.indexOf("this.refreshKgCandidateCells(q)", i);
  assert.ok(i > 0 && j > i, "品名で単位を自動で切り替えた後に作り直しが来る");
});

test("UN缶：4kg の UN缶の行には国内缶＋600円の候補（名前に UN缶）、国内缶の行には国内缶の候補", () => {
  const t = loadApp(); const s = t.Store.data.settings;
  const a = [I(16, 42000), I(4, 0, { note: "(UN缶)" }), I(4, 0, { note: "(国内缶)" })];
  assert.deepEqual(plain(t.sameQuoteKgCandidates(a, a[1], s)), [{ label: "16kg価格（¥42,000）から計算・UN缶", price: 21350 }]);
  assert.deepEqual(plain(t.sameQuoteKgCandidates(a, a[2], s)), [{ label: "16kg価格（¥42,000）から計算・国内缶", price: 20750 }]);
});

test("UN缶：UN缶の 4kg を元にする時は600円を引いてから逆算する", () => {
  const t = loadApp(); const s = t.Store.data.settings;
  const a = [I(4, 21350, { note: "(UN缶)" }), I(16, 0)];
  assert.deepEqual(plain(t.sameQuoteKgCandidates(a, a[1], s)), [{ label: "4kg価格・UN缶（¥21,350）から計算", price: 42000 }]);
});

test("単位：品名でシンナーは L、塗料・硬化剤は Kg に自動で切り替える", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "js", "app.js"), "utf8");
  assert.match(src, /if\(f==="name"\)\{\s*const nu = unitForName\(inp\.value\);/);
  assert.match(src, /forEach\(it=>\{ const nu = unitForName\(it\.name\); if\(it\.unit!==nu\) it\.unit=nu; \}\)/);
});

test("UN缶：元が UN缶の 4kg の候補を 16kg で選んでも備考は UN缶にしない。行の缶（末尾）だけで決める", () => {
  const t = loadApp();
  assert.equal(t.noteForChosenCandidate("(国内缶)", "4kg価格・UN缶（¥21,350）から計算"), "(国内缶)");
  assert.equal(t.noteForChosenCandidate("(国内缶)", "16kg価格（¥42,000）から計算・UN缶"), "(UN缶)");
  assert.equal(t.noteForChosenCandidate("(UN缶)", "16kg価格（¥42,000）から計算・国内缶"), "(国内缶)");
});
