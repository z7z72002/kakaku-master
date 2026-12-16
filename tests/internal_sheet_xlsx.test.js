// 社内用の見積シート：見本の xlsx の決まったセル・塗り・隠す行列・枠だけを書き換える（2026-12-16・仮のデータ）
// 実行: node --test tests/internal_sheet_xlsx.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const m = require("../js/internal_sheet.js");
const { XLSX, miniTemplate, part, partBytes } = require("./helpers/mini_template.js");

const basePlan = () => ({
  trialCells: { A4: "サンプル塗料株式会社", D4: "山田様", A7: "EC-TEST-0001", B7: "ﾃｽﾄ & <ｼﾙﾊﾞｰ>", D7: 800, F7: 16, P7: 30620, I6: 0.75, O6: null, A13: null },
  quoteCells: { J4: 46372 },
  yellow: ["F7", "M7"],
  hiddenTrialCols: [14, 15],
  hiddenQuoteRows: [21, 22, 47],
  shownQuoteRows: [20, 23],
  boxText: "【標準指数】\nEC-TEST-0001：標準指数 0.85\n\n【備考】\n受注残あり",
  boxTopRow: 12
});
function run(plan, opt){
  const r = m.fillInternalTemplate(miniTemplate(opt), plan || basePlan(), XLSX);
  return r;
}
const cell = (xml, a) => { const x = xml.match(new RegExp(`<c r="${a}"(?:[^>]*/>|[^>]*>[\\s\\S]*?</c>)`)); return x ? x[0] : null; };

