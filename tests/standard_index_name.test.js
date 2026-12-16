// 呼び名「推奨指数」→「標準指数」（2026-12-16）のテスト（仮のデータ）
// 実行: node --test tests/standard_index_name.test.js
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
  vm.runInContext(SRC + ";this.__t={Store,defaultData,displayCandidateLabel,candidateOptionLabel,noteForChosenCandidate,lineHintHtml,renderTrialSheetHTML,buildQuoteItemsFromMail};", ctx);
  const t = ctx.__t;
  t.Store.data = t.defaultData();
  t.Store.data.lineCodes = [{ id: "g", code: "EC-TEST-", name: "ﾃｽﾄ", newIndex: 0.85 }];
  t.Store.data.products = [];
  return t;
}

test("app.js の画面の文字に「推奨」が残っていない（コメントと、古いラベルの読み替えを除く）", () => {
  const code = SRC.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1");
  const left = code.split(/\r?\n/).filter(l => /推奨/.test(l) && !/OLD_RECOMMENDED_LABEL/.test(l));
  assert.deepEqual(left, []);
});

test("候補のラベルは「（標準指数）」、印は「標準指数」", () => {
  assert.match(SRC, /label \+= "（標準指数）"/);
  assert.match(SRC, /<span class="badge sealed" style="margin-left:4px;">標準指数<\/span>/);
  assert.match(loadApp().lineHintHtml("EC-TEST-0001"), /^標準指数 <strong>0.85<\/strong>/);
});

test("新試算表の別枠の見出しは「標準指数」", () => {
  const t = loadApp();
  const q = { id: "q1", date: "2026-12-16", customerCompany: "サンプル塗料株式会社", customerPerson: "山田", seals: [null, null, null], trialSheetNote: "",
    items: [{ code: "EC-TEST-0001", name: "テスト", capacity: 16, unit: "Kg", unitPrice: 0, note: "(国内缶)", manualCostPerKg: 800 }] };
  const html = t.renderTrialSheetHTML(q, t.Store.data.settings);
  assert.match(html, /EC-TEST-0001：標準指数 0.85/);
  assert.doesNotMatch(html, /推奨/);
});

test("保存済みの古いラベル「原価900円/kg×指数0.85（推奨・新指数）」は「…（標準指数）」と表示", () => {
  const t = loadApp();
  assert.equal(t.displayCandidateLabel("原価900円/kg×指数0.85（推奨・新指数）"), "原価900円/kg×指数0.85（標準指数）");
  assert.equal(t.displayCandidateLabel("原価900円/kg×指数0.85（推奨・新指数）【課長判断】"), "原価900円/kg×指数0.85（標準指数）【課長判断】");
  assert.equal(t.candidateOptionLabel("原価900円/kg×指数0.85（推奨・新指数）"), "原価900円/kg×指数0.85（標準指数）");
});

test("候補を選んだ時の備考は、新旧どちらのラベルでも同じ（国内缶のまま）", () => {
  const t = loadApp();
  assert.equal(t.noteForChosenCandidate("(国内缶)", "原価900円/kg×指数0.85（推奨・新指数）"), "(国内缶)");
  assert.equal(t.noteForChosenCandidate("(国内缶)", "原価900円/kg×指数0.85（標準指数）"), "(国内缶)");
});
