// 検印の画像（sealPngDataUrl）は、メール自動確認（auto-quote-reply の office_pdf.ps1）が app.js から
// formatDateDots と一緒に取り出して使う（社内メールの添付を PDF にして検印を押す）。消すと向こうが動かなくなる（2026-12-21）。
// 実行: node --test tests/seal_png_shared.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs"), path = require("path"), vm = require("vm");

const SRC = fs.readFileSync(path.join(__dirname, "..", "js", "app.js"), "utf8");

// office_pdf.ps1 の Get-JsFunctionSource と同じ取り出し方（"function 名前(" から波括弧の対応で）
function extract(name) {
  const i = SRC.indexOf("function " + name + "(");
  assert.ok(i >= 0, `app.js に ${name} がありません（メール自動確認が使っています）`);
  let depth = 0;
  for (let k = SRC.indexOf("{", i); k < SRC.length; k++) {
    if (SRC[k] === "{") depth++;
    else if (SRC[k] === "}" && --depth === 0) return SRC.slice(i, k + 1);
  }
  assert.fail(name + " の終わりが見つかりません");
}

test("メール自動確認と同じ取り出し方で、検印の画像が作れる（部署・日付・氏名の3段）", () => {
  const texts = [];
  const g = { fillRect() {}, beginPath() {}, arc() {}, stroke() {}, moveTo() {}, lineTo() {}, fillText: (t) => texts.push(t) };
  const ctx = { document: { createElement: () => ({ getContext: () => g, toDataURL: () => "data:image/png;base64,QUJD" }) } };
  vm.createContext(ctx);
  vm.runInContext(extract("formatDateDots") + "\n" + extract("sealPngDataUrl") +
    "\nthis.r = sealPngDataUrl({ name: '平井', dept: '営業', sealedAt: '2026-12-21T09:00:00+09:00' }, 320);", ctx);
  assert.equal(ctx.r, "data:image/png;base64,QUJD");
  assert.deepEqual(texts, ["営業", "2026.12.21", "平井"]);
});
