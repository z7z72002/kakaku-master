// アプリの名前「特価マスタ＆見積作成アプリ」（2026-12-24 に「見積書作成アプリ」から変更）のテスト
// 実行: node --test tests/app_name.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs"), path = require("path");

const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const NAME = "特価マスタ＆見積作成アプリ";

test("ブラウザのタブの題名が新しい名前", () => {
  assert.equal(html.match(/<title>([^<]*)<\/title>/)[1], `${NAME}｜武蔵塗料`);
});

test("左上の（隠してある）見出しも新しい名前", () => {
  assert.equal(html.match(/<div class="brand-title">([^<]*)<\/div>/)[1], NAME);
});

test("古い名前「見積書作成アプリ」は画面に残っていない", () => {
  assert.ok(!html.includes("見積書作成アプリ"));
});
