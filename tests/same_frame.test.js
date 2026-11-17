// 同じ製品は見積書の枠を分けずに同じ枠で表示する／品番を入れ終えた時に品名が空なら登録の品名を入れる（2026-11-16 平井さんの依頼・デモ了承）のテスト（仮のデータ）
// 実行: node --test tests/same_frame.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs"), path = require("path"), vm = require("vm");

const SRC = fs.readFileSync(path.join(__dirname, "..", "js", "app.js"), "utf8");
function loadApp() {
  const noop = () => {};
  const el = { addEventListener: noop, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, createElement: () => ({ style: {}, classList: { add: noop, remove: noop, toggle: noop } }), body: { appendChild: noop } };
  const ctx = { document: el, indexedDB: {}, navigator: {}, console, setTimeout, clearTimeout, Blob: function () {}, URL: {}, requestAnimationFrame: noop, showDirectoryPicker: noop, addEventListener: noop,
    localStorage: { getItem: () => null, setItem: noop, removeItem: noop } };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(SRC + ";this.__t={renderQuoteSheetHTML,addQuoteWorksheet,defaultData,sameQuoteItem,registeredProductName,autoNameForItem};", ctx);
  return ctx.__t;
}
const t = loadApp();
const settings = t.defaultData().settings;

// 実際にあった見積書と同じ並び：4Kg の品番の最後に改行が付いている（品名は3行とも空）
const sampleQuote = () => ({
  number: "", date: "2026-11-16", customerCompany: "サンプル商事株式会社", customerPerson: "山田", officeIndex: 0, remarks: "", toning: "", toningEnabled: false, freightNotes: [], seals: [null, null, null],
  items: [
    { code: "Z-K695", name: "ﾊｲｳﾚｯｸｽP ｼﾝﾅｰ", capacity: 16, unit: "L", unitPrice: 14000, note: "(国内缶)" },
    { code: "Z-K695", name: "ﾊｲｳﾚｯｸｽP ｼﾝﾅｰ", capacity: 4, unit: "L", unitPrice: 5100, note: "(国内缶)" },
    { code: "Z-EC-H-630\n", name: "", capacity: 4, unit: "Kg", unitPrice: 17830, note: "(国内缶)" },
    { code: "Z-EC-H-630", name: "", capacity: 1.6, unit: "Kg", unitPrice: 8150, note: "(国内缶)" },
    { code: "Z-EC-H-630", name: "", capacity: 0.4, unit: "Kg", unitPrice: 3680, note: "(国内缶)" },
  ],
});

test("同じ品番・品名か：前後の空白・改行・CRLFは無視する", () => {
  assert.equal(t.sameQuoteItem({ code: "Z-EC-H-630\n", name: "" }, { code: "Z-EC-H-630", name: "" }), true);
  assert.equal(t.sameQuoteItem({ code: " Z-EC-H-630 ", name: "硬化剤\r\n" }, { code: "Z-EC-H-630", name: "硬化剤" }), true);
  assert.equal(t.sameQuoteItem({ code: "Z-EC-H-630", name: undefined }, { code: "Z-EC-H-630", name: "" }), true);
});

test("同じ品番・品名か：品番や品名が違えば別、品番の途中の改行は変えない", () => {
  assert.equal(t.sameQuoteItem({ code: "Z-EC-H-630", name: "" }, { code: "Z-EC-H-631", name: "" }), false);
  assert.equal(t.sameQuoteItem({ code: "Z-EC-H-630", name: "硬化剤" }, { code: "Z-EC-H-630", name: "シンナー" }), false);
  assert.equal(t.sameQuoteItem({ code: "SP26-10594\n(EC-P79-)", name: "a" }, { code: "SP26-10594\n(EC-P79-)", name: "a" }), true);
  assert.equal(t.sameQuoteItem({ code: "SP26-10594\n(EC-P79-)", name: "a" }, { code: "SP26-10594 (EC-P79-)", name: "a" }), false);
});

test("画面の見積書：品番の最後に改行があっても、同じ製品の3行が1つの枠になる", () => {
  const html = t.renderQuoteSheetHTML(sampleQuote(), settings);
  assert.equal((html.match(/<td class="col-code"/g) || []).length, 2, "品番の枠は Z-K695 と Z-EC-H-630 の2つだけ");
  assert.equal((html.match(/rowspan="3"/g) || []).length, 2, "Z-EC-H-630 の品番・品名の枠が3行分（品番と品名で2つ）");
  assert.equal((html.match(/rowspan="2"/g) || []).length, 2, "Z-K695 の枠は2行分");
});

test("画面の見積書：品番の前後の改行は表示しない（枠の上に空の行を出さない）", () => {
  const html = t.renderQuoteSheetHTML(sampleQuote(), settings);
  assert.match(html, /<td class="col-code" rowspan="3">Z-EC-H-630<\/td>/);
  assert.ok(!/Z-EC-H-630<br>/.test(html), "品番の後ろに <br> を付けない");
});

