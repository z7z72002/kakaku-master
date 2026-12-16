// テスト用の小さな見本（xlsx = zip）を作る。中身は架空。本物の様式・データは入れない（2026-12-16）
const XLSX = require("../../lib/xlsx.full.min.js");

const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

function files(opt){
  opt = opt || {};
  const f = {};
  f["[Content_Types].xml"] = `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/calcChain.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.calcChain+xml"/></Types>`;
  f["xl/workbook.xml"] = `<?xml version="1.0" encoding="UTF-8"?><workbook ${NS}><sheets><sheet name="メモ" sheetId="5" state="hidden" r:id="rId3"/><sheet name="見積書" sheetId="3" r:id="rId1"/><sheet name="${opt.trialName || "試算表"}" sheetId="9" r:id="rId2"/></sheets><calcPr calcId="191029"/></workbook>`;
  f["xl/_rels/workbook.xml.rels"] = `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${REL}/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="${REL}/worksheet" Target="worksheets/sheet3.xml"/><Relationship Id="rId4" Type="${REL}/styles" Target="styles.xml"/><Relationship Id="rId5" Type="${REL}/sharedStrings" Target="sharedStrings.xml"/><Relationship Id="rId6" Type="${REL}/calcChain" Target="calcChain.xml"/></Relationships>`;
  f["xl/styles.xml"] = `<?xml version="1.0" encoding="UTF-8"?><styleSheet ${NS}><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="3" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs></styleSheet>`;
  f["xl/sharedStrings.xml"] = `<?xml version="1.0" encoding="UTF-8"?><sst ${NS} count="2" uniqueCount="2"><si><t>品　　番</t></si><si><r><t>決定価格</t></r><r><t>(現行特価）</t></r></si></sst>`;
  f["xl/calcChain.xml"] = `<?xml version="1.0" encoding="UTF-8"?><calcChain ${NS}><c r="I7" i="2"/></calcChain>`;
  const p6 = opt.noDecided ? "" : `<c r="P6" s="2" t="s"><v>1</v></c>`;
  f["xl/worksheets/sheet2.xml"] = `<?xml version="1.0" encoding="UTF-8"?><worksheet ${NS}><cols><col min="1" max="2" width="20" customWidth="1"${opt.hiddenColA ? " hidden=\"1\"" : ""}/><col min="9" max="16" width="6" style="1" customWidth="1"/></cols><sheetData>` +
    `<row r="4" spans="1:16"><c r="A4" s="1"/><c r="D4" s="1"/></row>` +
    `<row r="6" spans="1:16"><c r="A6" s="2" t="s"><v>0</v></c><c r="I6" s="1"><v>0.7</v></c><c r="O6" s="1"><v>1</v></c>${p6}</row>` +
    `<row r="7" spans="1:16"><c r="A7" s="1"/><c r="D7" s="1"/><c r="F7" s="1"/><c r="H7" s="1"><v>26026</v></c><c r="I7" s="1"><f t="shared" ref="I7:O7" si="0">ROUNDUP($H7/I$6,-1)</f><v>37180</v></c><c r="J7" s="1"><f t="shared" si="0"/><v>1</v></c><c r="O7" s="1"><f t="shared" si="0"/><v>1</v></c><c r="P7" s="1"/></row>` +
    `<row r="8" spans="1:16"><c r="D8" s="1"><f t="shared" ref="D8:D12" si="1">D7</f><v>0</v></c><c r="F8" s="1"/><c r="I8" s="1"><f t="shared" ref="I8:O8" si="2">ROUNDUP(I7/$F7*($F8+2)+5000,-1)</f><v>1</v></c><c r="J8" s="1"><f t="shared" si="2"/><v>1</v></c><c r="O8" s="1"><f t="shared" si="2"/><v>1</v></c></row>` +
    `<row r="12" spans="1:16"><c r="I12" s="1"><f t="shared" ref="I12:O12" si="3">ROUNDUP(I11/$F11*($F12+2)+5000,-1)</f><v>1</v></c><c r="O12" s="1"><f t="shared" si="3"/><v>1</v></c></row>` +
    `<row r="13" spans="1:16"><c r="A13" s="1"/></row>` +
    `</sheetData><drawing r:id="rId1"/></worksheet>`;
  f["xl/worksheets/_rels/sheet2.xml.rels"] = `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/drawing" Target="../drawings/drawing1.xml"/></Relationships>`;
  const boxName = opt.noBox ? "テキスト ボックス 9" : "テキスト ボックス 7";
  f["xl/drawings/drawing1.xml"] = `<?xml version="1.0" encoding="UTF-8"?><xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">` +
    `<xdr:twoCellAnchor><xdr:from><xdr:col>4</xdr:col><xdr:colOff>292100</xdr:colOff><xdr:row>8</xdr:row><xdr:rowOff>234950</xdr:rowOff></xdr:from><xdr:to><xdr:col>17</xdr:col><xdr:colOff>215900</xdr:colOff><xdr:row>14</xdr:row><xdr:rowOff>127000</xdr:rowOff></xdr:to><xdr:sp macro="" textlink=""><xdr:nvSpPr><xdr:cNvPr id="8" name="${boxName}"/><xdr:cNvSpPr txBox="1"/></xdr:nvSpPr><xdr:spPr/><xdr:txBody><a:bodyPr wrap="square" anchor="t"/><a:lstStyle/><a:p><a:endParaRPr kumimoji="1" lang="ja-JP" sz="1100"><a:latin typeface="Meiryo UI"/></a:endParaRPr></a:p></xdr:txBody></xdr:sp><xdr:clientData/></xdr:twoCellAnchor>` +
    `<xdr:twoCellAnchor><xdr:from><xdr:col>30</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>1</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:to><xdr:col>32</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>3</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to><xdr:sp macro="" textlink=""><xdr:nvSpPr><xdr:cNvPr id="4" name="テキスト ボックス 3"/><xdr:cNvSpPr txBox="1"/></xdr:nvSpPr><xdr:spPr/><xdr:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:t>説明</a:t></a:r></a:p></xdr:txBody></xdr:sp><xdr:clientData/></xdr:twoCellAnchor>` +
    `</xdr:wsDr>`;
  let qrows = `<row r="4" spans="1:11"><c r="A4" s="1"/></row>`;
  for(let r = 20; r <= 47; r++) qrows += `<row r="${r}" spans="1:11" ht="32" ${r >= 22 ? 'hidden="1" ' : ""}customHeight="1"><c r="A${r}" s="1"><f>試算表!A${r - 13}</f></c></row>`;
  f["xl/worksheets/sheet1.xml"] = `<?xml version="1.0" encoding="UTF-8"?><worksheet ${NS}><sheetData>${qrows}</sheetData></worksheet>`;
  f["xl/worksheets/sheet3.xml"] = `<?xml version="1.0" encoding="UTF-8"?><worksheet ${NS}><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>そのまま</t></is></c></row></sheetData></worksheet>`;
  f["xl/media/image1.png"] = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]);
  return f;
}

/* 小さな見本の xlsx のバイト列（Uint8Array） */
function miniTemplate(opt){
  const cfb = XLSX.CFB.utils.cfb_new();
  const f = files(opt);
  for(const name of Object.keys(f)){
    const c = typeof f[name] === "string" ? Buffer.from(f[name], "utf8") : f[name];
    XLSX.CFB.utils.cfb_add(cfb, "/" + name, c);
  }
  return new Uint8Array(XLSX.CFB.write(cfb, { fileType: "zip", type: "buffer" }));
}

/* xlsx のバイト列から、部品の文字列（無ければ null） */
function part(bytes, name){
  const z = XLSX.CFB.read(Buffer.from(bytes), { type: "buffer" });
  const e = XLSX.CFB.find(z, "/" + name);
  return e ? Buffer.from(e.content).toString("utf8") : null;
}
function partBytes(bytes, name){
  const z = XLSX.CFB.read(Buffer.from(bytes), { type: "buffer" });
  const e = XLSX.CFB.find(z, "/" + name);
  return e ? Buffer.from(e.content) : null;
}

module.exports = { XLSX, miniTemplate, part, partBytes };
