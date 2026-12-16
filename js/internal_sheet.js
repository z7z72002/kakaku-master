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
  const applied = row.appliedIndex;
  if(applied !== undefined && applied !== null && applied !== "" && isFinite(Number(applied)) && Number(applied) > 0){
    return roundToStep(applied);
  }
  const price = Number(row.price), cost = Number(row.cost);
  if(!(price > 0) || !(cost > 0)) return null;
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
  textBoxName: "TextBox 7"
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

if(typeof module !== "undefined" && module.exports){
  module.exports = { roundToStep, centerIndexFor, indexHeaderPlan, INTERNAL_SHEET_LAYOUT, planInternalSheet };
}
