// 原価リストに無い品番でも任意の指数で試算できる（2026-12-10・仮のデータ）
// 実行: node --test tests/custom_index.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs"), path = require("path"), vm = require("vm");

const SRC = fs.readFileSync(path.join(__dirname, "..", "js", "app.js"), "utf8");
function loadApp() {
  const noop = () => {};
  const el = { addEventListener: noop, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, createElement: () => ({ style: {} }), body: { appendChild: noop } };
  const ctx = { document: el, localStorage: { getItem: () => null, setItem: noop }, indexedDB: {}, navigator: {}, console, setTimeout, clearTimeout, Blob: function () {}, URL: {} };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(SRC + ";this.__t={Store,defaultData,calcPriceCandidates," +
    "priceAtIndex:typeof priceAtIndex==='function'?priceAtIndex:null," +
    "candidatesForCapacity:typeof candidatesForCapacity==='function'?candidatesForCapacity:null," +
    "customIndexFieldHtml:typeof customIndexFieldHtml==='function'?customIndexFieldHtml:null};", ctx);
  const t = ctx.__t;
  t.Store.data = t.defaultData();
  return t;
}
const plain = v => JSON.parse(JSON.stringify(v));
// openCandidateModal の「登録の無い品番」の分岐（if(!product){ … } else if(!isStdCapacity)）の中身
function unregisteredBranch() {
  const start = SRC.indexOf("openCandidateModal(q, itemIndex){");
  const body = SRC.slice(start, SRC.indexOf("openSealModal(", start));
  return body;
}

test("priceAtIndex：16kg・4kg・18kg は同じ指数の5段の価格と同じ（原価626・指数0.80 → 16kg 28,010円）", () => {
  const t = loadApp();
  assert.equal(typeof t.priceAtIndex, "function");
  const s = t.Store.data.settings;
  const c = plain(t.calcPriceCandidates(626, s, 0.9));
  const at = (list) => list.find(x => Math.abs(x.index - 0.8) < 1e-9).price;
  assert.equal(t.priceAtIndex(626, 0.8, s.baseContainerKg, s), 28010);
  assert.equal(t.priceAtIndex(626, 0.8, s.baseContainerKg, s), at(c.base));
  assert.equal(t.priceAtIndex(626, 0.8, s.smallContainerKg, s), at(c.small));
  assert.equal(t.priceAtIndex(626, 0.8, s.bigContainerKg, s), at(c.big));
});

test("priceAtIndex：標準以外の容量・0以下や1以上や数字でない指数・原価なしは null", () => {
  const t = loadApp();
  const s = t.Store.data.settings;
  assert.equal(t.priceAtIndex(626, 0.8, 10, s), null);
  assert.equal(t.priceAtIndex(626, 0, s.baseContainerKg, s), null);
  assert.equal(t.priceAtIndex(626, 1.2, s.baseContainerKg, s), null);
  assert.equal(t.priceAtIndex(626, "abc", s.baseContainerKg, s), null);
  assert.equal(t.priceAtIndex(0, 0.8, s.baseContainerKg, s), null);
});

test("candidatesForCapacity：18kg は big、4kg は small、16kg は base の一覧", () => {
  const t = loadApp();
  assert.equal(typeof t.candidatesForCapacity, "function");
  const s = t.Store.data.settings;
  const c = t.calcPriceCandidates(1000, s, null);
  assert.equal(t.candidatesForCapacity(c, s.bigContainerKg, s), c.big);
  assert.equal(t.candidatesForCapacity(c, s.smallContainerKg, s), c.small);
  assert.equal(t.candidatesForCapacity(c, s.baseContainerKg, s), c.base);
});

test("customIndexFieldHtml：入力欄・計算ボタン・結果の場所と文言がある", () => {
  const t = loadApp();
  assert.equal(typeof t.customIndexFieldHtml, "function");
  const h = t.customIndexFieldHtml();
  for (const s of ['id="custom-idx"', 'id="btn-custom-calc"', 'id="custom-result"', "カスタム指数で計算（任意の指数を自由に指定できます）"]) assert.ok(h.includes(s), s);
});

test("単価候補の画面：登録の無い品番の原価計算でもカスタム指数の欄を出し、5段は容量どおりに選ぶ", () => {
  const body = unregisteredBranch();
  const manual = body.slice(body.indexOf("#btn-manual-cost-calc"));
  assert.ok(/manual-cost-result[\s\S]*customIndexFieldHtml\(\)/.test(body.slice(body.indexOf("if(!product){"), body.indexOf("else if(!isStdCapacity)"))), "登録無しの分岐に customIndexFieldHtml");
  assert.ok(manual.includes("candidatesForCapacity("), "原価計算の5段は candidatesForCapacity");
  assert.ok(!/cand\.base : cand\.small/.test(body), "16kg 以外を4kg扱いにしない");
  assert.ok(body.includes("priceAtIndex("), "カスタム指数は priceAtIndex で計算");
});

test("単価候補の画面：原価が入力済みの品目（自動確認の見積書など）は、［計算］を押さなくてもその原価でカスタム指数を試算できる", () => {
  const body = unregisteredBranch();
  assert.ok(/let customCost = product \? Number\(product\.costPerKg\) : \(Number\(item\.manualCostPerKg\) \|\| null\)/.test(body), "登録なしの初期値は item.manualCostPerKg");
});

test("カスタム指数の結果に、計算に使った原価を出す（取り違え防止）", () => {
  const SRC2 = SRC.slice(SRC.indexOf("openCandidateModal(q, itemIndex){"));
  assert.ok(/原価\$\{[^}]*\}円\/kgで計算/.test(SRC2.slice(0, SRC2.indexOf("openSealModal("))), "結果に「原価○円/kgで計算」");
});

test("登録の無い品番のカスタム指数は、［計算］を押していなくても原価の欄に今入っている値を使う", () => {
  const body = unregisteredBranch();
  const h = body.slice(body.indexOf('customBtn.addEventListener("click"'));
  assert.ok(/#manual-cost/.test(h.slice(0, h.indexOf("priceAtIndex("))), "カスタム指数の計算の前に原価の欄を読む");
});

test("登録済みで原価が0の品番は「原価リストの原価が0のため計算できません」", () => {
  assert.ok(unregisteredBranch().includes("原価リストの原価が0のため計算できません"));
});
