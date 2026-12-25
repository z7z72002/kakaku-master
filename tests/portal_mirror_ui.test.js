// ポータルの写し：特価マスタの画面の表示と、特価マスタで更新した後のつなぎ込みのテスト（仮のデータ・2026-12-25）
// 実行: node --test tests/portal_mirror_ui.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs"), path = require("path"), vm = require("vm");

const SRC = fs.readFileSync(path.join(__dirname, "..", "js", "app.js"), "utf8");
function loadApp(writer) {
  const noop = () => {};
  const el = { addEventListener: noop, removeEventListener: noop, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, createElement: () => ({ style: {} }), body: { appendChild: noop } };
  const ls = { getItem: k => (writer && k === "mitsumoriApp_productFileWriter") ? "1" : null, setItem: noop, removeItem: noop };
  // showDirectoryPicker を入れて、フォルダ機能が使えるブラウザ（Edge）と同じ表示にする
  const ctx = { document: el, localStorage: ls, indexedDB: {}, navigator: {}, console, setTimeout, clearTimeout, Blob: function () {}, URL: {}, showDirectoryPicker: noop };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(SRC + ";this.__t={Store,defaultData,ViewProducts,App};this.__setToast=f=>{toast=f};", ctx);
  const t = ctx.__t;
  t.Store.data = t.defaultData();
  t.realSave = t.Store.save;
  t.Store.save = async () => {};
  t.toasts = [];
  try { ctx.__setToast((m, err) => t.toasts.push({ m, err: !!err })); } catch (e) {}
  t.Store.productFileActive = true;
  t.Store.productFileHandle = { name: "商品データ.json" };
  return t;
}
function fnBody(name) {
  const i = SRC.indexOf(name);
  assert.ok(i >= 0, name + " が見つからない");
  return SRC.slice(i, i + 3500);
}

test("更新するPC・未設定：「ポータルの写し：未設定」と【ポータルの写しを選ぶ】", () => {
  const html = loadApp(true).ViewProducts.render();
  assert.match(html, /ポータルの写し：未設定/);
  assert.match(html, /id="btn-portal-mirror-set"[^>]*>ポータルの写しを選ぶ</);
  assert.doesNotMatch(html, /btn-portal-mirror-run/);
});

test("更新するPC・設定済み：ファイル名・最終書き込み・件数と、変更・今すぐ書く・解除", () => {
  const t = loadApp(true);
  t.ViewProducts.portalFileHandle = { name: "商品データ.json" };
  t.ViewProducts.portalBackupHandle = { name: "ポータル商品データ" };
  t.Store.data.portalMirror = { name: "商品データ.json", writtenAt: "2026-12-25T00:10:00.000Z", count: 1200 };
  const html = t.ViewProducts.render();
  assert.match(html, /ポータルの写し：「<strong>商品データ\.json<\/strong>」/);
  assert.match(html, /最終書き込み：[^（]*（1,200件）/);
  assert.match(html, /バックアップ「<strong>ポータル商品データ<\/strong>」/);
  assert.match(html, /id="btn-portal-mirror-set"[^>]*>ポータルの写しを変更</);
  assert.match(html, /id="btn-portal-mirror-run"[^>]*>ポータルの写しを今すぐ書く</);
  assert.match(html, /id="btn-portal-mirror-clear"[^>]*>ポータルの写しを解除</);
});

test("読むだけの PC：ポータルの写しの行もボタンも出さない", () => {
  const html = loadApp(false).ViewProducts.render();
  assert.doesNotMatch(html, /ポータルの写し/);
  assert.doesNotMatch(html, /btn-portal-mirror/);
});

test("特価マスタの自動更新：商品データを保存した後に、ポータルの写しを（許可を求めずに）書く", () => {
  const b = fnBody("async runMasterSync(opts)");
  const save = b.indexOf("const saveResult = await Store.save();");
  const mirror = b.indexOf("if(saveResult === \"written\") await this.runPortalMirror({ silent: true })");
  assert.ok(save >= 0 && mirror > save, "保存してファイルに書けた時だけ runPortalMirror({ silent: true }) を呼ぶ形になっていない（最終レビュー I2）");
});

