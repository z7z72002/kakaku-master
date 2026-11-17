// 商品データ.json の形式（商品だけの旧形式と、取引先・ライン表も入る新形式 version 2）の読み書きのテスト（仮のデータ）
// 実行: node --test tests/product_file_format.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs"), path = require("path"), vm = require("vm");

function loadApp() {
  const noop = () => {};
  const el = { addEventListener: noop, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, createElement: () => ({ style: {}, classList: { add: noop, remove: noop, toggle: noop } }), body: { appendChild: noop } };
  const ctx = { document: el, indexedDB: {}, navigator: {}, console, setTimeout, clearTimeout, Blob: function () {}, URL: {}, requestAnimationFrame: noop,
    localStorage: { getItem: () => null, setItem: noop, removeItem: noop } };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "js", "app.js"), "utf8") +
    ";this.__t={parseProductFileText,buildProductFileJson,readProductFileIfChanged,writeProductsToFile};", ctx);
  return ctx.__t;
}
const t = loadApp();
const P = (code) => ({ id: code, code, name: "テスト品", specialKg: 16, specialPrice: 1000, client: "甲社", costPerKg: 900, standardPrice: 0, note: "" });
const DEALERS = [["001", "サンプル塗装株式会社"], ["002", "テスト工業株式会社"]];
const LINES = [{ code: "AB00-", name: "サンプルライン", newIndex: 0.8, minEnamel16: 20000, minMetallic16: null }];
const plain = (v) => JSON.parse(JSON.stringify(v));

function fakeFile(content, lastModified) {
  const h = { content, lastModified, writes: [],
    async getFile() { return { lastModified: h.lastModified, text: async () => h.content }; },
    async createWritable() { return { write: async s => { h.writes.push(s); }, close: async () => {} }; } };
  return h;
}

test("parse: 配列だけの旧形式は products だけ読み、dealers と lineCodes は空", () => {
  const r = plain(t.parseProductFileText(JSON.stringify([P("A-1")])));
  assert.equal(r.products.length, 1);
  assert.deepEqual(r.dealers, []);
  assert.deepEqual(r.lineCodes, []);
});

test("parse: version 2 は products・dealers・lineCodes を3つとも読む", () => {
  const r = plain(t.parseProductFileText(JSON.stringify({ version: 2, products: [P("A-1")], dealers: DEALERS, lineCodes: LINES })));
  assert.equal(r.products[0].code, "A-1");
  assert.deepEqual(r.dealers, DEALERS);
  assert.deepEqual(r.lineCodes, LINES);
});

test("parse: products が配列でないオブジェクトは形式エラー", () => {
  assert.throws(() => t.parseProductFileText(JSON.stringify({ version: 2, dealers: DEALERS })), /形式が正しくありません/);
  assert.throws(() => t.parseProductFileText(JSON.stringify("文字列")), /形式が正しくありません/);
});

test("parse: dealers が配列でなくても商品は読め、その項目だけ空になる", () => {
  const r = plain(t.parseProductFileText(JSON.stringify({ version: 2, products: [P("A-1")], dealers: "壊れている", lineCodes: { a: 1 } })));
  assert.equal(r.products.length, 1);
  assert.deepEqual(r.dealers, []);
  assert.deepEqual(r.lineCodes, []);
});

test("build: dealers と lineCodes が両方空なら、今まで通り配列だけの JSON", () => {
  assert.deepEqual(JSON.parse(t.buildProductFileJson([P("A-1")], { dealers: [], lineCodes: [] })), [P("A-1")]);
  assert.deepEqual(JSON.parse(t.buildProductFileJson([P("A-1")])), [P("A-1")]);
});

test("build: どちらかがあれば version 2 で3つとも入る", () => {
  const o = JSON.parse(t.buildProductFileJson([P("A-1")], { dealers: DEALERS, lineCodes: [] }));
  assert.equal(o.version, 2);
  assert.equal(o.products.length, 1);
  assert.deepEqual(o.dealers, DEALERS);
  assert.deepEqual(o.lineCodes, []);
});

test("readProductFileIfChanged: version 2 のファイルから dealers と lineCodes も返す", async () => {
  const h = fakeFile(JSON.stringify({ version: 2, products: [P("A-1")], dealers: DEALERS, lineCodes: LINES }), 1000);
  const r = plain(await t.readProductFileIfChanged(h, null));
  assert.equal(r.products.length, 1);
  assert.deepEqual(r.dealers, DEALERS);
  assert.deepEqual(r.lineCodes, LINES);
  assert.equal(r.lastModified, 1000);
  assert.equal(await t.readProductFileIfChanged(h, 1000), null);
});

test("readProductFileIfChanged: 旧形式の配列でも読める", async () => {
  const r = plain(await t.readProductFileIfChanged(fakeFile(JSON.stringify([P("A-1")]), 5), null));
  assert.equal(r.products.length, 1);
  assert.deepEqual(r.dealers, []);
});

test("writeProductsToFile: extras を渡すと、書いた JSON に dealers と lineCodes が残る", async () => {
  const h = fakeFile("[]", 1);
  await t.writeProductsToFile(h, [P("B-2")], { dealers: DEALERS, lineCodes: LINES });
  const o = JSON.parse(h.writes[0]);
  assert.equal(o.products[0].code, "B-2");
  assert.deepEqual(o.dealers, DEALERS);
  assert.deepEqual(o.lineCodes, LINES);
});

test("writeProductsToFile: extras が無ければ、今まで通り配列だけを書く", async () => {
  const h = fakeFile("[]", 1);
  await t.writeProductsToFile(h, [P("B-2")]);
  assert.ok(Array.isArray(JSON.parse(h.writes[0])));
});
