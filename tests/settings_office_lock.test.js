// 設定画面：営業所（発行元）はロックの対象外にする（2026-11-02）のテスト（仮のデータ）
// 実行: node --test tests/settings_office_lock.test.js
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
    ";this.__t={Store,defaultData,ViewSettings};", ctx);
  const t = ctx.__t;
  t.Store.data = t.defaultData();
  t.ViewSettings.unlocked = false;
  return t;
}

// marker の位置が、isWrap に合う開始タグの <div> の中にあるか。<div> の入れ子を数えて判定する
function insideWrap(html, marker, isWrap) {
  const at = html.indexOf(marker);
  assert.ok(at >= 0, marker + " が画面にありません");
  const stack = [];
  const re = /<div\b[^>]*>|<\/div>/g;
  let m;
  while ((m = re.exec(html)) && m.index < at) {
    if (m[0] === "</div>") stack.pop();
    else stack.push(isWrap(m[0]));
  }
  return stack.includes(true);
}
// ロック中の囲い（<div class="settings-lock-wrap locked">）の中か
const insideLockedWrap = (html, marker) => insideWrap(html, marker, tag => /class="settings-lock-wrap locked"/.test(tag));
// キーボードでも操作できない囲い（settings-lock-wrap に inert 属性が付いた <div>）の中か
const insideInertWrap = (html, marker) => insideWrap(html, marker, tag => /class="settings-lock-wrap[^"]*"/.test(tag) && /\sinert[\s>]/.test(tag));

test("設定：ロック中でも、営業所（発行元）の欄・追加・保存はロックの囲いの外にある", () => {
  const html = loadApp().ViewSettings.render();
  assert.equal(insideLockedWrap(html, 'id="office-rows"'), false);
  assert.equal(insideLockedWrap(html, 'id="btn-add-office"'), false);
  assert.equal(insideLockedWrap(html, 'id="btn-save-offices"'), false);
});

test("設定：ロック中は、係数・検印氏名リスト・バックアップはこれまでどおりロックの囲いの中", () => {
  const html = loadApp().ViewSettings.render();
  assert.equal(insideLockedWrap(html, 'id="s-mfg"'), true);
  assert.equal(insideLockedWrap(html, 'id="btn-save-settings"'), true);
  assert.equal(insideLockedWrap(html, 'id="sealname-rows"'), true);
  assert.equal(insideLockedWrap(html, 'id="btn-backup-now"'), true);
});

test("設定：ロック中の案内に「営業所は除く」と書いてある", () => {
  const html = loadApp().ViewSettings.render();
  assert.match(html, /変更にはパスワードが必要です（営業所は除く）/);
});

test("設定：ロックを解除すると、囲いはロック状態にならない", () => {
  const t = loadApp();
  t.ViewSettings.unlocked = true;
  const html = t.ViewSettings.render();
  assert.doesNotMatch(html, /class="settings-lock-wrap locked"/);
});

// ロック中にキーボード（Tab・Enter）で書き換えられないようにする（2026-11-02）
test("設定：ロック中は、係数・検印氏名リスト・バックアップの囲いに inert が付き、キーボードでも操作できない", () => {
  const html = loadApp().ViewSettings.render();
  assert.equal(insideInertWrap(html, 'id="s-mfg"'), true);
  assert.equal(insideInertWrap(html, 'id="btn-save-settings"'), true);
  assert.equal(insideInertWrap(html, 'id="sealname-rows"'), true);
  assert.equal(insideInertWrap(html, 'id="btn-save-sealnames"'), true);
  assert.equal(insideInertWrap(html, 'id="btn-backup-now"'), true);
});

test("設定：ロック中でも、営業所（発行元）は inert の外にあり、キーボードで操作できる", () => {
  const html = loadApp().ViewSettings.render();
  // 囲い以外の <div>（営業所カード自体など）に inert が付いても見逃さないよう、inert の付いた <div> すべてを対象にする
  const insideAnyInert = marker => insideWrap(html, marker, tag => /\sinert[\s>]/.test(tag));
  assert.equal(insideAnyInert('id="office-rows"'), false);
  assert.equal(insideAnyInert('id="btn-add-office"'), false);
  assert.equal(insideAnyInert('id="btn-save-offices"'), false);
});

test("設定：ロックを解除すると、inert は付かない", () => {
  const t = loadApp();
  t.ViewSettings.unlocked = true;
  const html = t.ViewSettings.render();
  assert.doesNotMatch(html, /\sinert[\s>]/);
});
