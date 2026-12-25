// 見積書編集の「↶ 元に戻す」ボタン：画面と touch のつなぎ込みのテスト（仮のデータ）
// 実行: node --test tests/undo_button.test.js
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
  vm.runInContext(SRC + ";this.__t={Store,defaultData,ViewEditor,App};this.__setToast=f=>{toast=f};", ctx);
  const t = ctx.__t;
  t.Store.data = t.defaultData();
  t.Store.save = () => {};
  t.App.render = () => {};
  t.toasts = [];
  t.document = el;
  try { ctx.__setToast(m => t.toasts.push(m)); } catch (e) { /* toast が const の時はそのまま */ }
  return t;
}

function addQuote(t, id, sealed) {
  const q = { id, number: "MT-TEST", date: "2026-12-16", customerCompany: "仮の会社", customerPerson: "", officeIndex: 0, theme: "",
    seals: [sealed ? { name: "検", dept: "", sealedAt: "2026-12-16T00:00:00.000Z" } : null, null, null],
    items: [{ code: "TEST-100", name: "仮の塗料", capacity: 16, unit: "Kg", unitPrice: 3000, note: "(国内缶)" },
            { code: "TEST-100", name: "仮の塗料", capacity: 4, unit: "Kg", unitPrice: 840, note: "(国内缶)" }],
    freightNotes: [], createdAt: "2026-12-16T00:00:00.000Z", updatedAt: "2026-12-16T00:00:00.000Z" };
  t.Store.data.quotes.push(q);
  return q;
}

function open(t, q) { t.App.editingQuoteId = q.id; return t.ViewEditor.render(); }
const undoBtn = html => (html.match(/<button[^>]*id="btn-undo"[^>]*>/) || [""])[0];

test("ボタンは「← 一覧に戻る」の右隣（印刷より前）で、文言は「↶ 元に戻す」", () => {
  const t = loadApp(); const q = addQuote(t, "q1");
  const html = open(t, q);
  const back = html.indexOf('id="btn-back"'), undo = html.indexOf('id="btn-undo"'), print = html.indexOf('id="btn-print-quote"');
  assert.ok(back >= 0 && undo > back && print > undo, "btn-undo の位置が違う");
  assert.match(html, /↶ 元に戻す/);
});

test("開いた直後は押せない／変えると押せる", () => {
  const t = loadApp(); const q = addQuote(t, "q1");
  assert.match(undoBtn(open(t, q)), /disabled/);
  q.items[0].unitPrice = 3200; t.ViewEditor.touch(q, "item:0:unitPrice");
  assert.doesNotMatch(undoBtn(open(t, q)), /disabled/);
});

test("検印済みは押せない", () => {
  const t = loadApp(); const q = addQuote(t, "q1", true);
  assert.match(undoBtn(open(t, q)), /disabled/);
});

test("touch と undo で戻る（1つ前に戻しました と出す）", () => {
  const t = loadApp(); const q = addQuote(t, "q1");
  open(t, q);
  q.items[0].unitPrice = 3200; t.ViewEditor.touch(q, "item:0:unitPrice");
  t.ViewEditor.undo(q);
  assert.equal(q.items[0].unitPrice, 3000);
  assert.ok(/toast\("1つ前に戻しました"\)/.test(SRC), "app.js に必要な書き方が無い");
});

test("開き直すと控えは消える", () => {
  const t = loadApp(); const q1 = addQuote(t, "q1"); const q2 = addQuote(t, "q2");
  open(t, q1);
  q1.items[0].unitPrice = 3200; t.ViewEditor.touch(q1);
  open(t, q2);
  open(t, q1);
  assert.equal(t.ViewEditor.undoHistory.canUndo(), false);
});

test("一覧に戻るボタンで控えを忘れる（同じ見積書を開き直しても戻れない）", () => {
  assert.ok(/btn-back"\)\.addEventListener\("click", \(\)=>\{\s*this\.undoHistory\.reset\(null\);/.test(SRC), "app.js に必要な書き方が無い");
});

test("打つたびに保存する欄は「どの欄か」の印を付けて touch する", () => {
  assert.ok(/this\.touch\(q, `item:\$\{i\}:\$\{f\}`\)/.test(SRC), "app.js に必要な書き方が無い");
  assert.ok(/this\.touch\(q, "field:" ?\+ ?key\)/.test(SRC), "app.js に必要な書き方が無い");
  assert.ok(/this\.touch\(q, "field:freightNotes"\)/.test(SRC), "app.js に必要な書き方が無い");
});

test("キャッシュ対策：app.js?v=20261221a 以降", () => {
  const v = (HTML.match(/js\/app\.js\?v=(\d{8}[a-z]?)/) || [])[1] || "";
  assert.ok(v >= "20261221a", "app.js の ?v= が古い：" + v);
});

test("左のメニューなどで一覧へ移ると控えが消え、開き直しても戻れない", () => {
  const t = loadApp(); const q = addQuote(t, "q1");
  open(t, q);
  q.items[0].unitPrice = 3200; t.ViewEditor.touch(q, "item:0:unitPrice");
  t.App.go("quotes");
  assert.equal(t.ViewEditor.undoHistory.canUndo(), false);
  assert.match(undoBtn(open(t, q)), /disabled/);
});

test("別のタブで見積書が変わって描き直したら控えが消える（相手の変更を消さない）", () => {
  const t = loadApp(); const q = addQuote(t, "q1");
  open(t, q);
  q.items[0].unitPrice = 3200; t.ViewEditor.touch(q, "item:0:unitPrice");
  const idx = t.Store.data.quotes.findIndex(x => x.id === "q1");
  const fromOther = JSON.parse(JSON.stringify(q)); fromOther.theme = "他のタブで入力";
  t.Store.data.quotes[idx] = fromOther;
  assert.match(undoBtn(open(t, fromOther)), /disabled/);
  assert.equal(t.ViewEditor.undoHistory.canUndo(), false);
});

test("検印済みの見積書では元に戻すは何もしない", () => {
  const t = loadApp(); const q = addQuote(t, "q1");
  open(t, q);
  q.items[0].unitPrice = 3200; t.ViewEditor.touch(q, "item:0:unitPrice");
  q.seals[0] = { name: "検", dept: "", sealedAt: "2026-12-16T00:00:00.000Z" };   // touch を通らずに検印が付いた場合
  t.ViewEditor.undo(q);
  assert.equal(q.items[0].unitPrice, 3200);
  assert.ok(q.seals[0]);
});

test("打っている間（描き直しの無い間）も、保存のたびにボタンが押せるようになる", () => {
  const t = loadApp(); const q = addQuote(t, "q1");
  open(t, q);
  const btn = { disabled: true };
  t.document.getElementById = id => (id === "btn-undo" ? btn : null);
  q.items[0].unitPrice = 3; t.ViewEditor.touch(q, "item:0:unitPrice");
  assert.equal(btn.disabled, false);
  t.ViewEditor.undoHistory.reset(q); t.ViewEditor.touch(q, "item:0:unitPrice");   // 変化なし → 押せない
  assert.equal(btn.disabled, true);
});

test("ボタンを押しても入力欄からカーソルを外さない（欄を離れた時の自動計算でクリックが消えないように）", () => {
  assert.ok(/undoBtn\.addEventListener\("mousedown", e=> e\.preventDefault\(\)\)/.test(SRC), "btn-undo の mousedown で preventDefault していない");
});
