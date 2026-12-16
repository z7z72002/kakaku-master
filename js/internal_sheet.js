/* ==========================================================
   社内用の見積シート出力（2026-12-16）
   共有フォルダの見本の Excel（見積書・試算表のブック）の決まったセルだけを書き換えて出力する。
   ここには計算と XML の書き換えだけを置き、画面とファイルの読み書きは app.js に置く。
   ========================================================== */

const INDEX_STEP = 0.05;
const INDEX_MAX_STEPS = 7;
const roundIdx2 = x => Math.round(x * 100) / 100;

/* 指数を 0.05 刻みに丸める（四捨五入・小数2桁） */
function roundToStep(idx){
  return roundIdx2(Math.round(Number(idx) / INDEX_STEP + 1e-9) * INDEX_STEP);
}

/* 品目の真ん中の指数：適用した指数があればそれを 0.05 刻みに。無ければ金額から逆算（いちばん近い 0.05 刻み、同じ差なら小さい方）。
   原価・単価が無ければ null */
function centerIndexFor(row, priceAt){
  // 原価・単価が無い品目は、適用した指数があっても使わない（見出しの計算にも黄色の印にも入れない）
  const price = Number(row.price), cost = Number(row.cost);
  if(!(price > 0) || !(cost > 0)) return null;
  const applied = row.appliedIndex;
  if(applied !== undefined && applied !== null && applied !== "" && isFinite(Number(applied)) && Number(applied) > 0){
    return roundToStep(applied);
  }
  let best = null, bestDiff = Infinity;
  for(let k = 6; k <= 24; k++){            // 0.30〜1.20
    const idx = roundIdx2(k * INDEX_STEP);
    const p = priceAt(cost, idx, row.capacity);
    if(p == null || !isFinite(p)) continue;
    const d = Math.abs(p - price);
    if(d < bestDiff - 1e-9){ bestDiff = d; best = idx; }
  }
  return best;
}

/* 0 以下の段が出ないよう、全体を上にずらす */
function shiftAboveZero(steps){
  const low = steps[0];
  if(low > 0) return steps;
  const up = roundIdx2(INDEX_STEP - low);
  return steps.map(s => roundIdx2(s + up));
}
function stepsBetween(lo, hi){
  const n = Math.round((hi - lo) / INDEX_STEP) + 1;
  return Array.from({ length: n }, (_, k) => roundIdx2(lo + k * INDEX_STEP));
}

/* 指数の見出し：最小－0.10〜最大＋0.10。7段を超えたら余白を±0.05に。
   それでも超えたら1品目めを真ん中にした7段（外れた指数を outOfRange に）。真ん中が無ければ fallback を真ん中に5段 */
function indexHeaderPlan(centers, firstCenter, fallbackCenter){
  const cs = centers.filter(c => c !== null && c !== undefined).map(Number);
  if(!cs.length){
    const c = roundToStep(fallbackCenter);
    return { steps: shiftAboveZero(stepsBetween(roundIdx2(c - 0.10), roundIdx2(c + 0.10))), outOfRange: [] };
  }
  const lo = Math.min(...cs), hi = Math.max(...cs);
  let steps = stepsBetween(roundIdx2(lo - 0.10), roundIdx2(hi + 0.10));
  if(steps.length > INDEX_MAX_STEPS) steps = stepsBetween(roundIdx2(lo - 0.05), roundIdx2(hi + 0.05));
  if(steps.length <= INDEX_MAX_STEPS) return { steps: shiftAboveZero(steps), outOfRange: [] };
  const fc = firstCenter !== null && firstCenter !== undefined ? Number(firstCenter) : cs[0];
  steps = shiftAboveZero(stepsBetween(roundIdx2(fc - 0.15), roundIdx2(fc + 0.15)));
  const inRange = c => steps.some(s => Math.abs(s - c) < 1e-9);
  const outOfRange = [...new Set(cs.filter(c => !inRange(c)))];
  return { steps, outOfRange };
}

