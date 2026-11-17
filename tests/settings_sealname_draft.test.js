// 設定画面：検印 氏名リストを「保存前の下書き」にする（2026-11-04 平井さんの指示）のテスト（仮のデータ）
// 氏名の入力・追加・削除は下書き（ViewSettings.sealDraft）だけを変え、「氏名リストを保存」で初めて Store に入る。
// 「ロックする」や設定画面から離れた時は、保存していない下書きを捨てる。
// 実行: node --test tests/settings_sealname_draft.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs"), path = require("path"), vm = require("vm");

function loadApp() {
  const noop = () => {};
  const root = { innerHTML: "" };
  const el = { addEventListener: noop, querySelector: () => null, querySelectorAll: () => [], getElementById: id => (id === "view-root" ? root : null), createElement: () => ({ style: {} }), body: { appendChild: noop } };
  const ctx = { document: el, localStorage: { getItem: () => null, setItem: noop }, indexedDB: {}, navigator: {}, console, setTimeout, clearTimeout, Blob: function () {}, URL: {} };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "js", "app.js"), "utf8") +
    ";this.__t={Store,defaultData,ViewSettings,App};", ctx);
  const t = ctx.__t;
  t.Store.data = t.defaultData();
  t.Store.data.settings.sealNames = ["平井", "山田"];
  t.saved = [];   // Store.save() が呼ばれた時点の sealNames を記録する（localStorage には書かない）
  t.Store.save = () => { t.saved.push(JSON.parse(JSON.stringify(t.Store.data.settings.sealNames))); };
  t.ViewSettings.unlocked = true;
  t.ViewSettings.sealDraft = null;
  return t;
}

// 氏名欄（data-f="sealname"）の value を順に取り出す
function renderedNames(html) {
  return [...html.matchAll(/data-f="sealname"[^>]*value="([^"]*)"/g)].map(m => m[1]);
}

test("氏名の入力（change）をしても、Store の sealNames は変わらない", () => {
  const t = loadApp();
  t.ViewSettings.setSealDraftName(0, " 佐藤 ");
  assert.deepEqual(t.Store.data.settings.sealNames, ["平井", "山田"]);
  assert.deepEqual(t.ViewSettings.sealDraft, ["佐藤", "山田"]);
  assert.equal(t.saved.length, 0);
});

test("入力後に「ロックする」と下書きが捨てられ、その後に Store.save() が走っても sealNames は元のまま", () => {
  const t = loadApp();
  t.ViewSettings.setSealDraftName(0, "佐藤");
  t.ViewSettings.relock();
  assert.equal(t.ViewSettings.sealDraft, null);
  assert.equal(t.ViewSettings.unlocked, false);
  t.Store.save();   // 営業所情報を保存 など
  assert.deepEqual(t.saved.at(-1), ["平井", "山田"]);
});

test("「ロックする」：下書きがあった時は取り消しを知らせる1つのトースト、無い時は従来のトースト", () => {
  const t = loadApp();
  assert.equal(t.ViewSettings.relock(), "設定をロックしました");
  t.ViewSettings.setSealDraftName(0, "佐藤");
  assert.equal(t.ViewSettings.relock(), "設定をロックしました。保存していない氏名リストの変更を取り消しました");
});

test("入力後に「氏名リストを保存」すると、sealNames が入力どおりになり保存される", () => {
  const t = loadApp();
  t.ViewSettings.setSealDraftName(1, "鈴木");
  t.ViewSettings.saveSealNames();
  assert.deepEqual(t.Store.data.settings.sealNames, ["平井", "鈴木"]);
  assert.deepEqual(t.saved.at(-1), ["平井", "鈴木"]);
  assert.equal(t.ViewSettings.sealDraft, null);
});

test("下書きが無い時の「氏名リストを保存」は Store の値を整理して保存する（空は除く・0件なら [\"\"]）", () => {
  const t = loadApp();
  t.Store.data.settings.sealNames = [" ", ""];
  t.ViewSettings.saveSealNames();
  assert.deepEqual(JSON.parse(JSON.stringify(t.Store.data.settings.sealNames)), [""]);   // vm の配列は別 realm なので JSON で写して比べる
  assert.equal(t.saved.length, 1);
});

test("追加・削除は下書きだけを変え、Store には反映されず保存もされない", () => {
  const t = loadApp();
  t.ViewSettings.addSealDraft();
  assert.deepEqual(t.ViewSettings.sealDraft, ["平井", "山田", ""]);
  t.ViewSettings.deleteSealDraft(0);
  assert.deepEqual(t.ViewSettings.sealDraft, ["山田", ""]);
  assert.deepEqual(t.Store.data.settings.sealNames, ["平井", "山田"]);
  assert.equal(t.saved.length, 0);
});

test("追加・削除の後に「氏名リストを保存」すると反映される（空は除かれる）", () => {
  const t = loadApp();
  t.ViewSettings.addSealDraft();
  t.ViewSettings.deleteSealDraft(0);
  t.ViewSettings.saveSealNames();
  assert.deepEqual(t.Store.data.settings.sealNames, ["山田"]);
  assert.deepEqual(t.saved.at(-1), ["山田"]);
});

test("下書きがある時、render の氏名欄は下書きの値を表示する", () => {
  const t = loadApp();
  assert.deepEqual(renderedNames(t.ViewSettings.render()), ["平井", "山田"]);
  t.ViewSettings.setSealDraftName(0, "佐藤");
  assert.deepEqual(renderedNames(t.ViewSettings.render()), ["佐藤", "山田"]);
});

test("下書きが空配列でも、氏名欄は空の1行を表示する（従来の扱い）", () => {
  const t = loadApp();
  t.ViewSettings.sealDraft = [];
  assert.deepEqual(renderedNames(t.ViewSettings.render()), [""]);
});

test("設定画面から離れて別の画面を描くと、下書きが捨てられる", () => {
  const t = loadApp();
  t.App.view = "settings";
  t.ViewSettings.setSealDraftName(0, "佐藤");
  t.App.view = "quotes";
  try { t.App.render(); } catch (e) { /* 画面の描画そのものは対象外（DOM が無いため） */ }
  assert.equal(t.ViewSettings.sealDraft, null);
  assert.deepEqual(t.Store.data.settings.sealNames, ["平井", "山田"]);
});

test("設定画面を描き直しても、下書きは残る", () => {
  const t = loadApp();
  t.App.view = "settings";
  t.ViewSettings.setSealDraftName(0, "佐藤");
  try { t.App.render(); } catch (e) { /* bind は DOM が無いため途中で止まってよい */ }
  assert.deepEqual(t.ViewSettings.sealDraft, ["佐藤", "山田"]);
});