test("取込みの確認画面：特価マスタからの時だけ、置き換え・反映の後にポータルの写しを書く", () => {
  const b = fnBody("#im-replace");
  const rep = b.slice(0, b.indexOf("#im-merge"));
  const mer = b.slice(b.indexOf("#im-merge"), b.indexOf("#im-merge") + 700);
  for (const part of [rep, mer]) {
    assert.match(part, /saved\.then\(r=>\{ if\(opts && opts\.fromMaster && r === "written"\) App\.runPortalMirror\(\{ silent: true \}\)/);
  }
});

test("自動（silent）：許可が無ければ許可を求めず、書かずに知らせる", async () => {
  const t = loadApp(true);
  let asked = 0, written = 0;
  const h = name => ({ name, kind: "file", queryPermission: async () => "prompt", requestPermission: async () => { asked++; return "granted"; },
    getFile: async () => ({ text: async () => "元" }), createWritable: async () => { written++; return { write: async () => {}, close: async () => {} }; },
    getFileHandle: async () => h("b"), values: async function* () {}, removeEntry: async () => {} });
  t.ViewProducts.portalFileHandle = h("商品データ.json");
  t.ViewProducts.portalBackupHandle = h("ポータル商品データ");
  t.Store.data.products = Array.from({ length: 1000 }, (_, i) => ({ code: "T-" + i }));
  await t.App.runPortalMirror({ silent: true });
  assert.equal(asked, 0, "requestPermission を呼んだ");
  assert.equal(written, 0, "書いた");
  assert.ok(t.toasts.some(x => x.err && /ポータルの写しを更新できませんでした/.test(x.m)), "赤いお知らせが無い");
});

test("自動（silent）：許可があれば書いて、最終書き込みを残す", async () => {
  const t = loadApp(true);
  const files = {};
  const h = name => ({ name, kind: "file", queryPermission: async () => "granted", requestPermission: async () => "granted",
    getFile: async () => ({ text: async () => files[name] || "元" }),
    createWritable: async () => { let s = ""; return { write: async x => { s += x; }, close: async () => { files[name] = s; } }; },
    getFileHandle: async n => h(n), values: async function* () {}, removeEntry: async () => {} });
  t.ViewProducts.portalFileHandle = h("商品データ.json");
  t.ViewProducts.portalBackupHandle = h("ポータル商品データ");
  t.Store.data.products = Array.from({ length: 1000 }, (_, i) => ({ code: "T-" + i }));
  await t.App.runPortalMirror({ silent: true });
  assert.match(files["商品データ.json"], /T-999/);
  assert.equal(t.Store.data.portalMirror.count, 1000);
  assert.equal(t.Store.data.portalMirror.name, "商品データ.json");
  assert.ok(t.toasts.some(x => !x.err && /ポータルの写し（商品データ\.json）も更新しました/.test(x.m)));
});

test("読むだけの PC・未設定：何もしない", async () => {
  const t = loadApp(false);
  await t.App.runPortalMirror({ silent: true });
  const t2 = loadApp(true);
  await t2.App.runPortalMirror({ silent: true });
  assert.equal(t.toasts.length + t2.toasts.length, 0);
});
test("起動時に、選んだポータルの写しとバックアップ先を読み込む（許可は求めない）", () => {
  const b = fnBody("  init(");
  assert.match(b, /loadHandle\(PORTAL_MIRROR_FILE_KEY\)/);
  assert.match(b, /loadHandle\(PORTAL_MIRROR_BACKUP_KEY\)/);
});

// Store.save の結果（最終レビュー I2）：ファイルに書けた・ほかの所の更新を読み直した・書けなかった を返す
function saveApp(fileOpts) {
  const t = loadApp(true);
  t.Store.save = t.realSave;   // 本物の save を使う（loadApp の差し替えを戻す）
  t.App.render = () => {};   // 画面の描き直しはテストでは行わない
  const file = { name: "商品データ.json", lastModified: 5, text: "[]",
    async getFile() { return { lastModified: file.lastModified, text: async () => file.text }; },
    async createWritable() { if (fileOpts && fileOpts.fail) throw new Error("書けません"); return { write: async s => { file.text = s; }, close: async () => { file.lastModified++; } }; } };
  t.Store.productFileHandle = file;
  t.Store.productFileLastModified = (fileOpts && fileOpts.changed) ? 1 : 5;
  t.Store.data.products = [{ code: "T-1" }];
  return t;
}
test("Store.save：ファイルに書けたら \"written\"", async () => {
  assert.equal(await saveApp().Store.save(), "written");
});
test("Store.save：ほかの所で更新されていて読み直したら \"reloaded\"", async () => {
  assert.equal(await saveApp({ changed: true }).Store.save(), "reloaded");
});
test("Store.save：書けなかったら \"failed\"", async () => {
  assert.equal(await saveApp({ fail: true }).Store.save(), "failed");
});
test("【ポータルの写しを選ぶ】・書く前：選び方を確かめてから使う（最終レビュー I1・M1）", () => {
  assert.match(fnBody("btn-portal-mirror-set\");"), /await checkPortalMirrorTargets\(fh, dir, Store\.productFileHandle\)/);
  assert.match(fnBody("async runPortalMirror(opts)"), /await checkPortalMirrorTargets\(fh, dir, Store\.productFileHandle\)/);
});
