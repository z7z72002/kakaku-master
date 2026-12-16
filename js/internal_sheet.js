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

if(typeof module !== "undefined" && module.exports){
  module.exports = { roundToStep, centerIndexFor, indexHeaderPlan };
}
