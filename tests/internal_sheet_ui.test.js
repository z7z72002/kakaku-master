// 社内用の見積シート出力：画面のボタン・見本は読むだけ・ファイル名・原価の渡し方のテスト（仮のデータ）
// 実行: node --test tests/internal_sheet_ui.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs"), path = require("path"), vm = require("vm");

const ROOT = path.join(__dirname, "..");
const SRC = fs.readFileSync(path.join(ROOT, "js", "app.js"), "utf8");
const HTML = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");

function loadApp() {
  const noop = () => {};
  const el = { addEventListener: noop, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, createElement: () => ({ style: {} }), body: { appendChild: noop } };
  const ctx = { document: el, localStorage: { getItem: () => null, setItem: noop }, indexedDB: {}, navigator: {}, console, setTimeout, clearTimeout, Blob: function () {}, URL: {} };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(SRC + ";this.__t={Store,defaultData,ViewEditor,internalSheetFileName,internalSheetDeps};", ctx);
  const t = ctx.__t;
  t.Store.data = t.defaultData();
  return t;
}

test("Excel出力タブのボタンは「社内用の見積シート出力」だけ。見積書＋新試算表のボタンは無い", () => {
  const t = loadApp();
  const html = t.ViewEditor.excelPanelHtml({ seals: [null, null, null], items: [] });
  assert.match(html, /data-act="internal-sheet-export"/);
  assert.match(html, /社内用の見積シートを出力/);
  assert.match(html, /data-act="internal-sheet-template"/);
  assert.doesNotMatch(html, /excel-quote-trial/);
  assert.doesNotMatch(SRC, /excel-quote-trial/);
  assert.doesNotMatch(html, /検印/);   // 検印は Excel に押さない（注意書きも出さない）
});

test("ExcelJS を読み込まない（exportQuoteExcel・addTrialWorksheet・lib/exceljs が無い）", () => {
  assert.doesNotMatch(SRC, /exportQuoteExcel|addTrialWorksheet|addQuoteWorksheet|loadExcelJS|exceljs/i);
  assert.doesNotMatch(HTML, /exceljs/i);
  assert.equal(fs.existsSync(path.join(ROOT, "lib", "exceljs.min.js")), false);
});

test("見本は読むだけ：showOpenFilePicker に .xlsx、許可は read、createWritable を使わない", () => {
  const start = SRC.indexOf("/* ---------- 社内用の見積シート出力");
  assert.ok(start >= 0, "社内用の見積シート出力のまとまりが無い");
  const end = SRC.indexOf("/* ====", start);
  const block = SRC.slice(start, end > 0 ? end : undefined);
  assert.match(block, /showOpenFilePicker\(/);
  assert.match(block, /\.xlsx/);
  assert.match(block, /mode:\s*"read"/);
  assert.doesNotMatch(block, /mode:\s*"readwrite"|createWritable|showSaveFilePicker/);
  assert.match(block, /"internalSheetTemplate"/);
  assert.match(block, /decryptProtectedXlsx/);
  assert.match(block, /planInternalSheet\(/);
  assert.match(block, /fillInternalTemplate\(/);
});

test("ファイル名：20261216_サンプル塗料株式会社_EC-TEST-0001_社内用見積シート.xlsx", () => {
  const t = loadApp();
  assert.equal(t.internalSheetFileName({ date: "2026-12-16", customerCompany: "サンプル塗料株式会社", items: [{ code: "EC-TEST-0001\n" }] }),
    "20261216_サンプル塗料株式会社_EC-TEST-0001_社内用見積シート.xlsx");
  assert.equal(t.internalSheetFileName({ date: "2026-12-16", customerCompany: "ｻﾝﾌﾟﾙ/塗料:株式会社", items: [{ code: "EC-TEST*0002" }] }),
    "20261216_ｻﾝﾌﾟﾙ_塗料_株式会社_EC-TEST_0002_社内用見積シート.xlsx");
});

test("planInternalSheet に渡す costFor は原価リスト、無ければ manualCostPerKg", () => {
  const t = loadApp();
  t.Store.data.products = [{ code: "EC-TEST-0001", name: "テスト", costPerKg: 800 }];
  t.Store.data.lineCodes = [{ id: "g", code: "EC-TEST-", name: "テスト", newIndex: 0.85 }];
  const q = { items: [
    { code: "EC-TEST-0001", capacity: 16, manualCostPerKg: 999 },
    { code: "SP-TEST-0002", capacity: 16, manualCostPerKg: "650" },
    { code: "SP-NONE-0003", capacity: 16 },
  ] };
  const d = t.internalSheetDeps(q);
  assert.equal(d.costFor("EC-TEST-0001"), 800);
  assert.equal(d.costFor("SP-TEST-0002"), 650);
  assert.equal(d.costFor("SP-NONE-0003"), 0);
  assert.equal(d.standardIndexFor("EC-TEST-0001"), 0.85);
  assert.equal(d.standardIndexFor("SP-NONE-0003"), null);
  assert.equal(d.settings, t.Store.data.settings);
  assert.equal(d.priceAt(800, 0.85, 16) > 0, true);
});

test("出力ボタンの流れ（exportInternalSheet）：見本を読み、書き込んだ xlsx をダウンロードする", async () => {
  const { XLSX, miniTemplate, part } = require("./helpers/mini_template.js");
  const noop = () => {};
  const el = { addEventListener: noop, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, createElement: () => ({ style: {} }), body: { appendChild: noop } };
  const ctx = { document: el, localStorage: { getItem: () => null, setItem: noop }, indexedDB: {}, navigator: {}, console, setTimeout, clearTimeout, Blob: function () {}, URL: {},
    XLSX, TextEncoder, TextDecoder, Uint8Array };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "js", "internal_sheet.js"), "utf8"), ctx);
  vm.runInContext(SRC + ";this.__t={Store,defaultData};", ctx);
  ctx.__t.Store.data = ctx.__t.defaultData();
  ctx.__t.Store.data.products = [{ code: "EC-TEST-0001", costPerKg: 800 }];
  const saved = [];
  ctx.loadTemplateHandle = async () => ({ name: "見本.xlsx" });
  ctx.readTemplateBytes = async () => miniTemplate();
  ctx.downloadFile = (name, bytes) => saved.push({ name, bytes });
  const q = { date: "2026-12-16", customerCompany: "サンプル塗料株式会社", customerPerson: "山田", theme: "", trialSheetNote: "",
    items: [{ code: "EC-TEST-0001", name: "テスト", capacity: 16, unit: "Kg", unitPrice: 30620 }] };
  const name = await vm.runInContext("exportInternalSheet", ctx)(q);
  assert.equal(name, "20261216_サンプル塗料株式会社_EC-TEST-0001_社内用見積シート.xlsx");
  assert.equal(saved.length, 1);
  assert.match(part(saved[0].bytes, "xl/worksheets/sheet2.xml"), /<c r="P7"[^>]*><v>30620<\/v><\/c>/);
});
