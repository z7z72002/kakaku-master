// 見積書を複製した時は、見積依頼ID（shisanRequestId）を引き継がない（2026-12-10・仮のデータ）。
// 引き継ぐと、別の見積書の添付ボタンで元の案件の登録依頼の下書きが作られてしまうため。
// 実行: node --test tests/shisan_request_id.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs"), path = require("path");
const SRC = fs.readFileSync(path.join(__dirname, "..", "js", "app.js"), "utf8");

test("複製：返信下書きのつながりと同じく、見積依頼IDも消す", () => {
  const i = SRC.indexOf("delete copy.replyDraft;");
  assert.ok(i > 0, "複製の処理が見つかる");
  const around = SRC.slice(i, i + 200);
  assert.ok(around.includes("delete copy.shisanRequestId;"), "delete copy.shisanRequestId がある");
});
