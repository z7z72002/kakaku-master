// 公開リポジトリに実データ（取引先一覧・ライン別の最低価格・実在の取引先のサンプル見積）を入れないための見張りのテスト
// 実行: node --test tests/no_real_data.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs"), path = require("path"), vm = require("vm");

const SRC = fs.readFileSync(path.join(__dirname, "..", "js", "app.js"), "utf8");

function loadApp() {
  const noop = () => {};
  const el = { addEventListener: noop, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, createElement: () => ({ style: {}, classList: { add: noop, remove: noop, toggle: noop } }), body: { appendChild: noop } };
  const ctx = { document: el, indexedDB: {}, navigator: {}, console, setTimeout, clearTimeout, Blob: function () {}, URL: {}, requestAnimationFrame: noop,
    localStorage: { getItem: () => null, setItem: noop, removeItem: noop } };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(SRC + ";this.__t={defaultData,defaultLineCodes,makeSampleQuote,Store};", ctx);
  return ctx.__t;
}

test("app.js に取引先一覧とライン別コード表の定数が無い", () => {
  assert.doesNotMatch(SRC, /DEFAULT_DEALERS_RAW/);
  assert.doesNotMatch(SRC, /DEFAULT_LINE_CODES_RAW/);
});

test("app.js に「[得意先コード,会社名]」の行も「[ライン,名,指数,最低価格]」の行も無い", () => {
  assert.equal(SRC.split("\n").filter(l => /^\s*\["\d+","/.test(l)).length, 0);
  assert.equal(SRC.split("\n").filter(l => /^\s*\["[A-Z0-9●-]+-?","[^"]*",[0-9.]+,/.test(l)).length, 0);
});

test("初期データのライン表は空（ファイルから読む）", () => {
  const t = loadApp();
  assert.deepEqual(JSON.parse(JSON.stringify(t.defaultLineCodes())), []);
  assert.deepEqual(JSON.parse(JSON.stringify(t.defaultData().lineCodes)), []);
});

test("サンプル見積書は架空の取引先と品番だけ", () => {
  const q = loadApp().makeSampleQuote();
  assert.equal(q.customerCompany, "サンプル塗装株式会社");
  assert.equal(q.customerPerson, "山田");
  assert.ok(q.items.length >= 3);
  for (const it of q.items) assert.match(it.code, /^EC-XX00-\d{5}$/);
  assert.deepEqual(JSON.parse(JSON.stringify(q.items.map(i => [i.capacity, i.unitPrice]))), [[16, 40000], [4, 20000], [16, 36000], [4, 18000]]);
});

test("新しく開いた時（保存データなし）でも初期データが作れる", () => {
  const t = loadApp();
  const d = t.defaultData();
  assert.equal(d.quotes.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(d.products)), []);
});