/* 見本の形（Task 0 で作った見本。ここだけを書き換える） */
const INTERNAL_SHEET_LAYOUT = {
  trialSheet: "試算表",
  quoteSheet: "見積書",
  maxProducts: 10,
  firstRow: 7,                 // 品番 i の基準容量の行 = 7 + 2i、小容量の行 = その次
  indexHeaderRow: 6,
  indexFirstCol: 9,            // I 列
  indexColCount: 7,            // I〜O 列
  quoteRowOffset: 13,          // 試算表の行 t ↔ 見積書の行 t + 13
  quoteRowsFirst: 20, quoteRowsLast: 47,
  quoteDateCell: "J4",
  checks: [{ sheet: "試算表", cell: "A6", includes: "品" }, { sheet: "試算表", cell: "P6", includes: "決定価格" }],
  textBoxName: "テキスト ボックス 7"   // Excel の画面では「TextBox 7」と表示される
};

function colLetter(n){ let s = ""; while(n > 0){ const k = (n - 1) % 26; s = String.fromCharCode(65 + k) + s; n = Math.floor((n - 1) / 26); } return s; }
function excelDateSerial(dateStr){
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dateStr || ""));
  const now = new Date();
  const d = m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((d - Date.UTC(1899, 11, 30)) / 86400000);
}

/* 書き込む内容を決める。deps = { settings, priceAt(cost, idx, cap), costFor(code), standardIndexFor(code) }
   戻り値 {ok:true, plan} か {ok:false, message} */
