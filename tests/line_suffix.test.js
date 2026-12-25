// 末尾が英字のラインコード（「EC-ZZ00-M」の形）を、番号のすぐ後ろにその英字が付く品番に当てるテスト（仮のデータ・2026-12-25）
// 実行: node --test tests/line_suffix.test.js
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
    ";this.__t={Store,defaultData,matchLineCode,lineHintHtml};", ctx);
  const t = ctx.__t;
  t.Store.data = t.defaultData();
  t.Store.data.lineCodes = LC;
  return t;
}
const LC = [
  { code: "EC-ZZ00-", name: "テストライン", newIndex: 0.71 },
  { code: "EC-ZZ00-M", name: "テストラインM", newIndex: 0.61 },
  { code: "ZZ79-SN", name: "テストラインSN", newIndex: 0.91 }
];
const code = (t, c) => { const m = t.matchLineCode(c, LC); return m ? m.code : null; };

test("番号の後ろに M が付く品番は「-M」のラインに当てる", () => {
  assert.equal(code(loadApp(), "EC-ZZ00-1111M"), "EC-ZZ00-M");
});
test("M の付かない品番は今までどおり普通のラインに当てる", () => {
  assert.equal(code(loadApp(), "EC-ZZ00-2222"), "EC-ZZ00-");
});
test("英字が続く品番（1111MX）は「-M」に当てない", () => {
  assert.equal(code(loadApp(), "EC-ZZ00-1111MX"), "EC-ZZ00-");
});
test("後ろに -N1 が続く品番（1371SN-N1）も当てる", () => {
  assert.equal(code(loadApp(), "ZZ79-1371SN-N1"), "ZZ79-SN");
});
test("英字の付かない品番は接尾のラインに当てない", () => {
  assert.equal(code(loadApp(), "ZZ79-1371"), null);
});
test("括弧の中の品番でも接尾のラインに当てる", () => {
  assert.equal(code(loadApp(), "SP26-00001（EC-ZZ00-1111M）"), "EC-ZZ00-M");
});
test("品目表の標準指数の表示も接尾のラインの指数になる", () => {
  const t = loadApp();
  assert.match(t.lineHintHtml("EC-ZZ00-1111M"), /標準指数 <strong>0\.61<\/strong>/);
});
test("当たったラインの中身（指数・名前）はそのまま返す", () => {
  const m = loadApp().matchLineCode("EC-ZZ00-1111M", LC);
  assert.equal(m.newIndex, 0.61);
  assert.equal(m.name, "テストラインM");
});
test("括弧の中にラインコードそのものを書いた品番も、そのラインに当てる（最終レビュー I1）", () => {
  const t = loadApp();
  assert.equal(code(t, "SP26-00001（EC-ZZ00-M）"), "EC-ZZ00-M");
  assert.equal(code(t, "SP26-00001\n(EC-ZZ00-M)"), "EC-ZZ00-M");
  assert.equal(code(t, "SP26-00001（ZZ79-SN）"), "ZZ79-SN");
  assert.equal(code(t, "EC-ZZ00-M"), "EC-ZZ00-M");
});
test("最後の区切りが英字だけのラインも、今までどおり頭が一致する品番に当てる（最終レビュー M1）", () => {
  const t = loadApp();
  const lc = [{ code: "AA-BC", name: "仮", newIndex: 0.7 }];
  assert.equal(t.matchLineCode("AA-BC12", lc).code, "AA-BC");
});
