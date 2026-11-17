// アプリが取引先一覧・ライン表を商品データ.json から使うこと、保存しても残すことのテスト（仮のデータ）
// 実行: node --test tests/product_file_extras.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs"), path = require("path"), vm = require("vm");

function loadApp() {
  const noop = () => {};
  const store = {};
  const el = { addEventListener: noop, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, createElement: () => ({ style: {}, classList: { add: noop, remove: noop, toggle: noop } }), body: { appendChild: noop } };
  const ctx = { document: el, indexedDB: {}, navigator: {}, console, setTimeout, clearTimeout, Blob: function () {}, URL: {}, requestAnimationFrame: noop,
    localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } } };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "js", "app.js"), "utf8") +
    ";this.__t={Store,defaultData,App,setProductFileWriter,applyProductFileData,dealerDatalistHtml,snapshotOf,parseProductFileText};", ctx);
  const t = ctx.__t;
  t.Store.data = t.defaultData();
  t.App.render = () => {};
  return t;
}
const P = (code) => ({ id: code, code, name: "テスト品", specialKg: 16, specialPrice: 1000, client: "甲社", costPerKg: 900, standardPrice: 0, note: "" });
const DEALERS = [["001", "ダミー商事株式会社"], ["002", "テスト<工業>株式会社"]];
const LINES = [{ code: "AB00-", name: "サンプルライン", newIndex: 0.8, minEnamel16: 20000, minMetallic16: null }];
const plain = (v) => JSON.parse(JSON.stringify(v));
const R = (extra) => Object.assign({ products: [P("A-1")], dealers: DEALERS, lineCodes: LINES, lastModified: 1 }, extra);

test("applyProductFileData: 商品と取引先が入るが、取引先は保存データ（Store.data）には入らない", () => {
  const t = loadApp();
  t.applyProductFileData(R());
  assert.equal(t.Store.data.products.length, 1);
  assert.deepEqual(plain(t.Store.dealers), DEALERS);
  assert.ok(!JSON.stringify(t.Store.data).includes("ダミー商事株式会社"));
});

test("applyProductFileData: 手元のライン表が空ならファイルのを使い、あるなら手元を残す", () => {
  const t = loadApp();
  t.Store.data.lineCodes = [];   // 手元が空の状態（初期値が空になるのは別のテストで確かめる）
  t.applyProductFileData(R());
  assert.deepEqual(plain(t.Store.data.lineCodes).map(({ id, ...rest }) => rest), LINES);   // id は読み込む時に付く
  const mine = [{ id: "m", code: "ZZ-", name: "手元", newIndex: 0.5 }];
  t.Store.data.lineCodes = mine;
  t.applyProductFileData(R());
  assert.deepEqual(plain(t.Store.data.lineCodes), mine);
});

test("applyProductFileData: ファイルのライン表に id が無くても、手元に入れる時に行ごとに一意の id を付ける（編集画面が id で行を見分ける）", () => {
  const t = loadApp();
  t.Store.data.lineCodes = [];
  t.applyProductFileData(R({ lineCodes: [{ code: "A-", name: "甲", newIndex: 0.7 }, { code: "B-", name: "乙", newIndex: 0.8 }, { id: "keep", code: "C-", name: "丙", newIndex: 0.9 }] }));
  const ids = plain(t.Store.data.lineCodes).map(l => l.id);
  assert.ok(ids.every(i => typeof i === "string" && i.length > 0));
  assert.equal(new Set(ids).size, 3);
  assert.equal(ids[2], "keep");
});

test("applyProductFileData: 旧形式のファイル（取引先・ライン表なし）でも落ちず、取引先は空", () => {
  const t = loadApp();
  t.applyProductFileData(R(plain(t.parseProductFileText(JSON.stringify([P("A-1")])))));
  assert.deepEqual(plain(t.Store.dealers), []);
});

test("dealerDatalistHtml: 取引先ごとに option を作り、label はコード付き、記号はエスケープする", () => {
  const t = loadApp();
  t.applyProductFileData(R());
  const html = t.dealerDatalistHtml();
  assert.equal((html.match(/<option /g) || []).length, 2);
  assert.match(html, /value="ダミー商事株式会社" label="001 - ダミー商事株式会社"/);
  assert.match(html, /テスト&lt;工業&gt;株式会社/);
});

test("dealerDatalistHtml: 取引先が無ければ空の文字", () => {
  assert.equal(loadApp().dealerDatalistHtml(), "");
});

test("snapshotOf: バックアップのスナップショットに取引先一覧は入らない", () => {
  const t = loadApp();
  t.applyProductFileData(R());
  assert.ok(!JSON.stringify(t.snapshotOf(t.Store.data)).includes("ダミー商事株式会社"));
});

test("更新するPCで商品を保存しても、ファイルの取引先・ライン表が消えない", async () => {
  const t = loadApp();
  t.setProductFileWriter(true);
  const h = { content: JSON.stringify({ version: 2, products: [P("A-1")], dealers: DEALERS, lineCodes: LINES }), lastModified: 1000, writes: [],
    async getFile() { return { lastModified: h.lastModified, text: async () => h.content }; },
    async createWritable() { return { write: async s => { h.writes.push(s); h.content = s; h.lastModified = 2000; }, close: async () => {} }; } };
  t.Store.productFileHandle = h; t.Store.productFileActive = true; t.Store.productFileLastModified = 1000;
  t.applyProductFileData(R());
  t.Store.data.products.push(P("NEW-1"));
  await t.Store.save();
  assert.equal(h.writes.length, 1);
  const o = JSON.parse(h.writes[0]);
  assert.deepEqual(o.products.map(p => p.code), ["A-1", "NEW-1"]);
  assert.deepEqual(o.dealers, DEALERS);
  assert.deepEqual(o.lineCodes, LINES);
});