function planInternalSheet(quote, deps){
  const L = INTERNAL_SHEET_LAYOUT, s = deps.settings;
  const base = Number(s.baseContainerKg), small = Number(s.smallContainerKg);
  const items = (quote.items || []).filter(it => String(it.code || "").trim() !== "");
  if(!items.length) return { ok: false, message: "品目がありません" };

  const odd = items.filter(it => Number(it.capacity) !== base && Number(it.capacity) !== small);
  if(odd.length){
    const list = odd.map(it => `${String(it.code).trim()}（${it.capacity}${it.unit || "kg"}）`).join("、");
    return { ok: false, message: `${base}kg・${small}kg 以外の容量はこの見本に入りません：${list}` };
  }

  // 品番ごとにまとめる（最初に出た順）
  const order = [], byCode = new Map();
  items.forEach(it => {
    const code = String(it.code).trim();
    if(!byCode.has(code)){ byCode.set(code, []); order.push(code); }
    byCode.get(code).push(it);
  });
  if(order.length > L.maxProducts) return { ok: false, message: `見本に入るのは${L.maxProducts}品番までです（今は ${order.length} 品番）` };
  // 同じ品番・同じ容量が2行あると、見本には1行しか入らない（黙って落とさない）
  const dup = [];
  order.forEach(code => [base, small].forEach(cap => {
    if(byCode.get(code).filter(x => Number(x.capacity) === cap).length > 1) dup.push(`${code}（${cap}kg）`);
  }));
  if(dup.length) return { ok: false, message: `同じ品番・容量が2行あります（見本には1行しか入りません）：${dup.join("、")}` };

  // 品目（容量ごと）の真ん中の指数
  const rows = [];
  order.forEach((code, i) => {
    const cost = Number(deps.costFor(code)) || 0;
    [base, small].forEach((cap, k) => {
      const item = byCode.get(code).find(x => Number(x.capacity) === cap) || null;
      const center = item ? centerIndexFor({ appliedIndex: item.appliedIndex, price: Number(item.unitPrice), cost, capacity: cap }, deps.priceAt) : null;
      rows.push({ code, i, cap, k, item, cost, center, row: L.firstRow + 2 * i + k });
    });
  });
  const firstRowWithCenter = rows.find(r => r.center !== null);
  const std0 = deps.standardIndexFor(order[0]);
  const header = indexHeaderPlan(rows.map(r => r.center), firstRowWithCenter ? firstRowWithCenter.center : null, std0 != null ? std0 : 0.75);

  const cells = {}, yellow = [];
  const person = String(quote.customerPerson || "").trim();
  cells.A4 = String(quote.customerCompany || "").trim() || null;
  cells.D4 = person ? (/様$/.test(person) ? person : person + "様") : null;
  cells.J4 = String(quote.theme || "").trim() || null;
  const hiddenTrialCols = [];
  for(let k = 0; k < L.indexColCount; k++){
    const col = L.indexFirstCol + k;
    cells[colLetter(col) + L.indexHeaderRow] = k < header.steps.length ? header.steps[k] : null;
    if(k >= header.steps.length) hiddenTrialCols.push(col);
  }

  const shown = [];
  rows.forEach(r => {
    const R = r.row, first = byCode.get(r.code)[0];
    if(r.k === 0){
      cells["A" + R] = r.code; cells["B" + R] = first.name || null; cells["C" + R] = "製品原価";
      cells["D" + R] = r.cost > 0 ? r.cost : null;
    }
    if(r.item){
      cells["F" + R] = r.cap;
      cells["P" + R] = Number(r.item.unitPrice) > 0 ? Number(r.item.unitPrice) : null;
      shown.push(R + L.quoteRowOffset);
      if(r.center !== null){
        yellow.push("F" + R);
        const pos = header.steps.findIndex(x => Math.abs(x - r.center) < 1e-9);
        if(pos >= 0) yellow.push(colLetter(L.indexFirstCol + pos) + R);
      }
    } else if(r.k === 0){
      // 基準容量が無い品番：小容量の式の元になるので入目と式は残し、決定価格だけ空
      cells["F" + R] = r.cap; cells["P" + R] = null;
    } else {
      cells["F" + R] = null; cells["P" + R] = null;
      for(let k = 0; k < L.indexColCount; k++) cells[colLetter(L.indexFirstCol + k) + R] = null;
    }
  });
  for(let i = order.length; i < L.maxProducts; i++){
    const R = L.firstRow + 2 * i;
    ["A", "B", "C", "D"].forEach(c => { cells[c + R] = null; });
    // 入目が空だと小容量の行の式（÷入目）が #DIV/0! になるため、見本の元の形（16・4）を入れる
    cells["F" + R] = s.baseContainerKg; cells["F" + (R + 1)] = s.smallContainerKg;
  }
  const hiddenQuoteRows = [];
  for(let q = L.quoteRowsFirst; q <= L.quoteRowsLast; q++) if(!shown.includes(q)) hiddenQuoteRows.push(q);

  // 枠の文
  const blocks = [];
  const stdLines = order.map(code => {
    const v = deps.standardIndexFor(code);
    return v != null && isFinite(Number(v)) ? `${code}：標準指数 ${Number(v).toFixed(2)}` : null;
  }).filter(Boolean);
  if(stdLines.length) blocks.push(["【標準指数】", ...stdLines].join("\n"));
  const outLines = [];
  rows.forEach(r => {
    if(r.center !== null && header.outOfRange.some(x => Math.abs(x - r.center) < 1e-9)){
      const line = `${r.code}：指数 ${r.center.toFixed(2)} は表の範囲外`;
      if(!outLines.includes(line)) outLines.push(line);
    }
  });
  if(outLines.length) blocks.push(["【注意】", ...outLines].join("\n"));
  const note = String(quote.trialSheetNote || "").trim();
  if(note) blocks.push("【備考】\n" + note);

  return { ok: true, plan: {
    trialCells: cells,
    quoteCells: { [L.quoteDateCell]: excelDateSerial(quote.date) },
    yellow, hiddenTrialCols, hiddenQuoteRows, shownQuoteRows: shown.slice().sort((a, b) => a - b),
    boxText: blocks.join("\n\n"),
    boxTopRow: L.firstRow - 1 + 2 * order.length
  } };
}

/* ---------- 見本の xlsx（zip）の XML を最小限だけ書き換える ---------- */
class TemplateShapeError extends Error {}
const shapeError = what => new TemplateShapeError(`見本の形が変わっています（${what}）`);