test("画面の見積書：品番の途中の改行は今までどおり表示する", () => {
  const q = sampleQuote(); q.items = [{ code: "SP26-10594\n(EC-P79-)", name: "ﾌﾟﾛｼｵﾝ", capacity: 16, unit: "Kg", unitPrice: 26600, note: "" }];
  assert.match(t.renderQuoteSheetHTML(q, settings), /SP26-10594<br>\(EC-P79-\)/);
});

test("画面の見積書：間に別の品目が挟まっている時は、今までどおり続いている行だけまとめる", () => {
  const q = sampleQuote(); q.items = [q.items[2], q.items[0], q.items[3]];
  const html = t.renderQuoteSheetHTML(q, settings);
  assert.equal((html.match(/<td class="col-code"/g) || []).length, 3, "続いていない行は別の枠のまま");
});

// Excel 出力：仮のワークブックに、結合したセルと入れた値を記録させる
function fakeWorkbook() {
  const merges = [], cells = {};
  const wsTarget = {
    getCell(r, c) { const k = r + "," + c; return cells[k] || (cells[k] = {}); },
    mergeCells(r1, c1, r2, c2) { merges.push({ r1, c1, r2, c2 }); },
  };
  const ws = new Proxy(wsTarget, { get(o, k) { if (k in o) return o[k]; return () => new Proxy({}, { get: () => () => {}, set: () => true }); }, set(o, k, v) { o[k] = v; return true; } });
  const wb = { addWorksheet() { return ws; }, addImage() { return 1; } };
  return { wb, merges, cells };
}

test("Excel 出力：品番の最後に改行があっても、同じ製品の3行を1つに結合し、品番は改行なしで入れる", () => {
  const f = fakeWorkbook();
  t.addQuoteWorksheet(f.wb, sampleQuote(), settings);
  const codeMerges = f.merges.filter(m => m.c1 === 1 && m.c2 === 1);
  assert.equal(codeMerges.length, 2, "品番の結合は Z-K695（2行）と Z-EC-H-630（3行）の2つ");
  assert.deepEqual(codeMerges.map(m => m.r2 - m.r1 + 1).sort(), [2, 3]);
  const vals = Object.entries(f.cells).filter(([k]) => k.endsWith(",1")).map(([, c]) => c.value).filter(v => typeof v === "string" && v.includes("Z-EC-H-630"));
  assert.deepEqual(vals, ["Z-EC-H-630"], "品番のセルは1つだけで、前後の改行が無い");
});

// 品名の自動入力
const products = [
  { code: "Z-EC-H-630", name: "", specialKg: 4 },
  { code: "Z-EC-H-630", name: "硬化剤/Hardener", specialKg: 1.6 },
  { code: "Z-EC-H-630", name: "別の名前", specialKg: 0.4 },
  { code: "Z-K695", name: "ﾊｲｳﾚｯｸｽP ｼﾝﾅｰ", specialKg: 16 },
];

test("登録の品名：品番の前後の空白・改行は無視し、品名が空の登録は飛ばして最初の品名を返す", () => {
  assert.equal(t.registeredProductName("Z-EC-H-630\n", products), "硬化剤/Hardener");
  assert.equal(t.registeredProductName("  Z-K695 ", products), "ﾊｲｳﾚｯｸｽP ｼﾝﾅｰ");
  assert.equal(t.registeredProductName("NOPE-1", products), "");
  assert.equal(t.registeredProductName("", products), "");
  assert.equal(t.registeredProductName("Z-EC-H-630", null), "");
});

test("品名の自動入力：品名が空の行に、登録の品名が入る（ライン名の決まりは今までどおり）", () => {
  const it = { code: "Z-EC-H-630\n", name: "" };
  const q = { items: [it] };
  assert.equal(t.autoNameForItem(q, it, products, []), "硬化剤/Hardener");
});

test("品名の自動入力：同じ品番の別の行に品名があれば、その品名に合わせる", () => {
  const a = { code: "Z-EC-H-630", name: "硬化剤（ライン名つき）" }, b = { code: "Z-EC-H-630", name: "" };
  assert.equal(t.autoNameForItem({ items: [a, b] }, b, products, []), "硬化剤（ライン名つき）");
});

test("品名の自動入力：自分自身の空の品名は拾わない／登録が無い品番は空のまま", () => {
  const it = { code: "NOPE-1", name: "" };
  assert.equal(t.autoNameForItem({ items: [it] }, it, products, []), "");
});

test("編集画面：品番を入れ終えた時の品名の自動入力は autoNameForItem を使う", () => {
  assert.match(SRC, /autoNameForItem\(q, it, Store\.data\.products\)/);
  assert.ok(!/const nm = lineNamePrefixed\(it\.code, ""\);/.test(SRC), "登録の品名を見ない旧い書き方は残さない");
});