test("文字は inlineStr（エスケープ）、数値は <v>。書式 s は残す", () => {
  const r = run(); assert.ok(r.ok, r.message);
  const x = part(r.bytes, "xl/worksheets/sheet2.xml");
  assert.equal(cell(x, "A7"), '<c r="A7" s="1" t="inlineStr"><is><t xml:space="preserve">EC-TEST-0001</t></is></c>');
  assert.match(cell(x, "B7"), /ﾃｽﾄ &amp; &lt;ｼﾙﾊﾞｰ&gt;/);
  assert.equal(cell(x, "D7"), '<c r="D7" s="1"><v>800</v></c>');
  assert.equal(cell(x, "I6"), '<c r="I6" s="1"><v>0.75</v></c>');
});
test("無いセル・無い行は、列・行の順を守って足す", () => {
  const x = part(run().bytes, "xl/worksheets/sheet2.xml");
  const row7 = x.match(/<row r="7"[^>]*>([\s\S]*?)<\/row>/)[1];
  const order = [...row7.matchAll(/<c r="([A-Z]+)7"/g)].map(m => m[1]);
  assert.deepEqual(order, ["A", "B", "D", "F", "H", "I", "J", "M", "O", "P"]);
  const q = part(run().bytes, "xl/worksheets/sheet1.xml");
  assert.match(q, /<row r="4"[^>]*><c r="A4" s="1"\/><c r="J4"><v>46372<\/v><\/c><\/row>/);
});
test("null のセルは値と式を消す（書式 s は残す）", () => {
  const x = part(run().bytes, "xl/worksheets/sheet2.xml");
  assert.equal(cell(x, "O6"), '<c r="O6" s="1"/>');
  assert.equal(cell(x, "A13"), '<c r="A13" s="1"/>');
});
test("指数ごとの価格の行を丸ごと null にすれば共有数式ごと消える", () => {
  const p = basePlan(); for(const c of "IJKLMNO") p.trialCells[c + "12"] = null;
  const r = run(p); assert.ok(r.ok, r.message);
  assert.doesNotMatch(part(r.bytes, "xl/worksheets/sheet2.xml"), /<c r="[I-O]12"[^>]*>[\s\S]*?<f/);
});
test("共有数式の元のセルだけを消す書き込みは止める（見本の形が変わっています）", () => {
  const p = basePlan(); p.trialCells.I7 = null;
  const r = run(p); assert.equal(r.ok, false); assert.match(r.message, /見本の形が変わっています/);
});
test("黄色：そのセルの書式を複製して黄色の塗りにする（同じ書式は使い回す）", () => {
  const r = run();
  const st = part(r.bytes, "xl/styles.xml");
  assert.match(st, /<fills count="3">/);
  assert.match(st, /<fill><patternFill patternType="solid"><fgColor rgb="FFFFFF00"\/><bgColor indexed="64"\/><\/patternFill><\/fill><\/fills>/);
  assert.match(st, /<cellXfs count="4">/);
  assert.match(st, /<xf numFmtId="3" fontId="0" fillId="2" borderId="1" xfId="0" applyBorder="1" applyFill="1"\/><\/cellXfs>/);
  const x = part(r.bytes, "xl/worksheets/sheet2.xml");
  assert.equal(cell(x, "F7"), '<c r="F7" s="3"><v>16</v></c>');
  assert.match(cell(x, "M7"), /^<c r="M7" s="3"/);
});
test("列を隠す：<col> の範囲を分けて hidden=1", () => {
  const x = part(run().bytes, "xl/worksheets/sheet2.xml");
  assert.match(x, /<col min="9" max="13" width="6" style="1" customWidth="1"\/><col min="14" max="15" width="6" style="1" customWidth="1" hidden="1"\/><col min="16" max="16" width="6" style="1" customWidth="1"\/>/);
});
test("列を隠す：見本で隠してある別の列（A:B）はそのまま隠しておく", () => {
  const x = part(run(undefined, { hiddenColA: true }).bytes, "xl/worksheets/sheet2.xml");
  assert.match(x, /<col min="1" max="2" width="20" customWidth="1" hidden="1"\/>/);
});
test("見積書の行の表示・非表示（無い行は足す）", () => {
  const q = part(run().bytes, "xl/worksheets/sheet1.xml");
  assert.match(q, /<row r="20" [^>]*>/); assert.doesNotMatch(q.match(/<row r="20" [^>]*>/)[0], /hidden/);
  assert.match(q.match(/<row r="21" [^>]*>/)[0], /hidden="1"/);
  assert.doesNotMatch(q.match(/<row r="23" [^>]*>/)[0], /hidden/);
  assert.match(q.match(/<row r="47" [^>]*>/)[0], /hidden="1"/);
});
test("枠の文を差し替え（行ごとに段落・空行は空の段落）、位置の行を動かし、高さ（行数）は保つ", () => {
  const d = part(run().bytes, "xl/drawings/drawing1.xml");
  const box = d.split("<xdr:twoCellAnchor")[1];
  assert.match(box, /<xdr:from><xdr:col>4<\/xdr:col><xdr:colOff>292100<\/xdr:colOff><xdr:row>12<\/xdr:row>/);
  assert.match(box, /<xdr:to><xdr:col>17<\/xdr:col><xdr:colOff>215900<\/xdr:colOff><xdr:row>18<\/xdr:row>/);
  const paras = box.match(/<a:p>[\s\S]*?<\/a:p>/g);
  assert.equal(paras.length, 5);
  assert.match(paras[0], /<a:r><a:rPr kumimoji="1" lang="ja-JP" sz="1100"><a:latin typeface="Meiryo UI"\/><\/a:rPr><a:t>【標準指数】<\/a:t><\/a:r>/);
  assert.doesNotMatch(paras[2], /<a:t>/);
  assert.match(paras[4], /<a:t>受注残あり<\/a:t>/);
  assert.match(d.split("<xdr:twoCellAnchor")[2], /<a:t>説明<\/a:t>/, "ほかの図形はそのまま");
});
test("枠の文が空なら空の段落1つ", () => {
  const p = basePlan(); p.boxText = "";
  const d = part(run(p).bytes, "xl/drawings/drawing1.xml");
  const box = d.split("<xdr:twoCellAnchor")[1];
  assert.equal(box.match(/<a:p>[\s\S]*?<\/a:p>/g).length, 1);
  assert.doesNotMatch(box, /<a:t>/);
});
test("枠の文が空なら枠を隠す（空の枠を印刷しない）。文があれば隠さない", () => {
  const p = basePlan(); p.boxText = "";
  const empty = part(run(p).bytes, "xl/drawings/drawing1.xml").split("<xdr:twoCellAnchor");
  assert.match(empty[1], /<xdr:cNvPr [^>]*name="テキスト ボックス 7"[^>]*hidden="1"/);
  assert.doesNotMatch(empty[2], /hidden="1"/, "ほかの図形は隠さない");
  const full = part(run().bytes, "xl/drawings/drawing1.xml").split("<xdr:twoCellAnchor");
  assert.doesNotMatch(full[1], /hidden="1"/);
});
test("calcChain を消し（ファイル・rels・Content_Types）、calcPr に fullCalcOnLoad=1", () => {
  const b = run().bytes;
  assert.equal(part(b, "xl/calcChain.xml"), null);
  assert.doesNotMatch(part(b, "xl/_rels/workbook.xml.rels"), /calcChain/);
  assert.doesNotMatch(part(b, "[Content_Types].xml"), /calcChain/);
  assert.match(part(b, "xl/workbook.xml"), /<calcPr calcId="191029" fullCalcOnLoad="1"\/>/);
});
test("見本の形が違えば書かない：試算表が無い／P6 に決定価格が無い／枠が無い", () => {
  for(const opt of [{ trialName: "試算" }, { noDecided: true }, { noBox: true }]){
    const r = run(undefined, opt);
    assert.equal(r.ok, false, JSON.stringify(opt)); assert.match(r.message, /見本の形が変わっています/);
  }
});
test("ほかの部品（画像・別のシート）はそのまま", () => {
  const src = miniTemplate(), b = run().bytes;
  assert.deepEqual(partBytes(b, "xl/media/image1.png"), partBytes(src, "xl/media/image1.png"));
  assert.equal(part(b, "xl/worksheets/sheet3.xml"), part(src, "xl/worksheets/sheet3.xml"));
});
test("zip ではないファイル（パスワード付きのまま等）は知らせる", () => {
  const r = m.fillInternalTemplate(new Uint8Array([0xD0, 0xCF, 0x11, 0xE0, 0, 0, 0, 0]), basePlan(), XLSX);
  assert.equal(r.ok, false);
});