function xmlEsc(s){ return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
function xmlUnesc(s){ return String(s).replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&"); }
function splitAddr(a){ const m = /^([A-Z]+)(\d+)$/.exec(a); return { col: m[1], row: Number(m[2]) }; }
function colNumber(letters){ let n = 0; for(const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64); return n; }
function getAttr(tag, name){ const m = new RegExp(`\\s${name}="([^"]*)"`).exec(tag); return m ? m[1] : null; }
function setAttr(tag, name, value){
  if(new RegExp(`\\s${name}="[^"]*"`).test(tag)) return tag.replace(new RegExp(`\\s${name}="[^"]*"`), ` ${name}="${value}"`);
  return tag.replace(/\s*(\/?)>$/, ` ${name}="${value}"$1>`);
}
function delAttr(tag, name){ return tag.replace(new RegExp(`\\s${name}="[^"]*"`), ""); }

/* zip の部品の読み書き */
function zipPart(z, XLSX, name){
  const e = XLSX.CFB.find(z, "/" + name);
  return e ? new TextDecoder("utf-8").decode(e.content instanceof Uint8Array ? e.content : new Uint8Array(e.content)) : null;
}
function zipSet(z, XLSX, name, text){
  const e = XLSX.CFB.find(z, "/" + name);
  const bytes = new TextEncoder().encode(text);
  if(e){ e.content = bytes; e.size = bytes.length; } else XLSX.CFB.utils.cfb_add(z, "/" + name, bytes);
}
function resolveTarget(baseDir, target){
  if(target.startsWith("/")) return target.slice(1);
  const parts = (baseDir ? baseDir.split("/") : []);
  target.split("/").forEach(p => { if(p === "..") parts.pop(); else if(p !== ".") parts.push(p); });
  return parts.join("/");
}
function relsOf(path){ const i = path.lastIndexOf("/"); return path.slice(0, i) + "/_rels/" + path.slice(i + 1) + ".rels"; }
function relTarget(relsXml, id){
  const tag = (relsXml.match(/<Relationship\s[^>]*>/g) || []).find(t => getAttr(t, "Id") === id);
  return tag ? getAttr(tag, "Target") : null;
}

function sheetPath(z, XLSX, name){
  const wb = zipPart(z, XLSX, "xl/workbook.xml");
  const tag = (wb.match(/<sheet\s[^>]*>/g) || []).find(t => xmlUnesc(getAttr(t, "name") || "") === name);
  if(!tag) return null;
  const target = relTarget(zipPart(z, XLSX, "xl/_rels/workbook.xml.rels"), getAttr(tag, "r:id"));
  return target ? resolveTarget("xl", target) : null;
}
function sharedStrings(z, XLSX){
  const x = zipPart(z, XLSX, "xl/sharedStrings.xml");
  if(!x) return [];
  return (x.match(/<si>[\s\S]*?<\/si>/g) || []).map(si => (si.match(/<t[^>]*>[\s\S]*?<\/t>/g) || []).map(t => xmlUnesc(t.replace(/<[^>]+>/g, ""))).join(""));
}

/* シートの XML の中の行・セル */
function findRow(xml, r){
  const re = new RegExp(`<row r="${r}"[\\s>/]`);
  const m = re.exec(xml);
  if(!m) return null;
  const start = m.index, openEnd = xml.indexOf(">", start);
  if(xml[openEnd - 1] === "/") return { start, end: openEnd + 1, open: xml.slice(start, openEnd + 1), body: "", selfClosing: true };
  const close = xml.indexOf("</row>", openEnd);
  return { start, end: close + 6, open: xml.slice(start, openEnd + 1), body: xml.slice(openEnd + 1, close), selfClosing: false };
}
function rowXml(row){ return row.selfClosing && !row.body ? row.open : (row.selfClosing ? row.open.replace(/\/>$/, ">") : row.open) + row.body + "</row>"; }
function ensureRow(xml, r){
  if(findRow(xml, r)) return xml;
  const sd = xml.indexOf("<sheetData>");
  let insertAt = -1;
  const re = /<row r="(\d+)"/g; re.lastIndex = sd; let m;
  while((m = re.exec(xml))){ if(Number(m[1]) > r){ insertAt = m.index; break; } }
  if(insertAt < 0) insertAt = xml.indexOf("</sheetData>");
  if(sd < 0 || insertAt < 0){
    if(/<sheetData\/>/.test(xml)) return xml.replace("<sheetData/>", `<sheetData><row r="${r}"></row></sheetData>`);
    throw shapeError("シートの中身");
  }
  return xml.slice(0, insertAt) + `<row r="${r}"></row>` + xml.slice(insertAt);
}
function cellsOf(body){
  const out = []; const re = /<c r="([A-Z]+\d+)"[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g; let m;
  while((m = re.exec(body))) out.push({ addr: m[1], xml: m[0], index: m.index });
  return out;
}
function colStyle(xml, colNo){
  const cols = (xml.match(/<col\s[^>]*\/>/g) || []).find(t => Number(getAttr(t, "min")) <= colNo && colNo <= Number(getAttr(t, "max")));
  return cols ? getAttr(cols, "style") : null;
}
/* セルを置き換える。make(oldCellXml|null, sAttr|null) が新しいセルの XML を返す */
function replaceCell(xml, addr, make){
  const { col, row } = splitAddr(addr);
  xml = ensureRow(xml, row);
  const R = findRow(xml, row);
  const cells = cellsOf(R.body);
  const cur = cells.find(c => c.addr === addr);
  let body;
  if(cur){
    body = R.body.slice(0, cur.index) + make(cur.xml, getAttr(cur.xml.match(/^<c[^>]*>/)[0], "s")) + R.body.slice(cur.index + cur.xml.length);
  } else {
    const rowS = getAttr(R.open, "customFormat") === "1" ? getAttr(R.open, "s") : null;
    const s = rowS || colStyle(xml, colNumber(col));
    const n = colNumber(col);
    const after = cells.find(c => colNumber(splitAddr(c.addr).col) > n);
    const at = after ? after.index : R.body.length;
    body = R.body.slice(0, at) + make(null, s) + R.body.slice(at);
  }
  const newRow = rowXml({ open: R.selfClosing ? R.open.replace(/\/>$/, ">") : R.open, body, selfClosing: false });
  return xml.slice(0, R.start) + newRow + xml.slice(R.end);
}
function cellValueXml(addr, s, value){
  const sa = s != null ? ` s="${s}"` : "";
  if(value === null || value === undefined || value === "") return `<c r="${addr}"${sa}/>`;
  if(typeof value === "number") return `<c r="${addr}"${sa}><v>${value}</v></c>`;
  return `<c r="${addr}"${sa} t="inlineStr"><is><t xml:space="preserve">${xmlEsc(value)}</t></is></c>`;
}
function rangeCells(ref){
  const [a, b] = ref.split(":"); const A = splitAddr(a), B = splitAddr(b || a);
  const out = [];
  for(let r = A.row; r <= B.row; r++) for(let c = colNumber(A.col); c <= colNumber(B.col); c++) out.push(colLetter(c) + r);
  return out;
}
function writeCells(xml, cells){
  const addrs = Object.keys(cells);
  const writing = new Set(addrs);
  // 共有数式の元のセルを消す時は、その範囲を全部書き換える時だけ（借りている式が壊れるため）
  addrs.forEach(a => {
    const R = findRow(xml, splitAddr(a).row);
    const cur = R && cellsOf(R.body).find(c => c.addr === a);
    const f = cur && /<f\s[^>]*t="shared"[^>]*ref="([^"]+)"/.exec(cur.xml);
    if(f && rangeCells(f[1]).some(x => !writing.has(x))) throw shapeError(`${a} の共有数式`);
  });
  addrs.forEach(a => { xml = replaceCell(xml, a, (old, s) => cellValueXml(a, s, cells[a])); });
  return xml;
}

/* 黄色の塗り：書式を複製して塗りだけ黄色にする */
function makeYellowStyler(stylesXml){
  let st = stylesXml;
  const fillsCount = Number((/<fills count="(\d+)"/.exec(st) || [])[1]);
  if(!isFinite(fillsCount)) throw shapeError("書式");
  st = st.replace(/<fills count="\d+">/, `<fills count="${fillsCount + 1}">`)
         .replace("</fills>", `<fill><patternFill patternType="solid"><fgColor rgb="FFFFFF00"/><bgColor indexed="64"/></patternFill></fill></fills>`);
  const yellowFillId = fillsCount;
  const xfsBlock = /<cellXfs count="(\d+)">([\s\S]*?)<\/cellXfs>/.exec(st);
  if(!xfsBlock) throw shapeError("書式");
  const xfs = xfsBlock[2].match(/<xf\s[^>]*?(?:\/>|>[\s\S]*?<\/xf>)/g) || [];
  const added = [], cache = new Map();
  const variant = s => {
    const key = String(s == null ? 0 : s);
    if(cache.has(key)) return cache.get(key);
    const src = xfs[Number(key)] || xfs[0];
    let open = src.match(/^<xf[^>]*?\/?>/)[0];
    const selfClose = /\/>$/.test(open);
    open = setAttr(setAttr(open, "fillId", String(yellowFillId)), "applyFill", "1");
    const x = selfClose ? open : open + src.slice(src.match(/^<xf[^>]*?>/)[0].length);
    const id = xfs.length + added.length;
    added.push(x); cache.set(key, id);
    return id;
  };
  const finish = () => st.replace(/<cellXfs count="\d+">([\s\S]*?)<\/cellXfs>/, (all, inner) => `<cellXfs count="${xfs.length + added.length}">${inner}${added.join("")}</cellXfs>`);
  return { variant, finish };
}
function paintYellow(xml, addrs, styler){
  addrs.forEach(a => {
    xml = replaceCell(xml, a, (old, s) => {
      const id = styler.variant(s);
      if(!old) return `<c r="${a}" s="${id}"/>`;
      const open = old.match(/^<c[^>]*?\/?>/)[0];
      return setAttr(open, "s", String(id)) + old.slice(open.length);
    });
  });
  return xml;
}

/* 列を隠す（<col> の範囲を分ける） */
function hideCols(xml, cols){
  if(!cols.length) return xml;
  const hide = new Set(cols);
  const m = /<cols>([\s\S]*?)<\/cols>/.exec(xml);
  let list = m ? (m[1].match(/<col\s[^>]*\/>/g) || []) : [];
  const out = [];
  list.forEach(t => {
    const lo = Number(getAttr(t, "min")), hi = Number(getAttr(t, "max"));
    let start = lo;
    for(let c = lo; c <= hi + 1; c++){
      const boundary = c > hi || hide.has(c) !== hide.has(start);
      if(boundary){
        let seg = setAttr(setAttr(t, "min", String(start)), "max", String(c - 1));
        if(hide.has(start)) seg = setAttr(seg, "hidden", "1");   // 隠さない範囲の hidden は見本のまま
        out.push({ min: start, xml: seg });
        start = c;
      }
    }
  });
  cols.forEach(c => {
    if(!out.some(o => Number(getAttr(o.xml, "min")) <= c && c <= Number(getAttr(o.xml, "max")))) out.push({ min: c, xml: `<col min="${c}" max="${c}" width="0" hidden="1" customWidth="1"/>` });
  });
  out.sort((a, b) => a.min - b.min);
  const block = `<cols>${out.map(o => o.xml).join("")}</cols>`;
  if(m) return xml.replace(/<cols>[\s\S]*?<\/cols>/, block);
  return xml.replace("<sheetData", block + "<sheetData");
}
/* 行の表示・非表示 */
function setRowsHidden(xml, rows, hidden){
  rows.forEach(r => {
    xml = ensureRow(xml, r);
    const R = findRow(xml, r);
    const open = hidden ? setAttr(R.open, "hidden", "1") : delAttr(R.open, "hidden");
    xml = xml.slice(0, R.start) + open + xml.slice(R.start + R.open.length);
  });
  return xml;
}

/* 枠の文と位置 */
function rewriteTextBox(drawingXml, name, text, topRow){
  const anchors = drawingXml.split(/(?=<xdr:twoCellAnchor)/);
  const idx = anchors.findIndex(a => a.startsWith("<xdr:twoCellAnchor") && new RegExp(`<xdr:cNvPr [^>]*name="${xmlEsc(name)}"`).test(a));
  if(idx < 0) throw shapeError(`文字の枠「${name}」`);
  let a = anchors[idx];
  const fromRow = Number((/<xdr:from>[\s\S]*?<xdr:row>(\d+)<\/xdr:row>/.exec(a) || [])[1]);
  const toRow = Number((/<xdr:to>[\s\S]*?<xdr:row>(\d+)<\/xdr:row>/.exec(a) || [])[1]);
  a = a.replace(/(<xdr:from>[\s\S]*?<xdr:row>)\d+(<\/xdr:row>)/, `$1${topRow}$2`)
       .replace(/(<xdr:to>[\s\S]*?<xdr:row>)\d+(<\/xdr:row>)/, `$1${topRow + (toRow - fromRow)}$2`);
  const body = /<xdr:txBody>([\s\S]*?)<\/xdr:txBody>/.exec(a);
  if(!body) throw shapeError(`文字の枠「${name}」`);
  const endPr = /<a:endParaRPr([^>]*?)(?:\/>|>([\s\S]*?)<\/a:endParaRPr>)/.exec(body[1]);
  const rPr = /<a:rPr([^>]*?)(?:\/>|>([\s\S]*?)<\/a:rPr>)/.exec(body[1]);
  const src = endPr || rPr;
  const attrs = src ? src[1] : "", inner = src && src[2] ? src[2] : "";
  const runPr = inner ? `<a:rPr${attrs}>${inner}</a:rPr>` : `<a:rPr${attrs}/>`;
  const endP = inner ? `<a:endParaRPr${attrs}>${inner}</a:endParaRPr>` : `<a:endParaRPr${attrs}/>`;
  const head = body[1].slice(0, body[1].search(/<a:p[\s>]/) < 0 ? body[1].length : body[1].search(/<a:p[\s>]/));
  const lines = String(text || "").split("\n");
  const paras = lines.map(l => l === "" ? `<a:p>${endP}</a:p>` : `<a:p><a:r>${runPr}<a:t>${xmlEsc(l)}</a:t></a:r></a:p>`).join("");
  a = a.replace(/<xdr:txBody>[\s\S]*?<\/xdr:txBody>/, `<xdr:txBody>${head}${paras}</xdr:txBody>`);
  // 文が無ければ枠ごと隠す（空の枠を印刷しない）
  a = a.replace(/<xdr:cNvPr\s[^>]*?\/?>/, t => String(text || "").trim() ? delAttr(t, "hidden") : setAttr(t, "hidden", "1"));
  anchors[idx] = a;
  return anchors.join("");
}

/* calcChain を消し、開くときに全部計算する */
function forceRecalc(z, XLSX){
  const cc = XLSX.CFB.find(z, "/xl/calcChain.xml");
  if(cc) XLSX.CFB.utils.cfb_del(z, "/xl/calcChain.xml");
  const rels = zipPart(z, XLSX, "xl/_rels/workbook.xml.rels");
  zipSet(z, XLSX, "xl/_rels/workbook.xml.rels", rels.replace(/<Relationship\s[^>]*calcChain[^>]*\/>/g, ""));
  const ct = zipPart(z, XLSX, "[Content_Types].xml");
  zipSet(z, XLSX, "[Content_Types].xml", ct.replace(/<Override\s[^>]*calcChain[^>]*\/>/g, ""));
  let wb = zipPart(z, XLSX, "xl/workbook.xml");
  if(/<calcPr[\s/>]/.test(wb)) wb = wb.replace(/<calcPr[^>]*?\/?>/, t => setAttr(t, "fullCalcOnLoad", "1"));
  else wb = wb.replace(/(<extLst>|<\/workbook>)/, `<calcPr fullCalcOnLoad="1"/>$1`);
  zipSet(z, XLSX, "xl/workbook.xml", wb);
}

/* 見本の xlsx のバイト列に plan を書き込む。戻り値 {ok:true, bytes} か {ok:false, message} */
function fillInternalTemplate(zipBytes, plan, XLSX){
  const L = INTERNAL_SHEET_LAYOUT;
  const b = zipBytes instanceof Uint8Array ? zipBytes : new Uint8Array(zipBytes);
  if(!(b[0] === 0x50 && b[1] === 0x4B)) return { ok: false, message: "見本の Excel を読めません（パスワード付きのまま、または xlsx ではありません）" };
  try{
    const z = XLSX.CFB.read(b, { type: "array" });
    const trialPath = sheetPath(z, XLSX, L.trialSheet);
    const quotePath = sheetPath(z, XLSX, L.quoteSheet);
    if(!trialPath || !zipPart(z, XLSX, trialPath)) throw shapeError(`「${L.trialSheet}」シート`);
    if(!quotePath || !zipPart(z, XLSX, quotePath)) throw shapeError(`「${L.quoteSheet}」シート`);
    let trial = zipPart(z, XLSX, trialPath), quote = zipPart(z, XLSX, quotePath);

    // 見出しの確かめ
    const sst = sharedStrings(z, XLSX);
    L.checks.forEach(ch => {
      const R = findRow(trial, splitAddr(ch.cell).row);
      const c = R && cellsOf(R.body).find(x => x.addr === ch.cell);
      let text = "";
      if(c){
        if(/\st="s"/.test(c.xml.match(/^<c[^>]*>/)[0])) text = sst[Number((/<v>(\d+)<\/v>/.exec(c.xml) || [])[1])] || "";
        else text = xmlUnesc((c.xml.match(/<t[^>]*>([\s\S]*?)<\/t>/) || c.xml.match(/<v>([\s\S]*?)<\/v>/) || [, ""])[1]);
      }
      if(!text.includes(ch.includes)) throw shapeError(`${ch.sheet}の${ch.cell}に「${ch.includes}」`);
    });

    // 枠のある drawing
    const tRels = zipPart(z, XLSX, relsOf(trialPath));
    const drawId = (/<drawing r:id="([^"]+)"/.exec(trial) || [])[1];
    const drawTarget = tRels && drawId ? relTarget(tRels, drawId) : null;
    const drawPath = drawTarget ? resolveTarget(trialPath.slice(0, trialPath.lastIndexOf("/")), drawTarget) : null;
    const drawing = drawPath ? zipPart(z, XLSX, drawPath) : null;
    if(!drawing) throw shapeError(`文字の枠「${L.textBoxName}」`);
    const newDrawing = rewriteTextBox(drawing, L.textBoxName, plan.boxText, plan.boxTopRow);

    trial = writeCells(trial, plan.trialCells);
    const styler = makeYellowStyler(zipPart(z, XLSX, "xl/styles.xml"));
    trial = paintYellow(trial, plan.yellow, styler);
    trial = hideCols(trial, plan.hiddenTrialCols);
    quote = writeCells(quote, plan.quoteCells);
    quote = setRowsHidden(quote, plan.hiddenQuoteRows, true);
    quote = setRowsHidden(quote, plan.shownQuoteRows, false);

    zipSet(z, XLSX, trialPath, trial);
    zipSet(z, XLSX, quotePath, quote);
    zipSet(z, XLSX, drawPath, newDrawing);
    zipSet(z, XLSX, "xl/styles.xml", styler.finish());
    forceRecalc(z, XLSX);
    const out = XLSX.CFB.write(z, { fileType: "zip", type: "array", compression: true });
    return { ok: true, bytes: out instanceof Uint8Array ? out : new Uint8Array(out) };
  }catch(e){
    if(e instanceof TemplateShapeError) return { ok: false, message: e.message };
    return { ok: false, message: "見本の Excel を書き換えられませんでした：" + (e && e.message ? e.message : e) };
  }
}

if(typeof module !== "undefined" && module.exports){
  module.exports = { roundToStep, centerIndexFor, indexHeaderPlan, INTERNAL_SHEET_LAYOUT, planInternalSheet, fillInternalTemplate };
}
