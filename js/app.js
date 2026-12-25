/* ==========================================================
   見積書作成アプリ ロジック本体
   ========================================================== */
"use strict";

/* ---------- 定数・初期データ ---------- */
const STORAGE_KEY = "mitsumoriApp_v1";
const FIXED_SEAL_DEPT = "営業";

const DEFAULT_SETTINGS = {
  manufacturingCostPerKg: 420,
  canFeeBase: 500,
  sgaRate: 0.30,
  baseContainerKg: 16,
  smallContainerKg: 4,
  smallAddKg: 2,
  smallAddFee: 5000,
  bigContainerKg: 18,
  bigAddFee: 1200,
  indices: [0.62, 0.72, 0.77, 0.82, 0.87],
  managerApprovalIndex: 0.95,
  minPrice4kg: 13500,
  sealNames: ["平井"],
  offices: [
    { name: "武蔵塗料株式会社　営業部", address: "358-0032　埼玉県入間市狭山ヶ原11-2\nTEL:04-2908-7634　FAX:04-2935-0273" },
    { name: "武蔵塗料株式会社　名古屋営業所", address: "485-0029　愛知県小牧市中央一丁目267\n小牧ガスビル3階\nTEL:0568-54-2113　FAX:0568-54-2117" },
    { name: "武蔵塗料株式会社　大阪営業所", address: "" }
  ]
};

const DEFAULT_REMARKS =
"上記価格は製品価格であり、運賃・調色料・消費税は含まれておりません";
const DEFAULT_TONING = "調色料(1色、1回につき、36㎏以下の場合、¥7,000別建て）";
const DEFAULT_FREIGHT = [
  "1)　御取引先様店頭渡し　：　仕様毎の定額運賃　+　最低運賃補償額（納入量が既定数量以下の場合）",
  "2)　御取引先様ご指定の場所へ直送　：　直送運賃実費請求",
  "3）　弊社入間工場へお引取り頂いた場合は、定額運賃の請求はございません"
];


function makeSampleQuote(){
  const today = new Date();
  return {
    id: uid(),
    number: "№１－１",
    date: toDateInputValue(today),
    customerCompany: "サンプル塗装株式会社",
    customerPerson: "山田",
    officeIndex: 0,
    theme: "",
    deliveryDate: "従来通り",
    deliveryPlace: "従来通り",
    tradeTerms: "従来通り",
    validPeriod: "発行後6カ月間",
    items: [
      { code: "EC-XX00-00001", name: "サンプル塗料 A", capacity: 16, unit: "Kg", unitPrice: 40000, note: "(国内缶)" },
      { code: "EC-XX00-00001", name: "サンプル塗料 A", capacity: 4, unit: "Kg", unitPrice: 20000, note: "(国内缶)" },
      { code: "EC-XX00-00002", name: "サンプル塗料 B", capacity: 16, unit: "Kg", unitPrice: 36000, note: "(国内缶)" },
      { code: "EC-XX00-00002", name: "サンプル塗料 B", capacity: 4, unit: "Kg", unitPrice: 18000, note: "(国内缶)" }
    ],
    remarks: DEFAULT_REMARKS,
    toning: DEFAULT_TONING,
    toningEnabled: true,
    trialSheetNote: "",
    freightNotes: DEFAULT_FREIGHT.slice(),
    seals: [null, null, null],
    createdAt: today.toISOString(),
    updatedAt: today.toISOString()
  };
}

// ライン別の指数・最低価格は実データなので、コードに埋め込まず商品データ.json（lineCodes）から読む
function defaultLineCodes(){ return []; }

// 得意先の候補（商品データ.json の dealers から。ファイルとつないでいない間は空）
function dealerDatalistHtml(){
  return (Store.dealers || []).map(([code,name])=>
    `<option value="${escapeHtml(name)}" label="${escapeHtml(code)} - ${escapeHtml(name)}"></option>`
  ).join("");
}

function defaultData(){
  return {
    version: 1,
    settings: JSON.parse(JSON.stringify(DEFAULT_SETTINGS)),
    products: [],
    lineCodes: defaultLineCodes(),
    quotes: [ makeSampleQuote() ],
    activeQuoteId: null,
    lastSealName: "",
    backups: []
  };
}

/* ---------- ユーティリティ ---------- */
function uid(){ return Date.now().toString(36) + Math.random().toString(36).slice(2,8); }
function roundUp10(v){ return Math.ceil(v/10)*10; }
function roundUp100(v){ return Math.ceil(v/100)*100; }
// 「10円の位を切り上げ」（2026-10-29）：チェックの入り切りと、価格の入れ方を1か所にまとめる。
// チェックが入ったまま価格を入れ直したら、その価格を「切り上げ前の価格」として覚え直し、切り上げた価格にする（外すと入れ直した価格に戻る）
function setItemRoundUp(it, on){
  if(on){ it.priceBeforeRoundUp = it.unitPrice; it.unitPrice = roundUp100(it.unitPrice); }
  else if(it.priceBeforeRoundUp !== undefined && it.priceBeforeRoundUp !== null){ it.unitPrice = it.priceBeforeRoundUp; }
  it.roundUp = on;
}
function setItemPrice(it, price){
  if(it.roundUp){ it.priceBeforeRoundUp = price; it.unitPrice = roundUp100(price); }
  else it.unitPrice = price;
}
function unitForName(name){ return /シンナー|ｼﾝﾅｰ|thinner/i.test(name||"") ? "L" : "Kg"; }
function isThinnerProduct(p){
  if(typeof p === "string") return /シンナー|ｼﾝﾅｰ|thinner/i.test(p);
  return /シンナー|ｼﾝﾅｰ|thinner/i.test((p && p.name) || "") || /シンナー|ｼﾝﾅｰ|thinner/i.test((p && p.note) || "");
}
function yen(v){
  if (v === null || v === undefined || v === "") return "";
  const n = Number(v);
  if (Number.isNaN(n)) return "";
  return "¥" + n.toLocaleString("ja-JP");
}
function escapeHtml(s){
  return String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
function nl2br(s){ return escapeHtml(s).replace(/\n/g, "<br>"); }
function toDateInputValue(d){
  const y=d.getFullYear(), m=String(d.getMonth()+1).padStart(2,"0"), day=String(d.getDate()).padStart(2,"0");
  return `${y}-${m}-${day}`;
}
function formatDateJp(isoDate){
  if(!isoDate) return "";
  const [y,m,d] = isoDate.split("-");
  if(!y) return "";
  return `${y}年${Number(m)}月${Number(d)}日`;
}
function formatDateTimeJp(iso){
  const d = new Date(iso);
  return `${d.getFullYear()}/${d.getMonth()+1}/${d.getDate()}`;
}
function formatDateDots(iso){
  const d = new Date(iso);
  const p = n => String(n).padStart(2,"0");
  return `${d.getFullYear()}.${p(d.getMonth()+1)}.${p(d.getDate())}`;
}
// 検印（丸印）を画像にする。画面・印刷の qs-seal-stamp と同じ「部署／日付／氏名」の3段。
// 【消さないこと】このアプリの画面では使っていないが、メール自動確認（auto-quote-reply の office_pdf.ps1）が
// formatDateDots と一緒にこのファイルから取り出して、社内メールの添付を PDF にする時の検印に使う（tests/seal_png_shared.test.js）。
function sealPngDataUrl(seal, px){
  px = px || 160;
  const cv = document.createElement("canvas");
  cv.width = cv.height = px;
  const g = cv.getContext("2d");
  const c = px / 2, r = px / 2 - px * 0.04;
  g.fillStyle = "#fff"; g.fillRect(0, 0, px, px);
  g.strokeStyle = "#000"; g.lineWidth = px * 0.035;
  g.beginPath(); g.arc(c, c, r, 0, Math.PI * 2); g.stroke();
  g.lineWidth = px * 0.014;
  [px * 0.37, px * 0.63].forEach(y=>{
    const dx = Math.sqrt(r * r - (y - c) * (y - c));
    g.beginPath(); g.moveTo(c - dx, y); g.lineTo(c + dx, y); g.stroke();
  });
  const font = '"Yu Gothic","MS PGothic",sans-serif';
  g.fillStyle = "#000"; g.textAlign = "center"; g.textBaseline = "middle";
  g.font = `bold ${px * 0.17}px ${font}`; g.fillText(seal.dept || "", c, px * 0.24);
  g.font = `bold ${px * 0.13}px ${font}`; g.fillText(formatDateDots(seal.sealedAt), c, px * 0.5);
  g.font = `bold ${px * 0.2}px ${font}`; g.fillText(seal.name || "", c, px * 0.78);
  return cv.toDataURL("image/png");
}
// 印を押す（2026-10-29 平井さんの指示）：押した日に見積書の日付を合わせる（印の日付と見積書の右上の日付をそろえる）。
// 3つの印を別の日に押した時は最後に押した日になり、前の印の日付は押した日のまま
function applySeal(q, index, name, dept, now){
  q.seals[index] = { name, dept, sealedAt: now.toISOString() };
  q.date = toDateInputValue(now);
}
function sealStampInnerHTML(seal){
  const hasDept = !!seal.dept;
  return `
    ${hasDept ? `<div class="st-dept">${escapeHtml(seal.dept)}</div>` : ""}
    <div class="st-date ${hasDept?"st-line-top":""} st-line-bottom">${formatDateDots(seal.sealedAt)}</div>
    <div class="st-name">${escapeHtml(seal.name)}</div>`;
}

let toastTimer = null;
function toast(msg, isError){
  let el = document.querySelector(".toast");
  if(!el){ el = document.createElement("div"); el.className="toast"; document.body.appendChild(el); }
  el.textContent = msg;
  el.classList.toggle("error", !!isError);
  requestAnimationFrame(()=> el.classList.add("show"));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(()=> el.classList.remove("show"), 2600);
}

/* ---------- 永続化 ---------- */
const TRASH_RETENTION_DAYS = 30;
const TRASH_RETENTION_MS = TRASH_RETENTION_DAYS * 24 * 60 * 60 * 1000;
const BACKUP_RETENTION_DAYS = 14;
const BACKUP_RETENTION_MS = BACKUP_RETENTION_DAYS * 24 * 60 * 60 * 1000;
const BACKUP_HOUR = 16;
function localDateKey(d){
  return d.getFullYear() + "-" + String(d.getMonth()+1).padStart(2,"0") + "-" + String(d.getDate()).padStart(2,"0");
}
function snapshotOf(data){
  // 商品データファイル連携中は、商品データ自体がファイルとして既にバックアップされているため、
  // 日次/手動バックアップのスナップショットには含めない（巨大な配列を毎回複製しない）
  const snap = {
    settings: data.settings, products: Store.productFileActive ? [] : data.products, lineCodes: data.lineCodes,
    quotes: data.quotes, activeQuoteId: data.activeQuoteId, lastSealName: data.lastSealName
  };
  return JSON.parse(JSON.stringify(snap));
}

const Store = {
  data: null,
  productFileHandle: null,
  productFileActive: false,
  pendingProductFileHandle: null,
  productFileLastModified: null,
  // 商品データ.json から読んだ取引先一覧とライン表（保存データには入れない。保存する時はファイルへそのまま書き戻す）
  dealers: [],
  fileLineCodes: [],
  productFileExtras(){ return { dealers: this.dealers, lineCodes: this.fileLineCodes }; },
  load(){
    try{
      const raw = localStorage.getItem(STORAGE_KEY);
      if(raw){ this.data = JSON.parse(raw); this.migrate(); }
      else { this.data = defaultData(); this.save(); }
    }catch(e){
      console.error("load failed", e);
      this.data = defaultData();
    }
    this.purgeExpiredTrash();
    this.checkDailyBackup();
    return this.data;
  },
  // ほかのタブが保存したデータに手元を入れ替える（2026-11-10）。古い一覧のまま保存して、ほかのタブの取込や変更を消さないため。
  // 商品データファイルとつないでいる時は、商品の一覧だけ手元のもの（ファイルから読んだもの）を残す。壊れたデータなら何もしない。
  reloadFromOtherTab(raw){
    let next;
    try{ next = JSON.parse(raw); }catch(e){ console.error("other tab data broken", e); return false; }
    if(!next || typeof next !== "object") return false;
    const keepProducts = this.productFileActive ? this.data.products : null;
    this.data = next;
    this.migrate();
    if(keepProducts) this.data.products = keepProducts;
    return true;
  },
  migrate(){
    const d = this.data;
    if(!d.settings) d.settings = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
    if(!d.products) d.products = [];
    if(!d.quotes) d.quotes = [];
    if(!d.lineCodes) d.lineCodes = defaultLineCodes();
    if(!d.backups) d.backups = [];
    for(const k in DEFAULT_SETTINGS){ if(!(k in d.settings)) d.settings[k] = DEFAULT_SETTINGS[k]; }
    if(!d.settings.offices || !d.settings.offices.length) d.settings.offices = JSON.parse(JSON.stringify(DEFAULT_SETTINGS.offices));
    if(!d.settings.indices || !d.settings.indices.length) d.settings.indices = DEFAULT_SETTINGS.indices.slice();
    if(!d.settings.sealNames || !d.settings.sealNames.length) d.settings.sealNames = JSON.parse(JSON.stringify(DEFAULT_SETTINGS.sealNames));
    if(typeof d.lastSealName !== "string") d.lastSealName = "";
    d.quotes.forEach(q=>{
      if(!q.seals) q.seals=[null,null,null];
      if(!q.freightNotes) q.freightNotes=DEFAULT_FREIGHT.slice();
      if(q.toningEnabled===undefined) q.toningEnabled=true;
      if(q.trialSheetNote===undefined) q.trialSheetNote="";
      if(q.officeIndex===undefined) q.officeIndex=0;
      if(q.deletedAt===undefined) q.deletedAt=null;
      (q.items||[]).forEach(it=>{ const nu = unitForName(it.name); if(it.unit!==nu) it.unit=nu; });
    });
  },
  purgeExpiredTrash(){
    const now = Date.now();
    const before = this.data.quotes.length;
    this.data.quotes = this.data.quotes.filter(q=>{
      if(!q.deletedAt) return true;
      return (now - new Date(q.deletedAt).getTime()) < TRASH_RETENTION_MS;
    });
    if(this.data.quotes.length !== before) this.save();
  },
  purgeOldBackups(){
    const now = Date.now();
    const before = this.data.backups.length;
    this.data.backups = this.data.backups.filter(b=> (now - new Date(b.createdAt).getTime()) < BACKUP_RETENTION_MS);
    return this.data.backups.length !== before;
  },
  checkDailyBackup(){
    const now = new Date();
    let changed = this.purgeOldBackups();
    if(now.getHours() >= BACKUP_HOUR){
      const dateKey = localDateKey(now);
      const already = this.data.backups.some(b=> b.dateKey===dateKey && !b.manual);
      if(!already){
        this.data.backups.push({ id: uid(), dateKey, createdAt: now.toISOString(), manual:false, snapshot: snapshotOf(this.data) });
        changed = true;
      }
    }
    if(changed) this.save();
  },
  createManualBackup(){
    const now = new Date();
    this.data.backups.push({ id: uid(), dateKey: localDateKey(now), createdAt: now.toISOString(), manual:true, snapshot: snapshotOf(this.data) });
    this.purgeOldBackups();
    this.save();
  },
  restoreBackup(id){
    const b = this.data.backups.find(x=>x.id===id);
    if(!b) return false;
    const snap = JSON.parse(JSON.stringify(b.snapshot));
    this.data.settings = snap.settings;
    // 商品データファイル連携中は、スナップショットの商品データ（空）で現在のデータを消さない
    if(!this.productFileActive) this.data.products = snap.products;
    this.data.lineCodes = snap.lineCodes;
    this.data.quotes = snap.quotes;
    this.data.activeQuoteId = snap.activeQuoteId;
    this.data.lastSealName = snap.lastSealName;
    this.save();
    return true;
  },
  // 戻り値（2026-12-25）："written"＝商品データファイルに書けた／"reloaded"＝ほかの所の更新を読み直して書かなかった／"failed"＝書けなかった／"local"＝ファイルに書かない（未連携・読むだけ）
  async save(){
    let result = "local";
    // 読むだけのPCは商品データファイルに書かない（共有ファイルを古いデータで上書きしないため）
    if(this.productFileActive && this.productFileHandle && isProductFileWriter()){
      // 保存が続けて走っても、ファイルの確認と書き込みは1回ずつ順番に行う（自分の書き込みを「ほかの所の更新」と取り違えない）
      const prev = this._productWriteChain || Promise.resolve();
      let done;
      this._productWriteChain = new Promise(r => { done = r; });
      await prev;
      try{
        // 待っている間に連携を解除した・読むだけに戻した時は書かない
        if(this.productFileActive && this.productFileHandle && isProductFileWriter()){
          const handle = this.productFileHandle;
          // 前に読んだ後にほかの所（別のPC・見積スキルなど）でファイルが更新されていたら、古い一覧で上書きせずに読み直す
          const changed = this.productFileLastModified != null ? await readProductFileIfChanged(handle, this.productFileLastModified) : null;
          if(changed){
            applyProductFileData(changed);
            result = "reloaded";
            this.productFileLastModified = changed.lastModified;
            toast("商品データファイルがほかの所で更新されていたため、上書きせずに読み直しました。取込んだ直後の場合は、もう一度取込んでください", true);
            if(typeof App !== "undefined" && App.view === "products") App.render();
          }else{
            await writeProductsToFile(handle, this.data.products, this.productFileExtras());
            result = "written";
            try{ this.productFileLastModified = (await handle.getFile()).lastModified; }catch(e){}
          }
        }
      }
      catch(e){
        console.error("product file save failed", e);
        result = "failed";
        // ファイルへの書き込みに失敗した場合、products を localStorage から除外したままにすると
        // データがどこにも保存されずに消えてしまう。ファイル連携を切り離し、
        // 「再連携が必要」な状態に戻した上で、products も含めてlocalStorageに退避する。
        this.pendingProductFileHandle = this.productFileHandle;
        this.productFileHandle = null;
        this.productFileActive = false;
        toast("商品データファイルへの保存に失敗しました。ファイルとの連携が切れたため、いったんブラウザ内に保存します。「今すぐ再連携」から接続し直してください", true);
        if(typeof App !== "undefined" && App.view === "products") App.render();
      }
      finally{ done(); }
    }
    try{
      const payload = this.productFileActive ? Object.assign({}, this.data, { products: [] }) : this.data;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    }catch(e){
      console.error("save failed", e);
      // 商品データが大きすぎてlocalStorageの上限を超えた場合、商品データを除いて
      // 再保存する（見積書・設定だけは確実に守る）。商品データ自体はファイル連携が必要な状態のまま。
      if(!this.productFileActive && this.data.products.length > 0){
        try{
          const fallbackPayload = Object.assign({}, this.data, { products: [] });
          localStorage.setItem(STORAGE_KEY, JSON.stringify(fallbackPayload));
          // 連携が切れている時は【今すぐ再連携】へ案内する（2026-10-26 平井さんの指示）。一度も連携していない時は連携を案内する
          toast(this.pendingProductFileHandle
            ? "商品データファイルとの連携が切れています。左の「📦 特価マスタ（標準価格含む）」を開き、【今すぐ再連携】を押してください（見積書・設定は保存済みです）"
            : "商品データの件数が多いためブラウザには保存できませんでした（見積書・設定は保存済みです）。「特価マスタ（標準価格含む）」で商品データファイルと連携してください", true);
        }catch(e2){
          console.error("fallback save failed", e2);
          toast("保存に失敗しました（ブラウザのストレージ上限の可能性があります）", true);
        }
      } else {
        toast("保存に失敗しました（ブラウザのストレージ上限の可能性があります）", true);
      }
    }
    return result;
  }
};

/* ---------- 価格計算ロジック（新試算表シートの数式を再現） ---------- */
// 標準指数を小数2桁にそろえる。空欄・0・数字でない・小さすぎて5段にならない値（0.15未満）は「標準指数なし」（null）
function normalizeRecommendedIndex(v){
  if(v == null || v === "") return null;
  const c = Number(v);
  if(!isFinite(c) || c < 0.15) return null;
  return Math.round(c*100)/100;
}
// 指数の5段（小さい順）：真ん中は標準指数、無ければ0.75。±0.05・±0.10。
// 1.00以上（利益が出ない）の段は出さず、その分を下にずらしていつも5段にする（標準指数0.9 → 0.75〜0.95）（2026-10-21）
const PRICE_INDEX_STEP_COUNT = 5;
function priceIndexSteps(recommendedIndex){
  const rec = normalizeRecommendedIndex(recommendedIndex);
  const center = rec != null ? rec : 0.75;
  const top = Math.min(Math.round((center + 0.10)*100)/100, 0.95);
  return [4,3,2,1,0].map(k=> Math.round((top - 0.05*k)*100)/100);
}
function calcPriceCandidates(costPerKg, settings, recommendedIndex){
  const s = settings;
  const gBase = ((Number(costPerKg)||0) + s.manufacturingCostPerKg) * s.baseContainerKg + s.canFeeBase;
  const hBase = gBase * (1 + s.sgaRate);
  // 指数は5段：標準指数を真ん中に ±0.05・±0.10。標準指数が無い製品は0.75を真ん中にする（標準指数の表示はしない）（2026-10-21）
  const indices = priceIndexSteps(recommendedIndex);
  const rec = normalizeRecommendedIndex(recommendedIndex);
  const isRecommended = idx => rec != null && Math.abs(idx-rec) < 1e-9;
  const baseCandidates = indices.map(idx => ({ index: idx, price: idx > 0 ? roundUp10(hBase/idx) : 0, recommended: isRecommended(idx) }));
  const smallCandidates = baseCandidates.map(c => ({
    index: c.index,
    price: roundUp10( (c.price / s.baseContainerKg) * (s.smallContainerKg + s.smallAddKg) + s.smallAddFee ),
    recommended: c.recommended
  }));
  const bigCandidates = baseCandidates.map(c => ({
    index: c.index,
    price: roundUp10( (c.price / s.baseContainerKg) * s.bigContainerKg + s.bigAddFee ),
    recommended: c.recommended
  }));
  return { gBase, hBase, base: baseCandidates, small: smallCandidates, big: bigCandidates };
}
/* 任意の指数での単価（5段と同じ式）。標準以外の容量・指数が0以下や1以上・原価なしは null（2026-12-10） */
function priceAtIndex(costPerKg, index, capacity, settings){
  const s = settings, idx = Number(index), cost = Number(costPerKg);
  if(!isFinite(idx) || idx <= 0 || idx >= 1 || !isFinite(cost) || cost <= 0) return null;
  const hBase = ((cost + s.manufacturingCostPerKg) * s.baseContainerKg + s.canFeeBase) * (1 + s.sgaRate);
  const base = roundUp10(hBase/idx);
  if(capacity === s.baseContainerKg) return base;
  if(capacity === s.bigContainerKg) return roundUp10((base/s.baseContainerKg)*s.bigContainerKg + s.bigAddFee);
  if(capacity === s.smallContainerKg) return roundUp10((base/s.baseContainerKg)*(s.smallContainerKg + s.smallAddKg) + s.smallAddFee);
  return null;
}
/* calcPriceCandidates の結果から、容量に合う5段（16kg=base・4kg=small・18kg=big）を選ぶ */
function candidatesForCapacity(cand, capacity, s){
  return capacity === s.baseContainerKg ? cand.base : capacity === s.bigContainerKg ? cand.big : cand.small;
}
/* 単価候補の画面の「カスタム指数で計算」欄（原価リストに登録あり・なしの両方で使う） */
function customIndexFieldHtml(){
  return `
        <div class="field" style="margin-top:16px;">
          <label>カスタム指数で計算（任意の指数を自由に指定できます）</label>
          <div style="display:flex;gap:8px;align-items:center;">
            <input type="number" step="0.01" min="0.10" max="0.99" id="custom-idx" style="width:100px;">
            <button class="btn small" id="btn-custom-calc">計算</button>
          </div>
          <div id="custom-result" style="margin-top:8px;"></div>
        </div>`;
}
/* 18kg特価から16kg価格を逆算し、4kg国内缶・4kg UN缶（国内缶＋600円）の価格を出す。算出できない時はnull */
const UN_CAN_ADD_FEE = 600;
function deriveFromBigPrice(bigPrice, s){
  const big = Number(bigPrice);
  if(!isFinite(big) || big <= 0 || big <= s.bigAddFee) return null;
  const base = roundUp10((big - s.bigAddFee) / s.bigContainerKg * s.baseContainerKg);
  const small = roundUp10((base / s.baseContainerKg) * (s.smallContainerKg + s.smallAddKg) + s.smallAddFee);
  return { base, small, smallUN: small + UN_CAN_ADD_FEE };
}
/* 品目表の「18kg UN缶を算出」「4kg UN缶を算出」で足す行（2026-12-25 平井さんの指示）。
   18kg UN缶：16kg の単価から今までの式（÷16×18＋大容量換算の加算額。加算額が UNペール缶代にあたる）。4kg UN缶：4kg 国内缶の単価＋UN缶代 */
function bigUnItemFrom(src, s){
  return { code: src.code, name: src.name, capacity: s.bigContainerKg, unit: src.unit || "Kg",
           unitPrice: roundUp10((Number(src.unitPrice) / s.baseContainerKg) * s.bigContainerKg + s.bigAddFee), note: "(UN缶)" };
}
function smallUnItemFrom(src, s){
  return { code: src.code, name: src.name, capacity: s.smallContainerKg, unit: src.unit || "Kg",
           unitPrice: Number(src.unitPrice) + UN_CAN_ADD_FEE, note: "(UN缶)" };
}
// 「4kg UN缶を算出」を出すか：4kg・単価あり・この行が UN缶でなく、同じ品番の 4kg UN缶の行がまだ無い
function canCalcSmallUN(items, it, s){
  // 備考の書き方の違い（(UN缶)・（UN缶）・UN缶）も UN缶とみなす。品番は前後の空白を無視して比べる。単位 Kg の行だけ
  const isUN = x => /UN缶/.test(String((x && x.note) || "").normalize("NFKC"));
  const codeOf = x => String((x && x.code) || "").trim();
  if(!it || String(it.unit || "Kg") !== "Kg" || Number(it.capacity) !== s.smallContainerKg || !(Number(it.unitPrice) > 0) || isUN(it)) return false;
  return !(items || []).some(x=> x && codeOf(x) === codeOf(it) && Number(x.capacity) === s.smallContainerKg && isUN(x));
}
/* 同じ見積書の別の入り目（4/16/18kg）に入力した単価から、この行の入り目の価格候補を出す（2026-12-09 の指示）。
   まず16kg価格にそろえ、設定の換算ルール（4kg：÷16×(4＋smallAddKg)＋smallAddFee、18kg：÷16×18＋bigAddFee）で計算する。10円単位で切り上げ。
   元にするのは同じ品番（前後の空白は無視）・単位Kg・容量が4/16/18で自分と違い・単価>0の行（同じ容量は最初の行）。並びは元が16→18→4 */
function sameQuoteKgCandidates(items, it, s){
  if(!it || String(it.unit || "Kg") !== "Kg") return [];
  const kgs = [s.baseContainerKg, s.bigContainerKg, s.smallContainerKg];
  const cap = Number(it.capacity);
  if(!kgs.includes(cap)) return [];
  const code = String(it.code || "").trim();
  if(!code) return [];
  const smallKg = s.smallContainerKg + s.smallAddKg;
  /* 4kg の UN缶：行の備考が (UN缶) なら国内缶の価格に UN缶代を足す。元が UN缶の 4kg なら UN缶代を引いてから逆算する */
  const canOf = x => { const n = String((x && x.note) || "").trim(); return n === "(UN缶)" ? "UN" : n === "(国内缶)" ? "国内" : ""; };
  const tCan = cap === s.smallContainerKg ? canOf(it) : "";
  const toTarget = b => cap === s.baseContainerKg ? b
    : cap === s.bigContainerKg ? roundUp10((b / s.baseContainerKg) * s.bigContainerKg + s.bigAddFee)
    : roundUp10((b / s.baseContainerKg) * smallKg + s.smallAddFee) + (tCan === "UN" ? UN_CAN_ADD_FEE : 0);
  const tTag = tCan === "UN" ? "・UN缶" : tCan === "国内" ? "・国内缶" : "";
  const out = [];
  kgs.forEach(kg=>{
    if(kg === cap) return;
    const src = (items || []).find(x=> x && x !== it && String(x.code || "").trim() === code && String(x.unit || "Kg") === "Kg" && Number(x.capacity) === kg);
    const p = src ? Number(src.unitPrice) : 0;
    if(!(isFinite(p) && p > 0)) return;
    const srcUN = kg === s.smallContainerKg && canOf(src) === "UN";
    let price;
    if(kg === s.baseContainerKg){
      price = toTarget(p);
    } else {
      let b = null;
      const q = srcUN ? p - UN_CAN_ADD_FEE : p;
      if(kg === s.bigContainerKg){ const d = deriveFromBigPrice(p, s); b = d ? d.base : null; }
      else if(q > s.smallAddFee){ b = roundUp10((q - s.smallAddFee) / smallKg * s.baseContainerKg); }
      if(!(b > 0)) return;
      price = toTarget(b);
    }
    out.push({ label: `${kg}kg価格${srcUN ? "・UN缶" : ""}（${yen(p)}）から計算${tTag}`, price });
  });
  return out;
}
/* 単価欄の「価格候補から選ぶ」の一覧：別の入り目から計算した候補を先頭に、今までの候補（calcCandidates）を続ける。描画と選択で同じものを使う */
function itemCandidateList(items, it, s){
  return sameQuoteKgCandidates(items, it, s).concat((it && it.calcCandidates) || []);
}
/* 4kgの算出：16kg特価（baseMatch）を優先し、無ければ18kg特価（bigMatch）から逆算した16kg価格を基準にする。
   戻り値 {base: 18kgから逆算した16kg価格（16kg特価が基準の時はnull）, domestic: 4kg国内缶, un: 4kg UN缶（登録済みならnull）, domesticRegistered: 国内缶が条件別価格で登録済みか}
   算出できない時はnull */
function smallDerivedPrices(code, client, baseMatch, bigMatch, s){
  let base = null, domestic = null;
  if(baseMatch){
    const b = Number(baseMatch.specialPrice);
    if(isFinite(b) && b > 0) domestic = roundUp10((b / s.baseContainerKg) * (s.smallContainerKg + s.smallAddKg) + s.smallAddFee);
  } else if(bigMatch){
    const d = deriveFromBigPrice(bigMatch.specialPrice, s);
    if(d){ base = d.base; domestic = d.small; }
  }
  if(!(domestic > 0)) return null;
  const registered = findConditionalPriceCandidates(code, client, s.smallContainerKg, true);
  const unRegistered = registered.some(c=>/UN/i.test(c.label));
  const domesticReg = registered.find(c=>/国内/.test(c.label) && isFinite(c.price) && c.price > 0);
  return {
    base, domestic,
    un: unRegistered ? null : (domesticReg ? domesticReg.price : domestic) + UN_CAN_ADD_FEE,
    domesticRegistered: !!domesticReg
  };
}
function approvalLevel(index, settings){
  const maxNormal = Math.max(...settings.indices);
  if(index <= maxNormal + 1e-9) return null;
  if(index <= settings.managerApprovalIndex + 1e-9) return "課長判断が必要です";
  return "副部長以上の判断が必要です";
}

/* ---------- ラインコード（新指数・最低価格）マッチング ---------- */
function extractParenCodes(productCode){
  const text = productCode || "";
  const re = /[(（]([^)）]*)[)）]/g;
  const out = [];
  let m;
  while((m = re.exec(text))){
    const inner = m[1].trim();
    if(inner) out.push(inner);
  }
  return out;
}
function normalizeForSearch(s){
  // 検索時に全角/半角の違いを無視するため、NFKCで正規化する
  // （全角英数字→半角、半角カタカナ→全角カタカナに揃う）
  return String(s||"").normalize("NFKC").toLowerCase();
}
function matchLineCode(productCode, lineCodes){
  const code = (productCode||"").trim();
  // 品番本体だけでなく、括弧内に記載されたラインコード（例: SP26-11641（GR33-））も候補にする
  const candidates = [code, ...extractParenCodes(code)];
  // 末尾が英字だけのライン（例「EC-XX00-M」）は、番号のすぐ後ろにその英字が付く品番（EC-XX00-1111M・XX79-1371SN-N1）に当て、
  // 普通の前方一致のラインより優先する（2026-12-25 平井さんの指示）。それぞれの中では長いものを選ぶ
  let best = null, bestSuffix = null;
  for(const lc of (lineCodes||[])){
    if(!lc.code) continue;
    const sm = /^(.*-)([A-Za-z]+)$/.exec(lc.code);
    for(const cand of candidates){
      if(sm){
        const rest = cand.startsWith(sm[1]) ? cand.slice(sm[1].length) : null;
        if(rest !== null && lineSuffixMatches(rest, sm[2]) && (!bestSuffix || lc.code.length > bestSuffix.code.length)) bestSuffix = lc;
      }
      // 頭が一致する品番（括弧の中にラインコードそのものを書いた「SP26-00001（EC-XX00-M）」など）は、今までどおり普通の候補にもする
      if(cand.startsWith(lc.code) && (!best || lc.code.length > best.code.length)) best = lc;
    }
  }
  return bestSuffix || best;
}
// 「1111M」「1371SN-N1」のように、数字のすぐ後ろに英字 suffix が付き、その後ろが英字でない（または終わり）か
function lineSuffixMatches(rest, suffix){
  const m = /^\d+([A-Za-z]+)/.exec(rest);
  return !!m && m[1].toUpperCase() === suffix.toUpperCase();
}
// 品名の前にライン名（指数・最低価格のライン名。例 EC-GPX79-14908 → 「ｴｺﾊｲｳﾚｯｸｽP ｸﾞﾗﾝﾃﾞﾎﾞｰﾙ GOLD IT」）を付ける（2026-10-19 平井さんの指示）。
/* ---------- 品番が誤っている時の品番候補（2026-10-21）。アプリと見積スキル（quote_tool.js）で共用 ---------- */
// 比べるための文字：全角半角・大文字小文字・「GB #3」の空白の違いを無くす
function codeNorm(s){ return String(s||"").normalize("NFKC").toUpperCase().replace(/\s+/g, " ").replace(/\s*#\s*/g, "#").trim(); }
// ライン名（長い順）。同じ lineCodes の配列なら1回だけ作る（2万件の照合で毎回作り直さない）
const _codeLineNamesCache = new WeakMap();
function codeLineNames(lineCodes){
  const lcs = lineCodes || [];
  if(typeof lcs === "object" && _codeLineNamesCache.has(lcs)) return _codeLineNamesCache.get(lcs);
  const names = lcs.map(lc=> codeNorm(lc.name)).filter(Boolean).sort((a, b)=> b.length - a.length);
  if(typeof lcs === "object") _codeLineNamesCache.set(lcs, names);
  return names;
}
// 比べるための品名：codeNorm したうえで、先頭のライン名（ハイウレックスP 等）を外す
function codeNameKey(name, lineCodes){
  let s = codeNorm(name);
  for(const ln of codeLineNames(lineCodes)){
    if(s === ln){ s = ""; break; }
    if(s.startsWith(ln + " ")){ s = s.slice(ln.length + 1).trim(); break; }
  }
  return s;
}
// 品名の点（比べる用の品名どうし）：完全一致100、語の重なり（お客様側の語の70%以上かつ2語以上）60、それ以外0
function codeNameKeyScore(a, b){
  if(!a || !b) return 0;
  if(a.replace(/ /g, "") === b.replace(/ /g, "")) return 100;
  const ta = a.split(" "), tb = new Set(b.split(" "));
  const hit = ta.filter(w=> tb.has(w)).length;
  return (hit >= 2 && hit / ta.length >= 0.7) ? 60 : 0;
}
function codeNameScore(reqName, entryName, lineCodes){
  return codeNameKeyScore(codeNameKey(reqName, lineCodes), codeNameKey(entryName, lineCodes));
}
// 品番の点：書き方違い（記号・空白の違い、または「-」で区切った末尾の一致＝先頭の EC- 等の省略。2区切り以上）80、
// 同じ系統（最後の「-」まで）で末尾の文字1文字違い40・2文字違い20
function codeCodeScore(reqCode, entryCode){
  const ra = codeNorm(reqCode), ea = codeNorm(entryCode);
  const k = s=> s.replace(/[^0-9A-Z]/g, "");
  const rk = k(ra), ek = k(ea);
  if(!rk || !ek) return null;
  if(rk === ek) return { score: 80, reason: "品番の書き方違い" };
  const segs = s=> s.split(/[-\s]+/).map(k).filter(Boolean);
  const rs = segs(ra), es = segs(ea);
  const tailMatch = (x, y)=> x.length >= 2 && y.length > x.length && y.slice(y.length - x.length).join("-") === x.join("-");
  if(tailMatch(rs, es) || tailMatch(es, rs)) return { score: 80, reason: "品番の書き方違い" };
  const ri = ra.lastIndexOf("-"), ei = ea.lastIndexOf("-");
  if(ri < 0 || ei < 0 || ra.slice(0, ri) !== ea.slice(0, ei)) return null;
  const rr = ra.slice(ri + 1), er = ea.slice(ei + 1);
  if(rr.length !== er.length) return null;
  let diff = 0;
  for(let i = 0; i < rr.length; i++) if(rr[i] !== er[i]) diff++;
  if(diff === 1) return { score: 40, reason: "品番が1文字違い" };
  if(diff === 2) return { score: 20, reason: "品番が2文字違い" };
  return null;
}
// 登録側の比べる用の品名。同じ entries の配列なら1回だけ作る（見積スキルが複数の品番を続けて照合する時に使い回す）
const _codeEntryKeyCache = new WeakMap();
function codeEntryKeys(entries, lineCodes){
  const hit = _codeEntryKeyCache.get(entries);
  if(hit && hit.lineCodes === lineCodes) return hit.keys;
  const keys = entries.map(e=> ({ code: codeNorm(e.code), name: codeNameKey(e.name, lineCodes) }));
  _codeEntryKeyCache.set(entries, { lineCodes, keys });
  return keys;
}
// お客様の品番・品名から、登録の品番（entries：本体品番ごとに {code,name}）の候補を点数順に最大5件。
// お客様の品番と同じ品番は含めない（登録ありの判定は呼ぶ側で行う）。
// 1語だけの品名（「ブラック」等）の一致は、品番も近い時だけ点にする（同名の製品が多く、品名だけでは決め手にならない）
function rankCodeCandidates(reqCode, reqName, entries, lineCodes){
  const list = entries || [];
  const keys = codeEntryKeys(list, lineCodes);
  const same = codeNorm(reqCode);
  const reqKey = codeNameKey(reqName, lineCodes);
  const oneWord = reqKey.split(" ").filter(Boolean).length < 2;
  const out = [];
  for(let i = 0; i < list.length; i++){
    const e = list[i], ek = keys[i];
    if(ek.code === same) continue;
    const cs = codeCodeScore(reqCode, e.code);
    let ns = codeNameKeyScore(reqKey, ek.name);
    if(ns && oneWord && !cs) ns = 0;
    const reasons = [];
    if(ns === 100) reasons.push("品名が一致"); else if(ns === 60) reasons.push("品名がほぼ一致");
    let score = ns;
    if(cs){ score += cs.score; reasons.push(cs.reason); }
    if(score > 0) out.push({ code: e.code, name: e.name, score, reasons, _cs: cs ? cs.score : 0 });
  }
  out.sort((a, b)=> (b.score - a.score) || (b._cs - a._cs) || (a.code < b.code ? -1 : a.code > b.code ? 1 : 0));
  return out.slice(0, 5).map(({ _cs, ...c })=> c);
}

// 品目を新しく作る時だけ使う（今ある見積書の品目は変えない）。すでにライン名で始まる品名（改行・全角半角の違いは無視）には付けない
// lineCodes を省くとアプリのラインコード（指数・最低価格）を使う。見積スキル（quote_tool.js）は既定のラインコードを渡す
function lineNamePrefixed(code, name, lineCodes){
  const nm = String(name||"");
  const lcs = lineCodes || (Store.data && Store.data.lineCodes) || [];
  const lm = code ? matchLineCode(code, lcs) : null;
  const ln = lm && String(lm.name||"").trim();
  if(!ln) return nm;
  const squash = s => normalizeForSearch(s).replace(/\s+/g, "");
  if(squash(nm).startsWith(squash(ln))) return nm;
  return nm.trim() ? `${ln}\n${nm}` : ln;   // 1行目にライン名、2行目に品名（2026-10-19 平井さんの指示）
}
// 今ある見積書に品目を足す時の品名：同じ品番の行があればその品名に合わせる（ライン名の有無で表記がずれず、見積書で1つにまとまるように）
function itemNameForQuote(q, code, name){
  const c = String(code||"").trim();
  const same = (q && q.items || []).find(x=> x && String(x.code||"").trim() === c);
  return same ? same.name : lineNamePrefixed(code, name);
}
// 見積書の枠（品番・品名のセル）を同じにまとめる判定（2026-11-16 平井さんの依頼）。前後の空白・改行（CRLF 含む）は無視する。
// 品番の途中の改行（「SP26-10594\n(EC-P79-)」など）は変えない。画面・印刷・PDF（renderQuoteSheetHTML）と Excel 出力で共通
function sameQuoteItem(a, b){
  const n = v => String(v == null ? "" : v).replace(/\r\n/g, "\n").trim();
  return n(a && a.code) === n(b && b.code) && n(a && a.name) === n(b && b.name);
}
// 見積書に出す品番・品名（前後の空白・改行を取る。入力された値そのものは書き換えない）
function quoteCellText(v){ return String(v == null ? "" : v).replace(/\r\n/g, "\n").trim(); }
// 商品データに登録された品名（品番の前後の空白は無視。品名が空の登録は飛ばして、最初の品名）
function registeredProductName(code, products){
  const c = String(code == null ? "" : code).trim();
  if(!c) return "";
  const p = (products || []).find(x => x && String(x.code || "").trim() === c && String(x.name || "").trim());
  return p ? String(p.name).trim() : "";
}
// 編集画面で品番を入れ終えた時に、品名が空の行へ入れる品名（2026-11-16）。同じ品番の別の行に品名があればそれに合わせ、
// 無ければ商品データの登録の品名（ライン名の決まりは lineNamePrefixed のまま）。登録も無ければ空（ライン名があればライン名）
function autoNameForItem(q, it, products, lineCodes){
  const c = String(it && it.code || "").trim();
  const other = (q && q.items || []).find(x => x && x !== it && String(x.code || "").trim() === c && String(x.name || "").trim());
  if(other) return other.name;
  return lineNamePrefixed(it && it.code, registeredProductName(c, products), lineCodes);
}
function applyLineNames(items){
  return (items||[]).map(it=> it ? Object.assign({}, it, { name: lineNamePrefixed(it.code, it.name) }) : it);
}
// 単価欄の下に出す価格候補（自動作成の見積書・硬化剤/シンナーの他支店価格など）を、1つのプルダウンにまとめる。
// 「原価820.07円/kg×指数0.62」のように共通する原価の部分は見出しに1回だけ出し、各候補は「指数0.62：¥42,660」と短くする。
function candidateSelectHtml(cands){
  const COST_RE = /^原価([\d.,]+)円\/kg×/;
  const costs = new Set(cands.map(c=>{ const m = COST_RE.exec(c.label||""); return m ? m[1] : null; }));
  const commonCost = (costs.size === 1 && !costs.has(null)) ? [...costs][0] : null;
  const options = cands.map((c,ci)=>{
    const label = candidateOptionLabel(commonCost ? String(c.label||"").replace(COST_RE, "") : String(c.label||""));
    return `<option value="${ci}">${escapeHtml(label)}：${yen(c.price)}</option>`;
  }).join("");
  const head = `価格候補から選ぶ（${commonCost ? `原価${commonCost}円/kg・` : ""}${cands.length}件）`;
  return `<select class="cand-select" data-act="apply-calc-candidate-select" title="選ぶとその単価が入ります">
    <option value="">${escapeHtml(head)}</option>${options}</select>`;
}
/* 単価未登録の品目に、特価マスタの条件別の価格（国内缶／UN缶など）を価格候補として先頭に付ける */
function addConditionalCandidatesToItem(it, p, cap){
  if(!it || !it.priceWarning) return;
  const cands = findConditionalPriceCandidates(p.code, p.client, cap, /UN/i.test(it.note || ""));
  if(cands.length) it.calcCandidates = cands.concat(it.calcCandidates || []);
}
/* 4kgの特価が無い時、基準の16kg価格（16kg特価を優先、無ければ18kg特価からの逆算）から、4kgの候補（国内缶・UN缶＝国内缶＋600円）を付ける。
   UN缶の価格が条件別価格として登録済みなら、算出のUN缶候補は付けない */
function addBigDerivedCandidates(baseItem, smallItem, baseMatch, smallMatch, bigMatch, p, s){
  if(smallMatch) return;
  const d = smallDerivedPrices(p.code, p.client, baseMatch, bigMatch, s);
  if(!d) return;
  const fromBig = d.base !== null;
  if(fromBig){
    baseItem.calcCandidate = d.base;
    baseItem.calcCandidateLabel = `${s.bigContainerKg}KG特価より算出`;
  }
  const add = [];
  if(fromBig && !d.domesticRegistered) add.push({ label: `国内缶（${s.baseContainerKg}KG算出価格より）`, price: d.domestic });
  // 国内缶の価格が登録済みなら、それを基準にUN缶（＋600円）を出す
  if(d.un !== null) add.push({ label: `UN缶（国内缶＋¥${UN_CAN_ADD_FEE}）`, price: d.un });
  if(add.length) smallItem.calcCandidates = add.concat(smallItem.calcCandidates || []);
}
/* 価格候補を選んだ時の備考。UN缶の候補なら「(UN缶)」、国内缶の候補なら「(国内缶)」に切り替える（手で書いた備考は変えない） */
function noteForChosenCandidate(note, label){
  const cur = String(note || "").trim();
  if(cur !== "" && cur !== "(国内缶)" && cur !== "(UN缶)") return note;
  // 「4kg価格・UN缶（¥…）から計算」の元の缶は備考に使わない（行の缶は末尾の「・UN缶」「・国内缶」で決める）
  const l = String(label || "").replace(/^\d+kg価格[^（]*（[^）]*）から計算/, "");
  if(/UN缶/.test(l)) return "(UN缶)";
  if(/国内缶/.test(l)) return "(国内缶)";
  return note;
}
function lineHintHtml(code){
  const lm = matchLineCode(code, Store.data.lineCodes);
  if(!lm) return "";
  return `標準指数 <strong>${lm.newIndex}</strong>（${escapeHtml(lm.name)}・${escapeHtml(lm.code)}）`;
}
/* 特価/標準価格マスタでは「0」が「未設定」の意味で使われているため、0円は実際の記録された価格とみなさない */
function hasRecordedPrice(v){
  return v!==undefined && v!=="" && Number(v)!==0;
}
function findSpecialPriceEntry(code, client, capacityKg){
  const trimmedCode = (code||"").trim();
  return Store.data.products.find(x=>
    x.code.trim()===trimmedCode &&
    (x.client||"")===(client||"") &&
    Number(x.specialKg)===Number(capacityKg) &&
    hasRecordedPrice(x.specialPrice)
  );
}
/* 条件別の価格（特価マスタの特価1〜5・条件1〜5）の表記。アプリ内のすべての場面でこの表記にする（2026-10-11 平井さんの指示。「条件付き」→「要再見積り」に変更）。
   条件名（国内缶・UN缶など）があれば後ろに付ける */
const COND_PRICE_HEAD = "要再見積り（旧特価15%UP済み価格";   // 閉じかっこの前まで（備考で「：金額」を足すため）
const COND_PRICE_PREFIX = COND_PRICE_HEAD + "）";
function condPriceText(cond){
  const c = String(cond || "").trim();
  return (c === "特価欄空・条件付き" || c === "条件あり") ? "" : c;
}
function condPriceLabel(cond){ return COND_PRICE_PREFIX + condPriceText(cond); }
// 以前に作った見積書・自動処理が書いた古い表記「条件付き価格（○○）」も、表示するときに新しい表記にする
// 呼び名を「推奨指数」から「標準指数」に変えた（2026-12-16）。保存済みの古いラベルも新しい呼び名で表示する
const OLD_RECOMMENDED_LABEL = /（推奨・新指数）|推奨（新指数）/g;
function displayCandidateLabel(label){
  return String(label || "")
    .replace(OLD_RECOMMENDED_LABEL, "（標準指数）")
    .replace(/^条件付き価格（(.*)）$/, (m, c)=> condPriceLabel(c))
    .replace(/^条件付き（旧特価15%UP済み価格）/, COND_PRICE_PREFIX);
}

/* 「参考：他社価格」：同じ品番・同じ容量の、他のお客様の価格。
   宛先と同じ会社の別支店を先頭に、その他は安い順、標準価格は最後。宛先と全く同じ取引先は除く。 */
let _otherPriceIdx = null, _otherPriceIdxSrc = null, _otherPriceIdxLen = -1;
function otherPriceIndex(){
  // 配列の差し替え（全て置き換え）と、行の追加（マージ）のどちらでも作り直す
  if(_otherPriceIdxSrc !== Store.data.products || _otherPriceIdxLen !== Store.data.products.length){
    _otherPriceIdx = new Map();
    for(const p of Store.data.products){
      const key = String(p.code || "").trim() + "|" + Number(p.specialKg);
      if(!_otherPriceIdx.has(key)) _otherPriceIdx.set(key, []);
      _otherPriceIdx.get(key).push(p);
    }
    _otherPriceIdxSrc = Store.data.products;
    _otherPriceIdxLen = Store.data.products.length;
  }
  return _otherPriceIdx;
}
function findOtherClientPrices(code, capacityKg, client){
  const rows = otherPriceIndex().get(String(code || "").trim() + "|" + Number(capacityKg)) || [];
  const out = [], seen = new Set();
  let std = 0;
  for(const x of rows){
    if(!std && hasRecordedPrice(x.standardPrice)) std = Number(x.standardPrice);
    if((x.client || "") === (client || "")) continue;
    let prices, note, isCond = false;
    if(hasRecordedPrice(x.specialPrice)){ prices = [{ label: "", price: Number(x.specialPrice) }]; note = x.note || ""; }
    else if(Array.isArray(x.alternatives) && x.alternatives.length){
      // 特価欄は0円のまま出し、旧特価15%UP済みの価格は備考に「要再見積り（旧特価15%UP済み価格：国内缶 ¥15,530／UN缶 ¥16,100）」の形で入れる
      const alts = x.alternatives.map(a=>({ label: condPriceText(a.condition), price: Number(a.price) })).filter(a=> a.price > 0);
      if(!alts.length) continue;
      isCond = true;
      prices = [{ label: "", price: 0, sortPrice: Math.min(...alts.map(a=>a.price)) }];
      note = COND_PRICE_HEAD + "：" + alts.map(a=>(a.label ? a.label + " " : "") + yen(a.price)).join("／") + "）";
    } else continue;
    // 条件別の価格の行は価格が0なので、備考（価格の中身）でも区別する
    const dupKey = (x.client || "") + "|" + prices.map(p=>p.label + p.price).join(",") + (isCond ? "|" + note : "");
    if(seen.has(dupKey)) continue;   // 同じ取引先・同じ価格の重複行は1件にまとめる
    seen.add(dupKey);
    out.push({ client: x.client || "", prices, note, sameCompany: !!client && isSimilarClientName(x.client, client),
               isStandard: false, sortPrice: Math.min(...prices.map(p=>p.sortPrice ?? p.price)) });
  }
  out.sort((a, b)=> (b.sameCompany - a.sameCompany) || (a.sortPrice - b.sortPrice));
  // 他のお客様の価格が無くても、標準価格があれば出す（2026-12-25 平井さんの指示）
  if(std) out.push({ client: "標準価格", prices: [{ label: "", price: std }], note: "", sameCompany: false, isStandard: true, sortPrice: std });
  return out;
}
// 「参考：他社価格」のポップアップを出す位置（画面基準）。品目表の枠は横スクロールのため、枠の中に置くと切れてしまう。
// 印の右端にそろえて下に出し、下に入りきらなければ上に出す。左右は画面から8pxの内側に収める。
function tashaPopupPosition(btnRect, popW, popH, viewW, viewH){
  const gap = 6, margin = 8;
  const left = Math.max(margin, Math.min(btnRect.right - popW, viewW - popW - margin));
  const below = btnRect.bottom + gap;
  const top = (below + popH > viewH - margin && btnRect.top - gap - popH >= margin) ? btnRect.top - gap - popH : below;
  return { left, top };
}
/* 価格候補の一覧（プルダウン）の中の表記。「要再見積り」は付けず「旧特価15%UP済み価格 国内缶」の形にする（2026-10-11 平井さんの指示。他の場所の表記は変えない） */
function candidateOptionLabel(label){
  const l = displayCandidateLabel(label);
  if(!l.startsWith(COND_PRICE_PREFIX)) return l;
  const cond = l.slice(COND_PRICE_PREFIX.length);
  return "旧特価15%UP済み価格" + (cond ? " " + cond : "");
}
// メールから作成の確認画面の「単価の状況」に出す条件別の価格（先頭の候補）
function mailCondTagText(kg, cond){ return `${kg}kg ${cond[0].label} ${yen(cond[0].price)}`; }
// 品目表の「操作」の枠に出す「参考：他社価格」の印と、カーソルを合わせると出る一覧（他社価格が無い行は空）
function otherPriceButtonHtml(item, client){
  const code = String(item.code || "").trim();
  if(!code) return "";
  const list = findOtherClientPrices(code, item.capacity, client);
  if(!list.length) return "";
  const others = list.filter(o=>!o.isStandard).length;
  const rows = list.map(o=>`
    <tr class="${o.sameCompany ? "same" : o.isStandard ? "std" : ""}">
      <td>${escapeHtml(o.client)}${o.sameCompany ? '<span class="tag">同じ会社</span>' : ""}</td>
      <td class="p">${o.prices.map(p=>`${p.label ? escapeHtml(p.label) + " " : ""}${yen(p.price)}`).join("<br>")}</td>
      <td>${escapeHtml(o.note)}</td>
    </tr>`).join("");
  return `<span class="tasha-wrap">
    <button type="button" class="tasha-btn" data-act="tasha-toggle">参考：他社価格</button>
    <div class="tasha-pop">
      <h4>${escapeHtml(code)}　${escapeHtml(String(item.capacity))}kg ${others ? `の他のお客様の価格（${others}件）` : "の標準価格"}</h4>
      <table><colgroup><col class="c1"><col class="c2"><col class="c3"></colgroup>
        <thead><tr><th>取引先</th><th style="text-align:right;">価格</th><th>備考</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <div class="foot">同じ会社（支店違い）を先頭に、その他は安い順。特価マスタ（標準価格含む）の登録内容です。</div>
    </div>
  </span>`;
}

/* 特価欄が空で、条件別の価格（特価マスタの特価1〜5・条件1〜5）が登録されている場合の価格候補。
   UN缶指定ならUN缶、そうでなければ国内缶の価格を先頭にする */
function findConditionalPriceCandidates(code, client, capacityKg, un){
  const trimmedCode = (code||"").trim();
  const row = Store.data.products.find(x=>
    x.code.trim()===trimmedCode &&
    (x.client||"")===(client||"") &&
    Number(x.specialKg)===Number(capacityKg) &&
    Array.isArray(x.alternatives) && x.alternatives.length
  );
  if(!row) return [];
  const list = row.alternatives.map(a=>({ label: condPriceLabel(a.condition), price: Number(a.price) }));
  const first = un ? /UN/i : /国内/;
  return list.sort((x, y)=> first.test(y.label) - first.test(x.label));
}
/* ---------- 硬化剤（基準容量4KG・小容量1KG）専用ロジック ---------- */
function isHardener(p){
  if(typeof p === "string") return /硬化剤/.test(p);
  return /硬化剤/.test((p && p.name) || "") || /硬化剤/.test((p && p.note) || "");
}
function coreClientName(name){
  const s = (name||"").replace(/【[^】]*】/g, "");
  const tokens = s.split(/[　\s]+/).filter(Boolean);
  const isLegalEntityToken = t => /^(株式会社|有限会社|合同会社|㈱|\(株\)|（株）)$/.test(t);
  const isBranchToken = t => /(営業所|支店|支社|工場|出張所|事業所|センター)$/.test(t);
  return tokens.filter(t => !isLegalEntityToken(t) && !isBranchToken(t)).join("");
}
function isSimilarClientName(a, b){
  const ca = coreClientName(a), cb = coreClientName(b);
  if(!ca || !cb) return false;
  return ca===cb || ca.includes(cb) || cb.includes(ca);
}
/* 指定の品番・容量について、標準価格と、取引先名が似ている取引先（他支店等）の特価を、それぞれ候補として全て返す */
function findSimilarClientPriceCandidates(code, capacityKg, client){
  const trimmedCode = (code||"").trim();
  const results = [];
  const std = Store.data.products.find(x=>
    x.code.trim()===trimmedCode && Number(x.specialKg)===Number(capacityKg) &&
    hasRecordedPrice(x.standardPrice)
  );
  if(std) results.push({ price: Number(std.standardPrice), label: "標準価格" });
  const seen = new Set();
  Store.data.products.forEach(x=>{
    if(x.code.trim()!==trimmedCode || Number(x.specialKg)!==Number(capacityKg)) return;
    if(!hasRecordedPrice(x.specialPrice)) return;
    if((x.client||"")===(client||"")) return;
    if(!isSimilarClientName(x.client, client)) return;
    const key = (x.client||"")+"|"+x.specialPrice;
    if(seen.has(key)) return;
    seen.add(key);
    results.push({ price: Number(x.specialPrice), label: `${x.client||"取引先"}の特価` });
  });
  return results;
}
/* 4KGの硬化剤から1KGの価格候補を探す（標準価格＋取引先名が似ている取引先の特価） */
function findHardener1kgCandidates(p){
  return findSimilarClientPriceCandidates(p.code, 1, p.client);
}
function getMinPrice(product, lineMatch, capacityKg, settings){
  if(capacityKg === settings.smallContainerKg) return settings.minPrice4kg || 0;
  if(!lineMatch || capacityKg !== settings.baseContainerKg) return 0;
  const note = (product && product.note) || "";
  const isMetallic = /メタリック/.test(note);
  const isEnamel = /エナメル/.test(note);
  if(isMetallic && lineMatch.minMetallic16) return lineMatch.minMetallic16;
  if(isEnamel && lineMatch.minEnamel16) return lineMatch.minEnamel16;
  return Math.max(lineMatch.minEnamel16||0, lineMatch.minMetallic16||0);
}

/* ---------- CSV パース / 生成 ---------- */
function parseCsv(text){
  text = text.replace(/^﻿/, "");
  const rows = [];
  let row = [], field = "", inQuotes = false;
  for(let i=0;i<text.length;i++){
    const c = text[i];
    if(inQuotes){
      if(c === '"'){
        if(text[i+1] === '"'){ field += '"'; i++; }
        else inQuotes = false;
      } else field += c;
    } else {
      if(c === '"') inQuotes = true;
      else if(c === ","){ row.push(field); field=""; }
      else if(c === "\n"){ row.push(field); rows.push(row); row=[]; field=""; }
      else if(c === "\r"){ /* skip */ }
      else field += c;
    }
  }
  if(field.length || row.length){ row.push(field); rows.push(row); }
  return rows.filter(r => r.some(f => f !== ""));
}
function toCsvField(v){
  v = String(v ?? "");
  if(/[",\n]/.test(v)) return '"' + v.replace(/"/g,'""') + '"';
  return v;
}
function buildProductsCsv(products){
  const header = ["品番","品名","Kg","特価","取引先","原価","標準価格","備考"];
  const lines = [header.map(toCsvField).join(",")];
  for(const p of products){
    lines.push([p.code, p.name, p.specialKg??"", p.specialPrice??"", p.client||"", p.costPerKg, p.standardPrice??"", p.note||""].map(toCsvField).join(","));
  }
  return "﻿" + lines.join("\r\n");
}
function downloadFile(filename, content, mime){
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click();
  setTimeout(()=>{ document.body.removeChild(a); URL.revokeObjectURL(url); }, 500);
}

/* ---------- 共有フォルダ（File System Access API）---------- */
const FS_ACCESS_SUPPORTED = typeof window.showDirectoryPicker === "function";
const DIR_HANDLE_DB_NAME = "mitsumoriApp_dirHandles";
const DIR_HANDLE_STORE = "handles";
const DIR_HANDLE_KEY = "quotesExportFolder";

function openHandleDb(){
  return new Promise((resolve, reject)=>{
    const req = indexedDB.open(DIR_HANDLE_DB_NAME, 1);
    req.onupgradeneeded = ()=> req.result.createObjectStore(DIR_HANDLE_STORE);
    req.onsuccess = ()=> resolve(req.result);
    req.onerror = ()=> reject(req.error);
  });
}
async function saveDirHandle(handle){
  const db = await openHandleDb();
  return new Promise((resolve, reject)=>{
    const tx = db.transaction(DIR_HANDLE_STORE, "readwrite");
    tx.objectStore(DIR_HANDLE_STORE).put(handle, DIR_HANDLE_KEY);
    tx.oncomplete = ()=> resolve();
    tx.onerror = ()=> reject(tx.error);
  });
}
async function loadDirHandle(){
  const db = await openHandleDb();
  return new Promise((resolve, reject)=>{
    const tx = db.transaction(DIR_HANDLE_STORE, "readonly");
    const req = tx.objectStore(DIR_HANDLE_STORE).get(DIR_HANDLE_KEY);
    req.onsuccess = ()=> resolve(req.result || null);
    req.onerror = ()=> reject(req.error);
  });
}
async function clearDirHandle(){
  const db = await openHandleDb();
  return new Promise((resolve, reject)=>{
    const tx = db.transaction(DIR_HANDLE_STORE, "readwrite");
    tx.objectStore(DIR_HANDLE_STORE).delete(DIR_HANDLE_KEY);
    tx.oncomplete = ()=> resolve();
    tx.onerror = ()=> reject(tx.error);
  });
}
async function ensureDirPermission(handle){
  const opts = { mode: "readwrite" };
  if((await handle.queryPermission(opts)) === "granted") return true;
  if((await handle.requestPermission(opts)) === "granted") return true;
  return false;
}

/* ---------- 自動取込フォルダ（ここに置かれた見積書JSONを起動時などに自動でマージする）---------- */
const AUTO_IMPORT_HANDLE_KEY = "quotesAutoImportFolder";
const AUTO_IMPORT_DONE_DIR = "取込済み";
const ATTACH_REQUEST_DIR = "添付依頼";   // 「返信下書きにPDFを添付」の依頼ファイル置き場（自動取込フォルダの中）
async function saveAutoImportHandle(handle){
  const db = await openHandleDb();
  return new Promise((resolve, reject)=>{
    const tx = db.transaction(DIR_HANDLE_STORE, "readwrite");
    tx.objectStore(DIR_HANDLE_STORE).put(handle, AUTO_IMPORT_HANDLE_KEY);
    tx.oncomplete = ()=> resolve();
    tx.onerror = ()=> reject(tx.error);
  });
}
async function loadAutoImportHandle(){
  const db = await openHandleDb();
  return new Promise((resolve, reject)=>{
    const tx = db.transaction(DIR_HANDLE_STORE, "readonly");
    const req = tx.objectStore(DIR_HANDLE_STORE).get(AUTO_IMPORT_HANDLE_KEY);
    req.onsuccess = ()=> resolve(req.result || null);
    req.onerror = ()=> reject(req.error);
  });
}
// 取込み済みのファイルを「取込済み」サブフォルダへ移す（同名があっても上書きしないよう日時を付ける）
async function moveToDoneDir(dirHandle, fileHandle, text){
  const done = await dirHandle.getDirectoryHandle(AUTO_IMPORT_DONE_DIR, { create: true });
  const stamp = new Date().toISOString().replace(/[-:]/g,"").replace("T","_").slice(0,15);
  const newName = `${stamp}_${fileHandle.name}`;
  if(typeof fileHandle.move === "function"){
    try{ await fileHandle.move(done, newName); return; }catch(e){ /* 下のコピー方式で再試行 */ }
  }
  const dst = await done.getFileHandle(newName, { create: true });
  const w = await dst.createWritable();
  await w.write(text);
  await w.close();
  await dirHandle.removeEntry(fileHandle.name);
}

/* ---------- 特価マスタの自動更新フォルダ（新しい特価マスタが置かれたら商品データを自動で更新する）---------- */
const MASTER_FOLDER_HANDLE_KEY = "masterFolder";
// 「特価マスタ_260916_13時00分.xlsx」形式。Excelの一時ファイル（~$で始まる）は対象外
const MASTER_FILE_NAME_RE = /^特価マスタ_(\d{6})_(\d{2})時(\d{2})分\.xlsx$/i;
async function saveMasterFolderHandle(handle){
  const db = await openHandleDb();
  return new Promise((resolve, reject)=>{
    const tx = db.transaction(DIR_HANDLE_STORE, "readwrite");
    tx.objectStore(DIR_HANDLE_STORE).put(handle, MASTER_FOLDER_HANDLE_KEY);
    tx.oncomplete = ()=> resolve();
    tx.onerror = ()=> reject(tx.error);
  });
}
async function loadMasterFolderHandle(){
  const db = await openHandleDb();
  return new Promise((resolve, reject)=>{
    const tx = db.transaction(DIR_HANDLE_STORE, "readonly");
    const req = tx.objectStore(DIR_HANDLE_STORE).get(MASTER_FOLDER_HANDLE_KEY);
    req.onsuccess = ()=> resolve(req.result || null);
    req.onerror = ()=> reject(req.error);
  });
}
async function queryReadPermissionSilent(handle){
  try{ return (await handle.queryPermission({ mode: "read" })) === "granted"; }
  catch(e){ return false; }
}
async function ensureReadPermission(handle){
  if(await queryReadPermissionSilent(handle)) return true;
  return (await handle.requestPermission({ mode: "read" })) === "granted";
}
// フォルダ内で、ファイル名の日時（YYMMDD_HH時MM分）が一番新しい特価マスタを返す（見積スキルの選び方と同じ）
async function findLatestMasterFile(dirHandle){
  let best = null, bestKey = "";
  for await (const entry of dirHandle.values()){
    if(entry.kind !== "file") continue;
    const m = MASTER_FILE_NAME_RE.exec(entry.name);
    if(!m) continue;
    const key = m[1] + m[2] + m[3];
    if(key > bestKey){ bestKey = key; best = entry; }
  }
  return best;
}

/* ---------- 商品データファイル（特価/原価管理リストの永続化先、File System Access API）---------- */
const PRODUCT_FILE_HANDLE_KEY = "productDataFile";
async function saveProductFileHandle(handle){
  const db = await openHandleDb();
  return new Promise((resolve, reject)=>{
    const tx = db.transaction(DIR_HANDLE_STORE, "readwrite");
    tx.objectStore(DIR_HANDLE_STORE).put(handle, PRODUCT_FILE_HANDLE_KEY);
    tx.oncomplete = ()=> resolve();
    tx.onerror = ()=> reject(tx.error);
  });
}
async function loadProductFileHandle(){
  const db = await openHandleDb();
  return new Promise((resolve, reject)=>{
    const tx = db.transaction(DIR_HANDLE_STORE, "readonly");
    const req = tx.objectStore(DIR_HANDLE_STORE).get(PRODUCT_FILE_HANDLE_KEY);
    req.onsuccess = ()=> resolve(req.result || null);
    req.onerror = ()=> reject(req.error);
  });
}
async function clearProductFileHandle(){
  const db = await openHandleDb();
  return new Promise((resolve, reject)=>{
    const tx = db.transaction(DIR_HANDLE_STORE, "readwrite");
    tx.objectStore(DIR_HANDLE_STORE).delete(PRODUCT_FILE_HANDLE_KEY);
    tx.oncomplete = ()=> resolve();
    tx.onerror = ()=> reject(tx.error);
  });
}
async function ensureFilePermission(handle, mode){
  const opts = { mode: mode || "readwrite" };
  if((await handle.queryPermission(opts)) === "granted") return true;
  if((await handle.requestPermission(opts)) === "granted") return true;
  return false;
}
// requestPermission()にはユーザー操作（クリック等）が必須。ページ読込直後は
// queryPermissionのみで確認し、まだ許可されていなければユーザー操作を待ってから
// ensureFilePermissionで再度確認する（App.armProductFileReconnect参照）。
async function queryFilePermissionSilent(handle, mode){
  try{ return (await handle.queryPermission({ mode: mode || "readwrite" })) === "granted"; }
  catch(e){ return false; }
}
// 商品データ.json の形式：旧＝商品だけの配列 ／ 新（version 2）＝{ products, dealers, lineCodes }（2026-11-17）
// dealers（取引先一覧）と lineCodes（ライン別の指数・最低価格）は実データなので、コードに埋め込まずファイルに置く。
function parseProductFileText(text){
  const data = JSON.parse(text);
  if(Array.isArray(data)) return { products: data, dealers: [], lineCodes: [] };
  if(!data || typeof data !== "object" || !Array.isArray(data.products)) throw new Error("商品データファイルの形式が正しくありません。");
  return {
    products: data.products,
    dealers: Array.isArray(data.dealers) ? data.dealers : [],
    lineCodes: Array.isArray(data.lineCodes) ? data.lineCodes : []
  };
}
function buildProductFileJson(products, extras){
  const dealers = (extras && Array.isArray(extras.dealers)) ? extras.dealers : [];
  const lineCodes = (extras && Array.isArray(extras.lineCodes)) ? extras.lineCodes : [];
  if(!dealers.length && !lineCodes.length) return JSON.stringify(products);
  return JSON.stringify({ version: 2, products, dealers, lineCodes });
}
async function readProductsFromFile(handle){
  const file = await handle.getFile();
  return parseProductFileText(await file.text()).products;
}
async function writeProductsToFile(handle, products, extras){
  const writable = await handle.createWritable();
  await writable.write(buildProductFileJson(products, extras));
  await writable.close();
}
/* ---------- ポータルの写し（社内ポータル「見積りアプリ（試作用）」の商品データ.json。2026-12-25）----------
   特価マスタで商品データが新しくなった時に、同じ内容を書く。書く前に毎回、今の中身をバックアップ先へ写す（新しい5つだけ残す） */
const PORTAL_MIRROR_FILE_KEY = "portalMirrorFile";
const PORTAL_MIRROR_BACKUP_KEY = "portalMirrorBackup";
const PORTAL_MIRROR_MIN_COUNT = 1000;
const PORTAL_BACKUP_RE = /^商品データ_\d{8}_\d{6}\.json$/;
async function saveHandle(key, handle){
  const db = await openHandleDb();
  return new Promise((resolve, reject)=>{
    const tx = db.transaction(DIR_HANDLE_STORE, "readwrite");
    tx.objectStore(DIR_HANDLE_STORE).put(handle, key);
    tx.oncomplete = ()=> resolve();
    tx.onerror = ()=> reject(tx.error);
  });
}
async function loadHandle(key){
  const db = await openHandleDb();
  return new Promise((resolve, reject)=>{
    const tx = db.transaction(DIR_HANDLE_STORE, "readonly");
    const req = tx.objectStore(DIR_HANDLE_STORE).get(key);
    req.onsuccess = ()=> resolve(req.result || null);
    req.onerror = ()=> reject(req.error);
  });
}
async function clearHandle(key){
  const db = await openHandleDb();
  return new Promise((resolve, reject)=>{
    const tx = db.transaction(DIR_HANDLE_STORE, "readwrite");
    tx.objectStore(DIR_HANDLE_STORE).delete(key);
    tx.oncomplete = ()=> resolve();
    tx.onerror = ()=> reject(tx.error);
  });
}
// 写しの選び方を確かめる（2026-12-25 最終レビュー）。問題があれば理由の文、無ければ ""
// バックアップ先に共有フォルダ（写しと同じフォルダ・社内ポータルの同期フォルダ）を選ぶと、共有フォルダにファイルが増えたり消えたりするので断る
async function checkPortalMirrorTargets(fileHandle, backupDir, productFileHandle){
  try{ if(productFileHandle && await fileHandle.isSameEntry(productFileHandle)) return "写しに、平井さんの商品データファイルと同じファイルが選ばれています。社内ポータル「見積りアプリ（試作用）」の商品データ.json を選んでください"; }catch(e){}
  if(/社内ポータル/.test(String(backupDir.name || ""))) return "バックアップ先に社内ポータルのフォルダが選ばれています。作業場の中のフォルダ（バックアップ\\ポータル商品データ など）を選んでください";
  try{ if(await backupDir.resolve(fileHandle)) return "バックアップ先に、写しと同じフォルダが選ばれています。作業場の中のフォルダ（バックアップ\\ポータル商品データ など）を選んでください"; }catch(e){}
  return "";
}
function portalBackupName(now){
  const p = n => String(n).padStart(2, "0");
  return `商品データ_${now.getFullYear()}${p(now.getMonth()+1)}${p(now.getDate())}_${p(now.getHours())}${p(now.getMinutes())}${p(now.getSeconds())}.json`;
}
async function mirrorPortalCopy({ fileHandle, backupDir, products, extras, now, keep }){
  const count = (products || []).length;
  if(count < PORTAL_MIRROR_MIN_COUNT) return { ok: false, reason: `件数が少ないため書きませんでした（${count}件）` };
  const backupName = portalBackupName(now || new Date());
  // 1) 今の中身をバックアップ（できなければ書かない）
  let bw = null, created = false;
  try{
    const current = await (await fileHandle.getFile()).text();
    const bh = await backupDir.getFileHandle(backupName, { create: true });
    created = true;
    bw = await bh.createWritable();
    await bw.write(current);
    await bw.close();
  }catch(e){
    // 作りかけのバックアップ（0バイト）を残さない。一時ファイルも残さない
    if(bw && typeof bw.abort === "function"){ try{ await bw.abort(); }catch(e2){} }
    if(created){ try{ await backupDir.removeEntry(backupName); }catch(e2){} }
    return { ok: false, reason: "バックアップできなかったため書きませんでした（" + e.message + "）" };
  }
  // 2) 古いバックアップを片付ける（名前の形が合うものだけ。新しい keep 個を残す）
  try{
    const names = [];
    for await (const entry of backupDir.values()){
      if(entry.kind === "file" && PORTAL_BACKUP_RE.test(entry.name)) names.push(entry.name);
    }
    names.sort();
    for(const n of names.slice(0, Math.max(0, names.length - (keep || 5)))) await backupDir.removeEntry(n);
  }catch(e){ /* 片付けに失敗しても書き込みは続ける */ }
  // 3) 平井さんの商品データ.json と同じ形式で書く
  let w = null;
  try{
    w = await fileHandle.createWritable();
    await w.write(buildProductFileJson(products, extras));
    await w.close();
  }catch(e){
    // close まで元のファイルは変わらない。一時ファイル（.crswap）を共有フォルダに残さないよう取り消す
    if(w && typeof w.abort === "function"){ try{ await w.abort(); }catch(e2){} }
    return { ok: false, reason: "書き込めませんでした（" + e.message + "）" };
  }
  return { ok: true, count, backupName };
}
// 共有の商品データファイルを何人かで使うため、書き込めるのは「更新するPC」に切り替えたブラウザだけ（2026-10-20）。
// 標準は「読むだけ」：保存しても商品データファイルには書かず、ファイルが新しくなったら読み直す。
const PRODUCT_FILE_WRITER_KEY = "mitsumoriApp_productFileWriter";
function isProductFileWriter(){
  try{ return localStorage.getItem(PRODUCT_FILE_WRITER_KEY) === "1"; }catch(e){ return false; }
}
function setProductFileWriter(on){
  try{ if(on) localStorage.setItem(PRODUCT_FILE_WRITER_KEY, "1"); else localStorage.removeItem(PRODUCT_FILE_WRITER_KEY); }catch(e){}
}
function productFilePermissionMode(){ return isProductFileWriter() ? "readwrite" : "read"; }
function isProductFileReadOnly(){ return Store.productFileActive && !isProductFileWriter(); }
// 前に読んだ時と更新日時が同じなら null。変わっていれば { products, dealers, lineCodes, lastModified }
async function readProductFileIfChanged(handle, lastModified){
  const file = await handle.getFile();
  if(file.lastModified === lastModified) return null;
  const parsed = parseProductFileText(await file.text());
  return { products: parsed.products, dealers: parsed.dealers, lineCodes: parsed.lineCodes, lastModified: file.lastModified };
}
// ファイルから読んだ内容を、アプリの手元のデータに入れる。手元のライン表が空の時だけ、ファイルのライン表を使う
function applyProductFileData(r){
  Store.data.products = r.products;
  Store.dealers = r.dealers || [];
  Store.fileLineCodes = r.lineCodes || [];
  if((!Store.data.lineCodes || !Store.data.lineCodes.length) && Store.fileLineCodes.length) Store.data.lineCodes = Store.fileLineCodes.map(lc=> lc && lc.id ? lc : Object.assign({}, lc, { id: uid() }));   // 編集画面は id で行を見分ける
}

const QUOTES_EXPORT_TYPE = "mitsumoriApp_quotes_export";
function buildQuotesJson(quotes){
  return JSON.stringify({ type: QUOTES_EXPORT_TYPE, version: 1, exportedAt: new Date().toISOString(), quotes }, null, 2);
}
function parseQuotesJson(text){
  let data;
  try{ data = JSON.parse(text); }catch(e){ throw new Error("JSONファイルとして読み込めませんでした。"); }
  const list = Array.isArray(data) ? data : data.quotes;
  if(!Array.isArray(list)) throw new Error("見積書データの形式が正しくありません。");
  for(const q of list){
    if(!q || typeof q.id !== "string" || !Array.isArray(q.items)){
      throw new Error("見積書データの形式が正しくありません。");
    }
  }
  return list;
}

function normalizeHeaderKey(k){
  return String(k||"").trim().replace(/\s+/g,"").toLowerCase();
}
const HEADER_ALIASES = {
  code: ["品番","製品コード","製品番号","商品コード","code"],
  name: ["品名","製品名","商品名","name"],
  specialKg: ["Kg","kg","特価kg","特価Kg"],
  specialPrice: ["特価","特価(円)","特価円","specialprice"],
  client: ["取引先","顧客","得意先","client"],
  cost: ["原価","k原価","原価(円/kg)","原価円/kg","cost","costperkg"],
  standardPrice: ["標準価格","標準価格(円)","標準価格円","standardprice"],
  note: ["備考","メモ","note","remark"]
};
function mapRowsToProducts(rows){
  if(!rows.length) return [];
  const header = rows[0].map(normalizeHeaderKey);
  const colIndex = {};
  for(const key in HEADER_ALIASES){
    for(const alias of HEADER_ALIASES[key]){
      const idx = header.indexOf(normalizeHeaderKey(alias));
      if(idx !== -1){ colIndex[key] = idx; break; }
    }
  }
  if(colIndex.code === undefined || colIndex.cost === undefined){
    throw new Error("見出し行に「品番」「原価」列が見つかりません。テンプレートをご確認ください。");
  }
  const out = [];
  for(let i=1;i<rows.length;i++){
    const r = rows[i];
    const code = (r[colIndex.code]||"").trim();
    if(!code) continue;
    const specialKgRaw = colIndex.specialKg !== undefined ? String(r[colIndex.specialKg]||"").replace(/[¥,\s]/g,"") : "";
    const specialPriceRaw = colIndex.specialPrice !== undefined ? String(r[colIndex.specialPrice]||"").replace(/[¥,\s]/g,"") : "";
    const standardPriceRaw = colIndex.standardPrice !== undefined ? String(r[colIndex.standardPrice]||"").replace(/[¥,\s]/g,"") : "";
    out.push({
      id: uid(),
      code,
      name: colIndex.name !== undefined ? (r[colIndex.name]||"").trim() : "",
      specialKg: specialKgRaw !== "" ? (Number(specialKgRaw)||0) : "",
      specialPrice: specialPriceRaw !== "" ? (Number(specialPriceRaw)||0) : "",
      client: colIndex.client !== undefined ? (r[colIndex.client]||"").trim() : "",
      costPerKg: Number(String(r[colIndex.cost]||"0").replace(/[¥,\s]/g,"")) || 0,
      standardPrice: standardPriceRaw !== "" ? (Number(standardPriceRaw)||0) : "",
      note: colIndex.note !== undefined ? (r[colIndex.note]||"").trim() : ""
    });
  }
  return out;
}

const LINE_CODE_HEADER_ALIASES = {
  code: ["ラインコード","コード","code"],
  name: ["ライン名","名称","name"],
  newIndex: ["新指数","指数","index"],
  minEnamel16: ["最低価格エナメル16kg","エナメル16kg","最低価格(エナメル16kg)","minenamel16"],
  minMetallic16: ["最低価格メタリック16kg","メタリック16kg","最低価格(メタリック16kg)","minmetallic16"]
};
function mapRowsToLineCodes(rows){
  if(!rows.length) return [];
  const header = rows[0].map(normalizeHeaderKey);
  const colIndex = {};
  for(const key in LINE_CODE_HEADER_ALIASES){
    for(const alias of LINE_CODE_HEADER_ALIASES[key]){
      const idx = header.indexOf(normalizeHeaderKey(alias));
      if(idx !== -1){ colIndex[key] = idx; break; }
    }
  }
  if(colIndex.code === undefined || colIndex.newIndex === undefined){
    throw new Error("見出し行に「ラインコード」「新指数」列が見つかりません。テンプレートをご確認ください。");
  }
  const num = v => { const n = Number(String(v||"").replace(/[¥,\s]/g,"")); return n ? n : null; };
  const out = [];
  for(let i=1;i<rows.length;i++){
    const r = rows[i];
    const code = (r[colIndex.code]||"").trim();
    if(!code) continue;
    out.push({
      id: uid(),
      code,
      name: colIndex.name !== undefined ? (r[colIndex.name]||"").trim() : "",
      newIndex: Number(String(r[colIndex.newIndex]||"0").replace(/[,\s]/g,"")) || 0,
      minEnamel16: colIndex.minEnamel16 !== undefined ? num(r[colIndex.minEnamel16]) : null,
      minMetallic16: colIndex.minMetallic16 !== undefined ? num(r[colIndex.minMetallic16]) : null
    });
  }
  return out;
}
function buildLineCodesCsv(lineCodes){
  const header = ["ラインコード","ライン名","新指数","最低価格エナメル16kg","最低価格メタリック16kg"];
  const lines = [header.map(toCsvField).join(",")];
  for(const lc of lineCodes){
    lines.push([lc.code, lc.name, lc.newIndex, lc.minEnamel16||"", lc.minMetallic16||""].map(toCsvField).join(","));
  }
  return "﻿" + lines.join("\r\n");
}
function buildLineCodesXlsx(lineCodes){
  const rows = [["ラインコード","ライン名","新指数","最低価格エナメル16kg","最低価格メタリック16kg"]];
  for(const lc of lineCodes) rows.push([lc.code, lc.name, lc.newIndex, lc.minEnamel16||"", lc.minMetallic16||""]);
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws["!cols"] = [{wch:16},{wch:24},{wch:8},{wch:16},{wch:16}];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "指数・最低価格");
  XLSX.writeFile(wb, "指数・最低価格リスト.xlsx");
}

/* ---------- MS-OFFCRYPTO（Agile暗号化）復号 ----------
   パスワード保護されたExcelファイル（Office 2010以降の既定「パスワードを使用して暗号化」形式）を
   ブラウザのWeb Crypto APIのみで復号する。SheetJS無料版は復号処理を持たないため自前実装。 */
const KNOWN_XLSX_PASSWORDS = ["marumu"];
const SETTINGS_EDIT_PASSWORD = "marumu";

function utf16leBytes(str){
  const out = new Uint8Array(str.length*2);
  for(let i=0;i<str.length;i++){
    const code = str.charCodeAt(i);
    out[i*2] = code & 0xFF;
    out[i*2+1] = (code>>8) & 0xFF;
  }
  return out;
}
function b64ToBytes(b64){
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for(let i=0;i<bin.length;i++) out[i] = bin.charCodeAt(i);
  return out;
}
function concatBytes(...arrs){
  let len = 0; for(const a of arrs) len += a.length;
  const out = new Uint8Array(len);
  let off = 0; for(const a of arrs){ out.set(a, off); off += a.length; }
  return out;
}
function le32Bytes(n){
  return new Uint8Array([n&0xFF, (n>>>8)&0xFF, (n>>>16)&0xFF, (n>>>24)&0xFF]);
}
const HASH_ALG_MAP = { SHA1:"SHA-1", "SHA-1":"SHA-1", SHA256:"SHA-256", "SHA-256":"SHA-256", SHA384:"SHA-384", "SHA-384":"SHA-384", SHA512:"SHA-512", "SHA-512":"SHA-512" };
async function offcryptoDigest(alg, bytes){
  const name = HASH_ALG_MAP[alg] || "SHA-512";
  return new Uint8Array(await crypto.subtle.digest(name, bytes));
}
function fixKeyLength(bytes, len){
  if(bytes.length === len) return bytes;
  if(bytes.length > len) return bytes.slice(0, len);
  const out = new Uint8Array(len);
  out.set(bytes, 0);
  out.fill(0x36, bytes.length);
  return out;
}
async function importAesCbcKey(keyBytes){
  return crypto.subtle.importKey("raw", keyBytes, { name:"AES-CBC" }, false, ["encrypt","decrypt"]);
}
/* WebCryptoのAES-CBCはPKCS7パディング検証を行うため、実データ末尾に鍵で作った
   「空文字列を暗号化した1ブロック分の正規パディング」を継ぎ足してから復号し、
   末尾の余分な平文を捨てることでパディング無しの生データを復号する。 */
async function aesCbcDecryptRaw(cryptoKey, iv, ciphertext){
  if(ciphertext.length === 0) return new Uint8Array(0);
  const lastBlock = ciphertext.length >= 16 ? ciphertext.slice(ciphertext.length-16) : iv;
  const dummy = new Uint8Array(await crypto.subtle.encrypt({ name:"AES-CBC", iv:lastBlock }, cryptoKey, new Uint8Array(0)));
  const combined = concatBytes(ciphertext, dummy);
  return new Uint8Array(await crypto.subtle.decrypt({ name:"AES-CBC", iv }, cryptoKey, combined));
}

async function decryptAgileXlsx(encryptionInfoBytes, encryptedPackageBytes, password){
  const xmlText = new TextDecoder("utf-8").decode(encryptionInfoBytes.slice(8));
  const xml = new DOMParser().parseFromString(xmlText, "application/xml");
  if(xml.getElementsByTagName("parsererror").length){
    throw new Error("EncryptionInfoの解析に失敗しました");
  }
  const keyDataEl = xml.getElementsByTagName("keyData")[0];
  const keyEncryptors = Array.from(xml.getElementsByTagName("keyEncryptor"));
  const pwEncryptor = keyEncryptors.find(el => (el.getAttribute("uri")||"").indexOf("password") !== -1);
  if(!keyDataEl || !pwEncryptor || !pwEncryptor.firstElementChild){
    throw new Error("この暗号化方式には対応していません（パスワード方式ではない可能性があります）");
  }
  const encKeyEl = pwEncryptor.firstElementChild;

  const hashAlgorithm = encKeyEl.getAttribute("hashAlgorithm") || "SHA512";
  const spinCount = parseInt(encKeyEl.getAttribute("spinCount"), 10) || 100000;
  const pwSalt = b64ToBytes(encKeyEl.getAttribute("saltValue"));
  const pwKeyBytes = (parseInt(encKeyEl.getAttribute("keyBits"), 10) || 256) / 8;
  const iv = pwSalt.slice(0, 16);

  let h = await offcryptoDigest(hashAlgorithm, concatBytes(pwSalt, utf16leBytes(password)));
  for(let i=0; i<spinCount; i++){
    h = await offcryptoDigest(hashAlgorithm, concatBytes(le32Bytes(i), h));
  }

  const BLOCK_VERIFIER_INPUT = new Uint8Array([0xfe,0xa7,0xd2,0x76,0x3b,0x4b,0x9e,0x79]);
  const BLOCK_VERIFIER_VALUE = new Uint8Array([0xd7,0xaa,0x0f,0x6d,0x30,0x61,0x34,0x4e]);
  const BLOCK_KEY_VALUE      = new Uint8Array([0x14,0x6e,0x0b,0xe7,0xab,0xac,0xd0,0xd6]);

  const keyVerifierInput = fixKeyLength(await offcryptoDigest(hashAlgorithm, concatBytes(h, BLOCK_VERIFIER_INPUT)), pwKeyBytes);
  const keyVerifierValue = fixKeyLength(await offcryptoDigest(hashAlgorithm, concatBytes(h, BLOCK_VERIFIER_VALUE)), pwKeyBytes);
  const keyKeyValue      = fixKeyLength(await offcryptoDigest(hashAlgorithm, concatBytes(h, BLOCK_KEY_VALUE)), pwKeyBytes);

  const verifierHashInput = await aesCbcDecryptRaw(await importAesCbcKey(keyVerifierInput), iv, b64ToBytes(encKeyEl.getAttribute("encryptedVerifierHashInput")));
  const verifierHashValue = await aesCbcDecryptRaw(await importAesCbcKey(keyVerifierValue), iv, b64ToBytes(encKeyEl.getAttribute("encryptedVerifierHashValue")));
  const verifierHashInputHash = await offcryptoDigest(hashAlgorithm, verifierHashInput);
  const hashSize = parseInt(encKeyEl.getAttribute("hashSize"), 10) || verifierHashInputHash.length;
  const a = verifierHashInputHash.slice(0, hashSize), b = verifierHashValue.slice(0, hashSize);
  if(a.length !== b.length || !a.every((v,i)=>v===b[i])){
    throw new Error("パスワードが正しくありません");
  }

  const packageKeyBytes = await aesCbcDecryptRaw(await importAesCbcKey(keyKeyValue), iv, b64ToBytes(encKeyEl.getAttribute("encryptedKeyValue")));
  const packageCryptoKey = await importAesCbcKey(packageKeyBytes);

  const totalSize = encryptedPackageBytes[0] | (encryptedPackageBytes[1]<<8) | (encryptedPackageBytes[2]<<16) | (encryptedPackageBytes[3]<<24);
  const cipherData = encryptedPackageBytes.slice(8);
  const keyDataSalt = b64ToBytes(keyDataEl.getAttribute("saltValue"));
  const keyDataHashAlgorithm = keyDataEl.getAttribute("hashAlgorithm") || hashAlgorithm;

  const SEGMENT_LENGTH = 4096;
  const segments = [];
  for(let offset=0, segIdx=0; offset<cipherData.length; offset+=SEGMENT_LENGTH, segIdx++){
    const segCipher = cipherData.slice(offset, Math.min(offset+SEGMENT_LENGTH, cipherData.length));
    const ivHash = await offcryptoDigest(keyDataHashAlgorithm, concatBytes(keyDataSalt, le32Bytes(segIdx)));
    segments.push(await aesCbcDecryptRaw(packageCryptoKey, ivHash.slice(0,16), segCipher));
  }
  return concatBytes(...segments).slice(0, totalSize);
}

async function decryptProtectedXlsx(arrayBuffer){
  const cfb = XLSX.CFB.parse(new Uint8Array(arrayBuffer));
  const encInfoEntry = XLSX.CFB.find(cfb, "EncryptionInfo");
  const encPackageEntry = XLSX.CFB.find(cfb, "EncryptedPackage");
  if(!encInfoEntry || !encPackageEntry){
    throw new Error("File is password-protected");
  }
  const infoBytes = encInfoEntry.content instanceof Uint8Array ? encInfoEntry.content : new Uint8Array(encInfoEntry.content);
  const pkgBytes = encPackageEntry.content instanceof Uint8Array ? encPackageEntry.content : new Uint8Array(encPackageEntry.content);
  const major = infoBytes[0] | (infoBytes[1]<<8);
  const minor = infoBytes[2] | (infoBytes[3]<<8);
  if(!(major===4 && minor===4)){
    throw new Error("対応していない暗号化方式です（Agile暗号化以外は未対応）");
  }
  let lastErr;
  for(const pw of KNOWN_XLSX_PASSWORDS){
    try{
      return await decryptAgileXlsx(infoBytes, pkgBytes, pw);
    }catch(err){ lastErr = err; }
  }
  throw lastErr || new Error("パスワードが正しくありません");
}

/* ---------- Excel(.xlsx) インポート / エクスポート ---------- */
function parseExcelFile(file){
  return new Promise((resolve, reject)=>{
    const reader = new FileReader();
    reader.onload = async e => {
      try{
        let wb;
        try{
          wb = XLSX.read(e.target.result, { type:"array" });
        }catch(err){
          const msg = String((err && err.message) || err);
          if(/password|encrypt/i.test(msg)){
            const decrypted = await decryptProtectedXlsx(e.target.result);
            wb = XLSX.read(decrypted, { type:"array" });
          } else {
            throw err;
          }
        }
        const sheet = wb.Sheets[wb.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json(sheet, { header:1, raw:false, defval:"" });
        resolve(rows);
      }catch(err){ reject(err); }
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(file);
  });
}
/* ---------- 特価マスタ（元データ形式）ファイルの直接取込み ----------
   得意先コード,得意先名,製品コード(品番-Kg),製品名,備考,特価,条件選択,特価1..5,条件1..5,更新日,登録日,
   標準価格,改訂履歴1..5[日付/特価/備考],製品原価,... という、社内システムがそのまま出力する形式
   （パスワード保護されていても、上のdecryptProtectedXlsxで復号して読む）。 */
const MASTER_IMPORT_FORMAT = 2;   // 特価マスタから取り込む項目の版（2：条件別の価格 alternatives を追加）
// altPrice1/altCond1：特価1・条件1（以降 特価2・条件2 … 特価5・条件5 が2列おきに並ぶ）
const MASTER_COL = { client:1, code:2, name:3, note:4, specialPrice:5, altPrice1:7, altCond1:8, cond4:14, standardPrice:19, rev3Date:26, rev3Price:27, costPerKg:35 };
function parseMasterExcelFile(file){
  return new Promise((resolve, reject)=>{
    const reader = new FileReader();
    reader.onload = async e => {
      try{
        let wb;
        try{
          wb = XLSX.read(e.target.result, { type:"array", cellDates:true });
        }catch(err){
          const msg = String((err && err.message) || err);
          if(/password|encrypt/i.test(msg)){
            const decrypted = await decryptProtectedXlsx(e.target.result);
            wb = XLSX.read(decrypted, { type:"array", cellDates:true });
          } else {
            throw err;
          }
        }
        const sheet = wb.Sheets[wb.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json(sheet, { header:1, raw:true, defval:"" });
        resolve(rows);
      }catch(err){ reject(err); }
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(file);
  });
}
/* 原価リストへの取込み（既存に反映＝マージ）。品番・取引先・容量が一致する行は更新し、無い行は追加する。
   条件別の価格（alternatives）は、特価マスタからの取込み（fromMaster）の時だけ最新に置き換え、無くなったものは消す。
   CSV/Excel の原価リストには条件別の価格の列が無いので、その取込みでは触らない（消さない）。 */
function mergeImportedProducts(products, imported, fromMaster){
  let added = 0, updated = 0;
  const keyOf = p => p.code.trim() + "|" + (p.client||"") + "|" + (p.specialKg??"");
  const index = new Map();
  products.forEach(p => index.set(keyOf(p), p));
  for(const item of imported){
    const existing = index.get(keyOf(item));
    if(existing){
      existing.name=item.name||existing.name;
      existing.specialKg=item.specialKg!==""?item.specialKg:existing.specialKg;
      existing.specialPrice=item.specialPrice!==""?item.specialPrice:existing.specialPrice;
      existing.client=item.client||existing.client;
      existing.costPerKg=item.costPerKg;
      existing.standardPrice=item.standardPrice!==""?item.standardPrice:existing.standardPrice;
      existing.note=item.note||existing.note;
      if(fromMaster){
        if(item.alternatives) existing.alternatives = item.alternatives;
        else delete existing.alternatives;
      }
      updated++;
    } else {
      products.push(item);
      index.set(keyOf(item), item);
      added++;
    }
  }
  return { added, updated };
}
function mapMasterRowsToProducts(rows){
  const C = MASTER_COL;
  const out = [];
  for(let i=1;i<rows.length;i++){
    const r = rows[i];
    const codeRaw = String(r[C.code]||"").trim();
    if(!codeRaw) continue;
    let code = codeRaw, kg = "";
    const m = codeRaw.match(/^(.+)-(\d+(\.\d+)?)$/);
    if(m){ code = m[1]; kg = m[2]; }

    const fNum = Number(r[C.specialPrice]) || 0;
    const isZero = fNum === 0;
    const existingNote = String(r[C.note]||"").trim();
    let note = existingNote;
    if(isZero){
      const noteParts = [];
      if(existingNote) noteParts.push(existingNote);
      const oText = String(r[C.cond4]||"").trim();
      if(oText) noteParts.push((oText.startsWith("【") && oText.endsWith("】")) ? oText : `【${oText}】`);
      const abNum = Number(r[C.rev3Price]) || 0;
      if(abNum) noteParts.push("¥" + abNum.toLocaleString("ja-JP"));
      const aaVal = r[C.rev3Date];
      let aaDate = null;
      if(aaVal instanceof Date && !isNaN(aaVal)) aaDate = aaVal;
      else if(typeof aaVal === "number" && aaVal > 0) aaDate = new Date(Math.round((aaVal-25569)*86400*1000));
      if(aaDate) noteParts.push(`${aaDate.getFullYear()}/${aaDate.getMonth()+1}/${aaDate.getDate()}`);
      note = noteParts.join(" / ");
    }

    const prod = {
      id: uid(),
      code,
      name: String(r[C.name]||"").trim(),
      specialKg: kg !== "" ? (Number(kg)||0) : "",
      specialPrice: fNum,
      client: String(r[C.client]||"").trim(),
      costPerKg: Number(r[C.costPerKg]) || 0,
      standardPrice: Number(r[C.standardPrice]) || 0,
      note
    };
    // 特価欄が空の時の条件別の価格（特価1〜5・条件1〜5。例：国内缶 ¥15,530 / UN缶 ¥16,100）
    if(isZero){
      const alts = [];
      for(let k=1; k<=5; k++){
        const price = Number(r[C.altPrice1 + (k-1)*2]) || 0;
        const condition = String(r[C.altCond1 + (k-1)*2]||"").trim();
        if(price > 0) alts.push({ price, condition });
      }
      if(alts.length) prod.alternatives = alts;
    }
    out.push(prod);
  }
  return out;
}
function buildProductsXlsx(products){
  const rows = [["品番","品名","Kg","特価","取引先","原価","標準価格","備考"]];
  for(const p of products) rows.push([p.code, p.name, p.specialKg??"", p.specialPrice??"", p.client||"", p.costPerKg, p.standardPrice??"", p.note||""]);
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws["!cols"] = [{wch:20},{wch:26},{wch:8},{wch:10},{wch:12},{wch:10},{wch:10},{wch:16}];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "原価リスト");
  XLSX.writeFile(wb, "原価リスト.xlsx");
}

/* ==========================================================
   アプリ状態 & ルーター
   ========================================================== */
const App = {
  view: "products",   // アプリを開いた時の最初の画面は特価マスタ（2026-10-22）
  editingQuoteId: null,

  // 同じアプリを別のタブでも開いている時、そちらが保存したら手元も最新にして描き直す（2026-11-10 平井さんの不具合：
  // 片方のタブで自動取込した見積書が、取込前の一覧を持ったもう片方のタブの保存で消えた）
  onStorageChange(e){
    if(!e || e.key !== STORAGE_KEY || !e.newValue) return;
    if(Store.reloadFromOtherTab(e.newValue)) this.render();
  },

  init(){
    Store.load();
    window.addEventListener("storage", (e)=> this.onStorageChange(e));
    document.querySelectorAll(".nav-btn").forEach(btn=>{
      btn.addEventListener("click", ()=>{ this.go(btn.dataset.view); });
    });
    this.go("products");
    if(FS_ACCESS_SUPPORTED){
      loadDirHandle().then(handle=>{
        ViewQuotes.folderHandle = handle;
        if(this.view === "quotes") this.render();
      }).catch(()=>{});
      // 自動取込フォルダ：許可が残っていれば即取込み。残っていなければ最初のクリック時に取込む。
      loadAutoImportHandle().then(async handle=>{
        if(!handle) return;
        ViewQuotes.autoImportHandle = handle;
        if(await queryFilePermissionSilent(handle)){
          await this.runAutoImport({ silentIfNone: true });
        } else {
          ViewQuotes.autoImportPending = true;
          this.armAutoImport();
        }
        if(this.view === "quotes") this.render();
      }).catch(()=>{});
      // アプリを開いたまま別の作業から戻ってきた時にも、新しく置かれたファイルを取込む
      document.addEventListener("visibilitychange", async ()=>{
        if(document.visibilityState !== "visible") return;
        const handle = ViewQuotes.autoImportHandle;
        if(handle && await queryFilePermissionSilent(handle)) this.runAutoImport({ silentIfNone: true });
        else if(handle && !this._autoImportDenied){   // 許可が切れていたら、次のクリックで確認して取込む（断られた後はしない）
          ViewQuotes.autoImportPending = true; this.armAutoImport();
          if(this.view === "quotes") this.render();
        }
        this.maybeRunMasterSync();
        this.reloadProductFileIfChanged();
      });
      setInterval(()=> this.reloadProductFileIfChanged(), 5 * 60 * 1000);
      // 特価マスタの自動更新フォルダ：許可が残っていれば確認。残っていなければ最初のクリック時に確認する。
      loadMasterFolderHandle().then(async handle=>{
        if(!handle) return;
        ViewProducts.masterFolderHandle = handle;
        if(await queryReadPermissionSilent(handle)) this.maybeRunMasterSync();
        else this.armMasterFolderPermission();
        if(this.view === "products") this.render();
      }).catch(()=>{});
      // ポータルの写し（2026-12-25）：選んだファイルとバックアップ先を読み込むだけ（許可は書く時に確かめる）
      Promise.all([loadHandle(PORTAL_MIRROR_FILE_KEY), loadHandle(PORTAL_MIRROR_BACKUP_KEY)]).then(([fh, dir])=>{
        if(!fh || !dir) return;
        ViewProducts.portalFileHandle = fh; ViewProducts.portalBackupHandle = dir;
        if(this.view === "products") this.render();
      }).catch(()=>{});
      // 商品データファイルの自動復元はベストエフォート：復元できなくても「未連携」のまま普通に使える
      loadProductFileHandle().then(async handle=>{
        if(!handle) return;
        // ページ読込直後はユーザー操作が無いためrequestPermissionは使えない。
        // 許可が既に残っていればqueryPermissionだけで即復元できる。
        let restored = false;
        if(await queryFilePermissionSilent(handle, productFilePermissionMode())){
          try{ await this.activateProductFile(handle); restored = true; }
          catch(e){ /* 許可はあるがファイル自体が見つからない（移動・削除・共有解除など） */ }
        }
        if(!restored){
          // 許可切れ、またはファイルが見つからない場合は、次にユーザーが画面のどこかを
          // クリックした瞬間（＝ユーザー操作）に自動で再連携を試みる。
          Store.pendingProductFileHandle = handle;
          this.armProductFileReconnect();
          if(this.view === "products") this.render();
        }
      }).catch(()=>{});
    }
  },

  async activateProductFile(handle){
    const r = await readProductFileIfChanged(handle, null);
    Store.productFileHandle = handle;
    Store.productFileActive = true;
    Store.pendingProductFileHandle = null;
    Store.productFileLastModified = r.lastModified;
    applyProductFileData(r);
    if(this.view === "products") this.render();
    this.maybeRunMasterSync();
  },

  // 読むだけのPC：商品データファイルが新しくなっていたら読み直す（画面に戻った時と、開いている間5分ごと）
  async reloadProductFileIfChanged(){
    if(!isProductFileReadOnly() || !Store.productFileHandle || this._productReloadRunning) return;
    this._productReloadRunning = true;
    const handle = Store.productFileHandle;
    try{
      const r = await readProductFileIfChanged(handle, Store.productFileLastModified);
      // 読んでいる間に別のファイルへ切り替えた・連携を解除した・更新するPCにした時は、読んだ内容を捨てる
      if(!r || Store.productFileHandle !== handle || !isProductFileReadOnly()) return;
      Store.productFileLastModified = r.lastModified;
      applyProductFileData(r);
      toast(`商品データが新しくなりました（${r.products.length.toLocaleString()}件）`);
      // 検索欄に入力中なら、描き直すと入力が途切れるので次の操作まで待つ（データは更新済み）
      const typing = document.activeElement && /^product-search-/.test(document.activeElement.id || "");
      if(this.view === "products" && !typing) this.render();
    }catch(e){
      console.error("product file reload failed", e);   // 次の確認でもう一度読む
    }finally{
      this._productReloadRunning = false;
    }
  },

  // 「更新するPC」に切り替える（パスワード入力の後）。編集の許可を得てから、最新のファイルを読み直し、
  // その後で書き込みを有効にして特価マスタの自動更新を確かめる。許可が得られなければ読むだけのまま。
  async enableProductFileWriter(){
    const handle = Store.productFileHandle;
    if(handle){
      let ok = false;
      try{ ok = await ensureFilePermission(handle, "readwrite"); }catch(e){ ok = false; }
      if(!ok) return false;
      const r = await readProductFileIfChanged(handle, Store.productFileLastModified);
      if(r){ applyProductFileData(r); Store.productFileLastModified = r.lastModified; }
    }
    setProductFileWriter(true);
    const dir = ViewProducts.masterFolderHandle;
    if(dir && !(await queryReadPermissionSilent(dir))) this.armMasterFolderPermission();
    else await this.maybeRunMasterSync();
    return true;
  },

  // ポータルの写し（2026-12-25）：更新するPCで、写しとバックアップ先が設定済みの時だけ書く。
  // silent（自動の取り込みの後）は許可を求めず、許可が無ければ書かずに知らせる。書けなくても商品データの更新は止めない
  async runPortalMirror(opts){
    opts = opts || {};
    const vp = ViewProducts;
    if(!isProductFileWriter() || !vp.portalMirrorSet()) return;
    if(this._portalMirrorRunning) return;
    this._portalMirrorRunning = true;
    try{
      const fh = vp.portalFileHandle, dir = vp.portalBackupHandle;
      const ok = opts.silent
        ? (await queryFilePermissionSilent(fh, "readwrite")) && (await queryFilePermissionSilent(dir, "readwrite"))
        : (await ensureFilePermission(fh, "readwrite")) && (await ensureDirPermission(dir));
      if(!ok){ toast("ポータルの写しを更新できませんでした：書き込みの許可がありません。「ポータルの写しを今すぐ書く」を押してください", true); return; }
      const ng = await checkPortalMirrorTargets(fh, dir, Store.productFileHandle);
      if(ng){ toast("ポータルの写しを更新できませんでした：" + ng, true); return; }
      const r = await mirrorPortalCopy({ fileHandle: fh, backupDir: dir, products: Store.data.products, extras: Store.productFileExtras(), now: new Date() });
      if(!r.ok){ toast("ポータルの写しを更新できませんでした：" + r.reason, true); return; }
      Store.data.portalMirror = { name: fh.name, writtenAt: new Date().toISOString(), count: r.count };
      await Store.save();
      toast(`ポータルの写し（${fh.name}）も更新しました（前の中身はバックアップ済み）`);
      if(this.view === "products") this.render();
    }catch(e){
      console.error(e);
      toast("ポータルの写しを更新できませんでした：" + e.message, true);
    }finally{
      this._portalMirrorRunning = false;
    }
  },

  // 商品データファイルと連携済みで、特価マスタのフォルダに読み取り許可がある時だけ自動更新を確認する
  async maybeRunMasterSync(){
    const dir = ViewProducts.masterFolderHandle;
    if(!dir || !Store.productFileActive || isProductFileReadOnly()) return;
    if(!(await queryReadPermissionSilent(dir))) return;
    await this.runMasterSync({ silent: true });
  },

  // 特価マスタのフォルダから一番新しい特価マスタを探し、前回取り込んだものより新しければ商品データを置き換える。
  // 特価マスタは全件のデータなので「全て置き換える」と同じ扱い（0円品番の備考の自動作成なども含む）。
  async runMasterSync(opts){
    opts = opts || {};
    const dir = ViewProducts.masterFolderHandle;
    if(!dir || this._masterSyncRunning) return;
    if(isProductFileReadOnly()){
      if(!opts.silent) toast("このPCは商品データを読むだけです。更新するには「このPCで商品データを更新する」を押してください", true);
      return;
    }
    if(!Store.productFileActive){
      if(!opts.silent) toast("先に商品データファイルと連携してください（未連携のまま大量データを取込むと保存エラーになります）", true);
      return;
    }
    this._masterSyncRunning = true;
    try{
      const fh = await findLatestMasterFile(dir);
      if(!fh){
        if(!opts.silent) toast("フォルダに特価マスタ（特価マスタ_YYMMDD_HH時MM分.xlsx）が見つかりません", true);
        return;
      }
      const file = await fh.getFile();
      const last = Store.data.masterSync || {};
      // format：取込む項目を増やした時に上げる（2 = 条件別の価格を追加）。古い形式で取込済みなら同じファイルでも取り込み直す
      if(!opts.force && last.name === fh.name && last.lastModified === file.lastModified && last.format === MASTER_IMPORT_FORMAT){
        if(!opts.silent) toast(`最新の特価マスタ「${fh.name}」は取込済みです`);
        return;
      }
      toast(`特価マスタ「${fh.name}」を取り込んでいます…`);
      const imported = mapMasterRowsToProducts(await parseMasterExcelFile(file));
      const current = Store.data.products.length;
      // 壊れたファイル・途中までのファイルで商品データを消さないための安全策
      if(imported.length < 1000 || (current && imported.length < current * 0.5)){
        toast(`特価マスタ「${fh.name}」の件数が少ないため（${imported.length}件）自動更新を中止しました。内容を確認し「特価マスタファイルを取込む」から取り込んでください`, true);
        return;
      }
      Store.data.products = imported;
      Store.data.masterSync = { name: fh.name, lastModified: file.lastModified, appliedAt: new Date().toISOString(), count: imported.length, format: MASTER_IMPORT_FORMAT };
      const saveResult = await Store.save();
      toast(`特価マスタ「${fh.name}」で商品データを更新しました（${imported.length.toLocaleString()}件）`);
      if(this.view === "products") this.render();
      // ポータルの写しにも同じ内容を書く（許可は求めない）。平井さんの商品データ.json に書けた時だけ（読み直した・書けなかった時は古い中身を写さない）
      if(saveResult === "written") await this.runPortalMirror({ silent: true });
    }catch(e){
      console.error(e);
      toast("特価マスタの自動更新に失敗しました：" + e.message, true);
    }finally{
      this._masterSyncRunning = false;
    }
  },

  armMasterFolderPermission(){
    if(this._masterArmed) return;
    this._masterArmed = true;
    const tryGrant = async ()=>{
      document.removeEventListener("click", tryGrant, true);
      document.removeEventListener("keydown", tryGrant, true);
      this._masterArmed = false;
      const dir = ViewProducts.masterFolderHandle;
      if(!dir) return;
      try{
        if(await ensureReadPermission(dir)) await this.maybeRunMasterSync();
      }catch(e){ /* 許可されなければ「今すぐ確認」ボタンから再度試せる */ }
    };
    document.addEventListener("click", tryGrant, true);
    document.addEventListener("keydown", tryGrant, true);
  },

  armProductFileReconnect(){
    if(this._productFileReconnectArmed) return;
    this._productFileReconnectArmed = true;
    const tryReconnect = async ()=>{
      document.removeEventListener("click", tryReconnect, true);
      document.removeEventListener("keydown", tryReconnect, true);
      const handle = Store.pendingProductFileHandle;
      if(!handle) return;
      try{
        if(!(await ensureFilePermission(handle, productFilePermissionMode()))){
          toast("商品データファイルとの連携を確認できませんでした。「今すぐ再連携」ボタンから再度お試しください", true);
          return;
        }
        await this.activateProductFile(handle);
        toast(`商品データファイル「${handle.name}」と再連携しました（${Store.data.products.length}件）`);
      }catch(e){
        toast("商品データファイルとの再連携に失敗しました：" + e.message, true);
      }
    };
    document.addEventListener("click", tryReconnect, true);
    document.addEventListener("keydown", tryReconnect, true);
  },

  armAutoImport(){
    if(this._autoImportArmed) return;
    this._autoImportArmed = true;
    const tryImport = async (ev)=>{
      document.removeEventListener("click", tryImport, true);
      document.removeEventListener("keydown", tryImport, true);
      this._autoImportArmed = false;
      const handle = ViewQuotes.autoImportHandle;
      if(!handle) return;
      // 「自動取込フォルダを変更」を押したクリックでは確認しない（フォルダ選択の画面とぶつかるため。ボタン側で取込む）
      if(ev && ev.target && ev.target.closest && ev.target.closest("#btn-set-autoimport")) return;
      try{
        if(!(await ensureDirPermission(handle))){
          // 「今すぐ取込む」は廃止（2026-10-19）。断られた後は操作のたびに確認を出さないよう、自動では再確認しない
          this._autoImportDenied = true;
          toast("自動取込フォルダへのアクセスが許可されませんでした。「自動取込フォルダを変更」から設定し直してください", true);
          return;
        }
        this._autoImportDenied = false;
        ViewQuotes.autoImportPending = false;
        await this.runAutoImport({ silentIfNone: true });
        if(this.view === "quotes") this.render();
      }catch(e){
        toast("自動取込に失敗しました：" + e.message, true);
      }
    };
    document.addEventListener("click", tryImport, true);
    document.addEventListener("keydown", tryImport, true);
  },

  // 自動取込フォルダ直下の *.json を読み込み、見積書一覧にマージして「取込済み」へ移す。
  // 同じIDの見積書がアプリ側で後から更新されている場合は、アプリ側を優先して上書きしない。
  async runAutoImport(opts){
    const handle = ViewQuotes.autoImportHandle;
    if(!handle || this._autoImportRunning) return;
    this._autoImportRunning = true;
    let added=0, updated=0, skipped=0, failed=0;
    try{
      const files = [];
      for await (const entry of handle.values()){
        if(entry.kind === "file" && /\.json$/i.test(entry.name)) files.push(entry);
      }
      for(const fh of files){
        let text;
        try{
          text = await (await fh.getFile()).text();
          const imported = parseQuotesJson(text);
          for(const item of imported){
            const idx = Store.data.quotes.findIndex(q=>q.id===item.id);
            if(idx === -1){ Store.data.quotes.push(item); added++; }
            else if((item.updatedAt||"") >= (Store.data.quotes[idx].updatedAt||"")){ Store.data.quotes[idx] = item; updated++; }
            else skipped++;
          }
        }catch(e){
          console.error("auto import failed:", fh.name, e);
          failed++;
          continue;  // 読めないファイルはフォルダに残しておく
        }
        await moveToDoneDir(handle, fh, text);
      }
      if(added || updated || skipped) Store.save();
      if(added || updated || skipped || failed || !(opts && opts.silentIfNone)){
        let msg = `自動取込：新規 ${added} 件 / 更新 ${updated} 件`;
        if(skipped) msg += ` / アプリ側が新しいため見送り ${skipped} 件`;
        if(failed) msg += ` / 読込失敗 ${failed} ファイル（フォルダに残しています）`;
        toast(msg, failed > 0);
      }
      if(this.view === "quotes") this.render();
    }finally{
      this._autoImportRunning = false;
    }
  },

  go(view, opts){
    this.view = view;
    if(view !== "editor") ViewEditor.undoHistory.reset(null);   // 編集画面を離れたら「元に戻す」の控えを消す（2026-12-16）
    if(opts && opts.quoteId !== undefined) this.editingQuoteId = opts.quoteId;
    if(view === "quotes") ViewQuotes.showTrash = false;
    document.querySelectorAll(".nav-btn").forEach(b=> b.classList.toggle("active", b.dataset.view===view));
    this.render();
  },

  render(){
    const root = document.getElementById("view-root");
    if(this.view !== "settings") ViewSettings.sealDraft = null;   // 設定画面を離れたら、保存していない氏名リストの下書きは捨てる（2026-11-04）
    if(this.view === "quotes") root.innerHTML = ViewQuotes.render();
    else if(this.view === "editor") root.innerHTML = ViewEditor.render();
    else if(this.view === "products") root.innerHTML = ViewProducts.render();
    else if(this.view === "linecodes") root.innerHTML = ViewLineCodes.render();
    else if(this.view === "settings") root.innerHTML = ViewSettings.render();

    if(this.view === "quotes") ViewQuotes.bind();
    else if(this.view === "editor") ViewEditor.bind();
    else if(this.view === "products") ViewProducts.bind();
    else if(this.view === "linecodes") ViewLineCodes.bind();
    else if(this.view === "settings") ViewSettings.bind();
  }
};

/* ==========================================================
   メールから見積書を作成
   Outlookのメールをドラッグ（.msg）、保存した .msg / .eml、または本文の貼り付けから、
   取引先・担当者・品番・容量・UN缶の指定を読み取り、確認画面を経て見積書を作る。
   すべてブラウザ内で処理し、メールの内容はどこにも送らない。
   ========================================================== */
const MAIL_CODEPAGES = { 932:"shift_jis", 50220:"iso-2022-jp", 50221:"iso-2022-jp", 50222:"iso-2022-jp", 51932:"euc-jp", 20932:"euc-jp", 65001:"utf-8", 1252:"windows-1252", 20127:"us-ascii" };
function decodeMailBytes(u8, charset){
  let cs = String(charset||"utf-8").toLowerCase().trim().replace(/^["']|["']$/g, "");
  if(/^(cp932|ms932|windows-31j|x-sjis|sjis|shift-jis)$/.test(cs)) cs = "shift_jis";
  try{ return new TextDecoder(cs).decode(u8); }catch(e){ return new TextDecoder("utf-8").decode(u8); }
}
function mailHtmlToText(html){
  if(typeof DOMParser === "undefined"){
    return String(html).replace(/<(style|script)[\s\S]*?<\/\1>/gi, "").replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|tr|li|h\d)>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
  }
  const doc = new DOMParser().parseFromString(String(html), "text/html");
  doc.querySelectorAll("style,script,title").forEach(e=>e.remove());
  doc.querySelectorAll("br").forEach(e=>e.replaceWith("\n"));
  doc.querySelectorAll("p,div,tr,li,h1,h2,h3,h4,h5,h6,table").forEach(e=>e.append("\n"));
  return (doc.body ? doc.body.textContent : "").replace(/ /g, " ").replace(/\n{3,}/g, "\n\n");
}
function bytesToBinaryString(u8){
  let s = "";
  for(let i=0; i<u8.length; i+=0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i+0x8000));
  return s;
}
function binaryStringToBytes(s){
  const u = new Uint8Array(s.length);
  for(let i=0;i<s.length;i++) u[i] = s.charCodeAt(i) & 0xFF;
  return u;
}
function base64ToBytes(s){ return binaryStringToBytes(atob(String(s).replace(/[^A-Za-z0-9+\/=]/g, ""))); }
function quotedPrintableToBytes(s){
  s = String(s).replace(/=\r?\n/g, "");
  const out = [];
  for(let i=0;i<s.length;i++){
    if(s[i] === "=" && /^[0-9A-Fa-f]{2}$/.test(s.substr(i+1, 2))){ out.push(parseInt(s.substr(i+1, 2), 16)); i += 2; }
    else out.push(s.charCodeAt(i) & 0xFF);
  }
  return new Uint8Array(out);
}
function decodeMimeWords(s){
  return String(s||"").replace(/(=\?[^?]+\?[BbQq]\?[^?]*\?=)\s+(?==\?)/g, "$1").replace(/=\?([^?]+)\?([BbQq])\?([^?]*)\?=/g, (m, cs, enc, txt)=>{
    try{
      const bytes = enc.toUpperCase() === "B" ? base64ToBytes(txt) : quotedPrintableToBytes(txt.replace(/_/g, " "));
      return decodeMailBytes(bytes, cs);
    }catch(e){ return m; }
  });
}

/* Outlook の .msg（複合ドキュメント形式）。読み込みには SheetJS に含まれる CFB を使う */
function parseMsgFile(buf){
  if(typeof XLSX === "undefined" || !XLSX.CFB) throw new Error("メール読み込み用の部品（xlsx.full.min.js）が読み込まれていません");
  const cfb = XLSX.CFB.read(buf instanceof Uint8Array ? buf : new Uint8Array(buf), { type:"array" });
  const streams = {};
  cfb.FullPaths.forEach((p, i)=>{
    const f = cfb.FileIndex[i];
    if(f && f.type === 2) streams[p.replace(/^[^\/]*\//, "/").toUpperCase()] = f.content;   // "Root Entry/xxx" → "/XXX"
  });
  const u8 = c => c instanceof Uint8Array ? c : new Uint8Array(c || []);
  const readProps = (prefix, headerSize)=>{
    const props = {};
    const ps = streams[`${prefix}/__PROPERTIES_VERSION1.0`];
    if(!ps) return props;
    const b = u8(ps);
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    for(let off=headerSize; off+16<=b.length; off+=16){
      props[dv.getUint32(off, true) >>> 0] = { lo: dv.getUint32(off+8, true), hi: dv.getUint32(off+12, true) };
    }
    return props;
  };
  const props = readProps("", 32);
  const cpProp = props[0x3FFD0003] || props[0x3FDE0003];
  const ansi = (cpProp && MAIL_CODEPAGES[cpProp.lo]) || "shift_jis";
  const str = (prefix, id)=>{
    const w = streams[`${prefix}/__SUBSTG1.0_${id}001F`];
    if(w) return decodeMailBytes(u8(w), "utf-16le").replace(/\0+$/, "");
    const a = streams[`${prefix}/__SUBSTG1.0_${id}001E`];
    if(a) return decodeMailBytes(u8(a), ansi).replace(/\0+$/, "");
    return "";
  };
  const bin = (prefix, id)=> streams[`${prefix}/__SUBSTG1.0_${id}0102`];
  if(!Object.keys(streams).some(k=>/^\/__SUBSTG1\.0_/.test(k))) throw new Error("Outlookのメール（.msg）として読み込めませんでした");

  let body = str("", "1000");
  if(!body.trim()){
    const html = bin("", "1013");
    if(html) body = mailHtmlToText(decodeMailBytes(u8(html), ansi));
  }
  const ft = props[0x0E060040] || props[0x00390040];
  const date = ft ? new Date((ft.hi * 4294967296 + ft.lo) / 10000 - 11644473600000) : null;
  const attachments = [];
  const prefixes = new Set();
  Object.keys(streams).forEach(k=>{ const m = /^(\/__ATTACH_VERSION1\.0_#[0-9A-F]{8})\//.exec(k); if(m) prefixes.add(m[1]); });
  prefixes.forEach(pre=>{
    const name = str(pre, "3707") || str(pre, "3704") || str(pre, "3001");
    const data = bin(pre, "3701");
    if(name) attachments.push({ name, data: data ? u8(data) : null });
  });
  return {
    source: "msg",
    subject: str("", "0037"),
    fromName: str("", "0C1A") || str("", "0042"),
    fromEmail: str("", "5D01") || str("", "0C1F") || str("", "0065"),
    date: (date && !isNaN(date)) ? date : null,
    body: body.replace(/\r\n?/g, "\n"),
    attachments
  };
}

/* .eml（MIME形式）。ISO-2022-JP・Shift_JIS・UTF-8、base64・quoted-printable に対応 */
function parseEmlFile(buf){
  const raw = bytesToBinaryString(buf instanceof Uint8Array ? buf : new Uint8Array(buf));
  const result = { source:"eml", subject:"", fromName:"", fromEmail:"", date:null, body:"", attachments:[] };
  let htmlBody = "";
  const parseHeaders = text=>{
    const h = {};
    text.replace(/\r?\n[ \t]+/g, " ").split(/\r?\n/).forEach(line=>{
      const i = line.indexOf(":");
      if(i > 0) h[line.slice(0, i).trim().toLowerCase()] = line.slice(i+1).trim();
    });
    return h;
  };
  const param = (v, name)=>{ const m = new RegExp(`${name}\\*?=\\s*("([^"]*)"|[^;\\s]+)`, "i").exec(v||""); return m ? (m[2] != null ? m[2] : m[1]) : ""; };
  const walk = (part, depth)=>{
    const sep = /\r?\n\r?\n/.exec(part);
    const headText = sep ? part.slice(0, sep.index) : part;
    const bodyText = sep ? part.slice(sep.index + sep[0].length) : "";
    const h = parseHeaders(headText);
    if(depth === 0){
      result.subject = decodeMimeWords(h["subject"]);
      const from = decodeMimeWords(h["from"]);
      const m = /^(.*?)\s*<([^>]+)>/.exec(from);
      result.fromName = m ? m[1].replace(/^"|"$/g, "").trim() : "";
      result.fromEmail = m ? m[2].trim() : from.trim();
      const d = h["date"] ? new Date(h["date"]) : null;
      result.date = (d && !isNaN(d)) ? d : null;
    }
    const ctype = (h["content-type"] || "text/plain").toLowerCase();
    if(ctype.startsWith("multipart/")){
      const boundary = param(h["content-type"], "boundary");
      if(!boundary || depth > 8) return;
      bodyText.split("--" + boundary).slice(1).forEach(sub=>{
        if(/^--/.test(sub)) return;
        walk(sub.replace(/^\r?\n/, ""), depth + 1);
      });
      return;
    }
    const enc = (h["content-transfer-encoding"] || "").toLowerCase();
    const bytes = enc === "base64" ? base64ToBytes(bodyText) : enc === "quoted-printable" ? quotedPrintableToBytes(bodyText) : binaryStringToBytes(bodyText);
    const fileName = decodeMimeWords(param(h["content-disposition"], "filename") || param(h["content-type"], "name"));
    if(fileName || /attachment/i.test(h["content-disposition"] || "")){
      result.attachments.push({ name: fileName || "添付ファイル", data: bytes });
      return;
    }
    const charset = param(h["content-type"], "charset") || "iso-2022-jp";
    if(ctype.startsWith("text/plain") && !result.body) result.body = decodeMailBytes(bytes, charset);
    else if(ctype.startsWith("text/html") && !htmlBody) htmlBody = mailHtmlToText(decodeMailBytes(bytes, charset));
  };
  walk(raw, 0);
  if(!result.body.trim()) result.body = htmlBody;
  result.body = result.body.replace(/\r\n?/g, "\n");
  return result;
}

/* 添付のExcel・CSV・テキストから文字を取り出す（品目表が添付で届く場合） */
function readMailAttachmentText(att){
  const name = att.name || "";
  if(!att.data) return { text:"", note:`${name}（中身を読めませんでした）` };
  try{
    if(/\.(xlsx|xlsm|xls)$/i.test(name)){
      const wb = XLSX.read(att.data, { type:"array" });
      return { text: wb.SheetNames.map(n=>XLSX.utils.sheet_to_csv(wb.Sheets[n], { FS:"　" })).join("\n") };
    }
    if(/\.(csv|txt)$/i.test(name)){
      let t = decodeMailBytes(att.data, "utf-8");
      if(t.includes("�")) t = decodeMailBytes(att.data, "shift_jis");
      return { text: t };
    }
  }catch(e){
    return { text:"", note:`${name}（${/password|encrypt/i.test(String(e && e.message)) ? "パスワード付きのため読めません" : "読み込めませんでした"}）` };
  }
  return { text:"", note:`${name}（PDF・画像などは読み取れません。目で確認してください）` };
}

async function readMailFromFile(file){
  const buf = new Uint8Array(await file.arrayBuffer());
  const name = file.name || "";
  // .msg は先頭が D0 CF 11 E0（複合ドキュメント）
  if(buf.length > 8 && buf[0] === 0xD0 && buf[1] === 0xCF && buf[2] === 0x11 && buf[3] === 0xE0) return parseMsgFile(buf);
  if(/\.eml$/i.test(name) || /^(Received|Return-Path|From|MIME-Version|Date|Subject|Message-ID|X-[\w-]+):/im.test(bytesToBinaryString(buf.subarray(0, 2000)))) return parseEmlFile(buf);
  if(/\.(txt)$/i.test(name) || !name) return mailFromPastedText(decodeMailBytes(buf, "utf-8"));
  throw new Error("Outlookのメール（.msg）か .eml ファイルをドロップしてください");
}
function mailFromPastedText(text){
  return { source:"text", subject:"", fromName:"", fromEmail:"", date:null, body: String(text||"").replace(/\r\n?/g, "\n"), attachments:[] };
}

/* ---------- メール本文から見積依頼の内容を読み取る ---------- */
const MAIL_KG_RE = /(\d+(?:\.\d+)?)\s*(?:kg|キロ|k)(?=[^a-z]|un|$)/gi;
const MAIL_UN_RE = /(\d\s*(?:kg|k)\s*un(?![a-z])|un\s*(?:缶|容器|ペール|ﾍﾟｰﾙ|仕様|規格|ラベル)|輸出缶|輸出用|(?:^|[^a-z])un(?![a-z]))/i;
const MAIL_DOMESTIC_RE = /国内缶|国内用|国内仕様/;
const MAIL_EACH_RE = /各入目|各入り目|各荷姿|各容量|各入数/;
function mailNormalizeLine(s){
  return String(s||"").normalize("NFKC")
    .replace(/(?<=[A-Za-z0-9])[ー‐‑–—―−](?=[A-Za-z0-9])/g, "-");
}
function mailCodeKey(s){ return mailNormalizeLine(s).toUpperCase().replace(/[\s　]/g, ""); }
/* 返信・転送の引用より上（今回新しく書かれた部分）だけを取り出す */
function mailNewPartLines(body){
  const lines = String(body||"").split("\n");
  const HEAD = /^\s*(From:\s|差出人:|送信者:)/i;
  const cut = lines.findIndex((l, i)=> i > 0 && (
    /^\s*(-{2,}\s*(Original Message|元のメッセージ|Forwarded message|転送メッセージ)|>|On .+wrote:\s*$|.+のメッセージ:\s*$)/i.test(l) || HEAD.test(l) ||
    // 「______」の区切り線は、すぐ下が From:/差出人: の時だけ引用の始まりとみなす（署名の飾り線と区別）
    (/^\s*_{8,}\s*$/.test(l) && HEAD.test(lines.slice(i+1).find(x=>x.trim()) || ""))));
  return cut > 0 ? lines.slice(0, cut) : lines;
}
function mailClientCore(name){
  return String(name||"").normalize("NFKC")
    .replace(/株式会社|有限会社|合同会社|合資会社|\(株\)|\(有\)|㈱|㈲/g, " ")
    .split(/[\s　]+/).filter(t=>t && !/(営業所|支店|支社|工場|出張所|事業所|センター|営業部|事業部|本社|本店)$/.test(t))
    .join("").toLowerCase();
}
function mailClientBranches(name){
  return (String(name||"").normalize("NFKC").match(/[^\s　]+?(?=(営業所|支店|支社|工場|出張所|事業所|センター|営業部|事業部)(?:[\s　]|$))/g) || [])
    .map(b=>b.toLowerCase()).filter(b=>b.length >= 2);
}
/* 取引先の候補：特価/原価管理リストの取引先名（会社名の部分）がメールに書かれているもの。支店名も合えば上位にする */
function guessMailClients(text){
  const t = String(text||"").normalize("NFKC").toLowerCase().replace(/[\s　]/g, "");
  const seen = new Set(), out = [];
  for(const p of Store.data.products){
    const c = (p.client || "").trim();
    if(!c || seen.has(c)) continue;
    seen.add(c);
    if(/武蔵塗料/.test(c)) continue;
    const core = mailClientCore(c);
    if(core.length < 2 || !t.includes(core)) continue;
    let score = core.length * 10;
    const branches = mailClientBranches(c);
    if(branches.length) score += branches.some(b=>t.includes(b)) ? 50 : -5;
    out.push({ client: c, score });
  }
  out.sort((a, b)=> b.score - a.score || a.client.length - b.client.length);
  return out;
}
function guessMailPerson(lines, fromName, client){
  const core = mailClientCore(client);
  const NG = /^(幸い|宜しく|よろしく|必要|可能|不要|以上|予定|大丈夫|問題|こちら|下記|以下|上記|ところ|もの|こと)$/;
  for(const raw of lines.slice(0, 12)){
    const l = mailNormalizeLine(raw).trim();
    const m = /(?:の|[\s　、。]|^|社|店|所)([一-龯々]{1,4}|[ァ-ヶー]{2,8}|[ぁ-ん]{2,6})\s*(?:でございます|です)[。.!！]?/.exec(l);
    if(m && !NG.test(m[1]) && (core ? mailClientCore(l).includes(core) || /会社|㈱|\(株\)|の/.test(l) : true)) return m[1];
  }
  const sig = guessMailSignature(lines, client);
  if(sig.person) return sig.person;
  const fn = mailNormalizeLine(fromName).trim();
  if(/[一-龯ぁ-んァ-ヶ]/.test(fn)){
    const tokens = fn.replace(/株式会社|有限会社|㈱/g, " ").split(/[\s　\/／]+/).filter(t=>/^[一-龯々]{1,4}$/.test(t) && (!core || !mailClientCore(t).includes(core)));
    // 差出人名の漢字部分（例「株式会社サンプル塗装 山田」→ 山田、「Yamada / 山田太郎」→ 山田太郎）
    if(tokens.length) return tokens[0];
  }
  return "";
}
/* 署名（本文の末尾側）から会社名と担当者名を探す。「株式会社 サンプル　山田太郎」「株式会社サンプル塗装（改行）鈴木」など */
function guessMailSignature(lines, client){
  const core = mailClientCore(client);
  const LEGAL = /株式会社|有限会社|合同会社|㈱|\(株\)/;
  const isName = t=> /^[一-龯々]{1,6}$/.test(t);
  for(let i=lines.length-1; i>=0; i--){
    const l = mailNormalizeLine(lines[i]).trim();
    if(!l || /武蔵塗料/.test(l)) continue;
    if(!((core && mailClientCore(l).includes(core)) || LEGAL.test(l))) continue;
    if(/様|御中|お世話/.test(l)) continue;
    const tokens = l.split(/[\s　]+/).filter(Boolean);
    const company = tokens.filter(t=> LEGAL.test(t) || (core && mailClientCore(t) === core) || /(営業所|支店|支社|工場|本部|営業部)$/.test(t) || t === "株式会社").join(" ");
    const rest = tokens.filter(t=> !LEGAL.test(t) && !(core && mailClientCore(t) === core) && t !== "株式会社");
    let person = rest.find(isName) || "";
    if(!person){
      for(let j=i+1, seen=0; j<lines.length && seen<3; j++){
        const n = mailNormalizeLine(lines[j]).trim();
        if(!n) continue;
        seen++;
        const m = /^([一-龯々]{1,4})(?:[\s　]+[一-龯々ぁ-ん]{1,4})?$/.exec(n);
        if(m){ person = m[1]; break; }
      }
    }
    return { company: company || l, person };
  }
  return { company:"", person:"" };
}
function mailKgsOf(text){
  const kgs = [];
  let m;
  MAIL_KG_RE.lastIndex = 0;
  while((m = MAIL_KG_RE.exec(text))){
    const v = Number(m[1]);
    if(v > 0 && v <= 30 && !kgs.includes(v)) kgs.push(v);
  }
  return kgs;
}
function analyzeQuoteMail(mail){
  const s = Store.data.settings;
  const registry = new Map();
  for(const p of Store.data.products){
    const k = mailCodeKey(p.code);
    if(k && !registry.has(k)) registry.set(k, p);
  }
  const resolve = token=>{
    if(registry.has(token)) return { key: token };
    const m = /^(.*)-(\d{1,2})$/.exec(token);
    if(m && registry.has(m[1])) return { key: m[1], kg: Number(m[2]) };
    if(!token.startsWith("EC-") && registry.has("EC-" + token)) return { key: "EC-" + token };
    if(token.startsWith("EC-") && registry.has(token.slice(3))) return { key: token.slice(3) };
    return null;
  };
  const notes = [];
  const extraTexts = [];
  (mail.attachments || []).forEach(att=>{
    const r = readMailAttachmentText(att);
    if(r.text) extraTexts.push(...r.text.split("\n"));
    if(r.note) notes.push("添付：" + r.note);
  });
  const newLines = mailNewPartLines(mail.body);
  const lines = [mail.subject || "", ...newLines, ...extraTexts];
  const items = [];
  const globalKgs = [];
  let globalUn = false, globalDomestic = false, globalEach = false;
  for(const raw of lines){
    const line = mailNormalizeLine(raw);
    const upper = line.toUpperCase();
    const tokens = upper.match(/[A-Z0-9]+(?:-[A-Z0-9]+)+/g) || [];
    const found = [];
    let rest = line;
    const cut = t=>{ rest = rest.replace(new RegExp(t.replace(/[-\/\\^$*+?.()|[\]{}]/g, "\\$&"), "i"), " "); };
    const unknownTokens = [];
    for(const t of tokens){
      const r = resolve(t);
      if(r){ found.push({ product: registry.get(r.key), kg: r.kg }); cut(t); }
      else unknownTokens.push(t);
    }
    // 品名（登録名）は品番・容量・UNの判定から外す（品名の中の「PT-1698-N」や「BLACK UNDER」等の誤判定を防ぐ）
    const names = found.map(f=>mailCodeKey(f.product.name)).filter(Boolean);
    found.forEach(f=>{ if(f.product.name) rest = rest.split(mailNormalizeLine(f.product.name)).join(" "); });
    for(const t of unknownTokens){
      if(names.some(n=>n.includes(t))) { cut(t); continue; }
      if(/^[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)+$/.test(t) && t.length >= 7 && /\d{3,}/.test(t) && !/^(TEL|FAX|ISO|JIS|NO)-/.test(t)){
        found.push({ unknown: t }); cut(t);
      }
    }
    if(!found.length){
      mailKgsOf(line).forEach(k=>{ if(!globalKgs.includes(k)) globalKgs.push(k); });
      if(MAIL_UN_RE.test(line)) globalUn = true;
      if(MAIL_DOMESTIC_RE.test(line)) globalDomestic = true;
      if(MAIL_EACH_RE.test(line)) globalEach = true;
      continue;
    }
    const lineKgs = mailKgsOf(rest);
    const lineUn = MAIL_UN_RE.test(rest) ? true : MAIL_DOMESTIC_RE.test(rest) ? false : null;
    const lineEach = MAIL_EACH_RE.test(rest);
    // 未登録の品番は、お客様が書いた品名（行の残り）を品名にする
    const writtenName = rest.replace(/^[\s\d)）.．、:：・*＊]+/, "").split(/※|。|\(|（|塗料名/)[0]
      .replace(MAIL_KG_RE, "").replace(/[、,]\s*$/, "").trim().slice(0, 40);
    for(const f of found){
      const code = f.product ? f.product.code.trim() : f.unknown;
      let it = items.find(x=>x.code === code);
      if(!it){
        it = { code, name: f.product ? f.product.name : (found.length === 1 ? writtenName : ""), registered: !!f.product, kgs: [], un: lineUn, explicitKgs: false, each: lineEach };
        items.push(it);
      } else if(!it.registered && !it.name && found.length === 1){
        it.name = writtenName;   // 前の行では品番が複数で品名が分からなかった時、品名の書いてある行から入れる
      }
      const kgs = f.kg ? [f.kg] : lineKgs;
      if(kgs.length){ it.explicitKgs = true; kgs.forEach(k=>{ if(!it.kgs.includes(k)) it.kgs.push(k); }); }
      if(lineUn !== null) it.un = lineUn;
      if(lineEach) it.each = true;
    }
  }
  const defaultKgs = globalEach ? [s.baseContainerKg, s.smallContainerKg] : (globalKgs.length ? globalKgs : [s.baseContainerKg]);
  items.forEach(it=>{
    if(!it.explicitKgs) it.kgs = it.each ? [s.baseContainerKg, s.smallContainerKg] : defaultKgs.slice();
    if(it.un === null) it.un = globalUn && !globalDomestic;
    it.checked = it.registered;
  });
  const clientText = [mail.fromName, ...newLines].join("\n");
  let clients = guessMailClients(clientText);
  if(!clients.length) clients = guessMailClients([mail.fromName, mail.body].join("\n"));
  let client = clients.length ? clients[0].client : "";
  if(!client){
    // 特価/原価管理リストに無い取引先（直販のお客様など）は、署名の会社名を入れておく
    client = guessMailSignature(newLines, "").company;
    if(client) notes.push(`取引先「${client}」は特価マスタ（標準価格含む）に無いため、特価は入りません（署名から読み取り）。`);
  }
  const person = guessMailPerson(newLines, mail.fromName, client);
  // 登録に無い品番は品名で候補を探す。品名の合う製品があれば品番要確認（見積スキルと同じ決まり。2026-10-21）
  items.forEach(it=>{
    if(it.registered) return;
    const cc = mailCodeCheckFor(it.code, it.name);
    if(cc){ it.codeCheck = cc; it.checked = true; }
  });
  if(!items.length) notes.push("品番が見つかりませんでした。品番が登録済みか、本文の書き方を確認してください。");
  if(items.some(it=>it.codeCheck)) notes.push("品番が登録に無く、品名の合う製品があります（品番要確認）。作成後、編集画面で正しい品番を選んでください。");
  if(items.some(it=>!it.registered && !it.codeCheck)) notes.push("未登録の品番があります（新規品番の可能性）。必要ならチェックして追加し、単価を手入力してください。");
  return { clients, client, person, un: globalUn && !globalDomestic, items, notes, defaultKgs };
}

/* ---------- 品番の確認（見積スキルが品番候補を付けて送った品目。2026-10-21） ----------
   item.codeCheck = { requestedCode, requestedName, status, candidates:[{code,name,reasons}] } */
// お客様記載の品番ごとに、該当する行の位置をまとめる（最初の行の位置の順）
function codeCheckGroups(items){
  const groups = [];
  (items||[]).forEach((it, i)=>{
    if(!it.codeCheck) return;
    const key = it.codeCheck.requestedCode;
    let g = groups.find(x=> x.requestedCode === key);
    if(!g){ g = { requestedCode: key, indexes: [], codeCheck: it.codeCheck }; groups.push(g); }
    g.indexes.push(i);
  });
  return groups;
}
function codeCheckHtml(group, q){
  const cc = group.codeCheck;
  const kgs = group.indexes.map(i=> `${escapeHtml(String(q.items[i].capacity))}kg`).join("・");
  const own = (cc.candidates||[]).find(c=> c.code === cc.requestedCode);
  const why = own ? `（登録の品名は「${escapeHtml(own.name)}」です）` : "（この品番は登録がありません）";
  const opts = (cc.candidates||[]).map((c, n)=>
    `<option value="${escapeHtml(c.code)}">${n+1}位　${escapeHtml(c.code)}　${escapeHtml(c.name)}　（${escapeHtml((c.reasons||[]).join("・"))}）</option>`).join("");
  return `<div class="code-check-box">
      <div class="code-check-title">⚠ 品番の確認（${group.indexes.length}行：${kgs}）</div>
      <div>お客様記載：<b>${escapeHtml(cc.requestedCode)}</b>　${escapeHtml(cc.requestedName||"")}　<span class="code-check-why">${why}</span></div>
      <div class="code-check-pick">品番候補：<select data-act="code-check-select" data-code="${escapeHtml(cc.requestedCode)}">${opts}<option value="">どれでもない（お客様記載のまま・新規品番として扱う）</option></select>
        <button type="button" class="btn primary" data-act="code-check-apply" data-code="${escapeHtml(cc.requestedCode)}">この品番にする</button></div>
    </div>`;
}
// chosenCode の品番で該当行を同じ位置に作り直す（容量・UN缶はその行のまま）。null なら codeCheck だけ消す
function resolveCodeCheck(q, requestedCode, chosenCode){
  q.items = q.items.map(it=>{
    if(!it.codeCheck || it.codeCheck.requestedCode !== requestedCode) return it;
    if(!chosenCode){ const kept = Object.assign({}, it); delete kept.codeCheck; return kept; }
    const cand = (it.codeCheck.candidates||[]).find(c=> c.code === chosenCode);
    const note = String(it.note || "");
    const un = note.includes("(UN缶)");
    const rebuilt = buildQuoteItemsFromMail(chosenCode, cand ? cand.name : "", q.customerCompany || "", [Number(it.capacity)], un)[0];
    // 手で書き足した備考（既定の (国内缶)・(UN缶)・空 以外）は残す
    if(note.trim() && note.trim() !== "(国内缶)" && note.trim() !== "(UN缶)") rebuilt.note = note;
    return rebuilt;
  });
}

/* 「メールから作成」の品番要確認（2026-10-21） */
// 特価/原価管理リストの本体品番ごとの {code,name}。取込（マージ）で配列がそのまま書き換わるので、使い回さず毎回作る
function productCodeEntries(products){
  const seen = new Map();
  for(const p of (products || [])){ const c = String(p.code||"").trim(); if(c && !seen.has(c)) seen.set(c, { code: c, name: p.name || "" }); }
  return [...seen.values()];
}
// 登録に無い品番に、品名が一致・ほぼ一致する製品があれば codeCheck を返す（無ければ null＝新規品番の可能性）
function mailCodeCheckFor(code, name){
  if(!name) return null;
  const cands = rankCodeCandidates(code, name, productCodeEntries(Store.data.products), Store.data.lineCodes);
  if(!cands.some(c=> c.reasons.includes("品名が一致") || c.reasons.includes("品名がほぼ一致"))) return null;
  return { requestedCode: code, requestedName: name, status: "ambiguous", candidates: cands.map(c=> ({ code: c.code, name: c.name, reasons: c.reasons })) };
}
function mailCodeCheckTagHtml(it){
  const c = it.codeCheck.candidates || [];
  const top = c[0] ? `${escapeHtml(c[0].code)} ${escapeHtml(c[0].name)}` : "";
  return `<span class="mi-tag warn code-check-tag">品番要確認（候補 ${top}${c.length > 1 ? ` ほか${c.length - 1}件` : ""}）</span>`
    + `<div class="hint" style="margin:2px 0 0;">作成後、編集画面の「品番の確認」欄で選びます</div>`;
}
// 確認画面でチェックした品目を見積書の品目にする。品番要確認の品目はお客様記載のまま単価0・codeCheck 付き
function mailItemsForQuote(resultItems, client){
  const items = [];
  (resultItems||[]).filter(it=> it.checked && it.kgs.length).forEach(it=>{
    if(it.codeCheck){
      it.kgs.slice().sort((a, b)=> b - a).forEach(kg=> items.push({ code: it.code, name: lineNamePrefixed(it.code, it.name || ""), capacity: kg, unit: unitForName(it.name || ""),
        unitPrice: 0, note: it.un ? "(UN缶)" : "(国内缶)", priceWarning: true, codeCheck: it.codeCheck }));
    } else items.push(...buildQuoteItemsFromMail(it.code, it.name, client, it.kgs, it.un));
  });
  return items;
}

/* 読み取った1品番を見積書の品目にする（単価は特価/原価管理リストから。無ければ0円＋価格候補） */
function buildQuoteItemsFromMail(code, name, client, kgs, un){
  const s = Store.data.settings;
  const products = Store.data.products.filter(p=>p.code.trim() === code);
  const product = products.find(p=>(p.client||"") === client) || products[0] || null;
  const unit = unitForName(name || (product && product.name) || "");
  const note = un ? "(UN缶)" : "(国内缶)";
  const lineMatch = matchLineCode(code, Store.data.lineCodes);
  const cost = product ? Number(product.costPerKg) || 0 : 0;
  const all = cost > 0 ? calcPriceCandidates(cost, s, lineMatch ? lineMatch.newIndex : null) : null;
  const baseSpecial = findSpecialPriceEntry(code, client, s.baseContainerKg);
  const bigSpecial = client ? findSpecialPriceEntry(code, client, s.bigContainerKg) : null;
  const itemName = lineNamePrefixed(code, name || (product && product.name) || "");   // 品名の前にライン名を付ける
  return kgs.slice().sort((a, b)=> b - a).map(kg=>{
    const item = { code, name: itemName, capacity: kg, unit, unitPrice: 0, note };
    const sp = client ? findSpecialPriceEntry(code, client, kg) : null;
    if(sp){
      item.unitPrice = Number(sp.specialPrice);
      item.priceRef = { label: "特価マスタ登録特価", price: item.unitPrice };
      return item;
    }
    item.priceWarning = true;
    const cands = findConditionalPriceCandidates(code, client, kg, un);
    if(kg === s.smallContainerKg){
      // 4kg：16kg特価を優先して算出（無ければ18kg特価から16kgを逆算して算出）。UN缶は国内缶＋600円
      const d = smallDerivedPrices(code, client, baseSpecial, bigSpecial, s);
      if(d){
        const domestic = (baseSpecial || !d.domesticRegistered)
          ? { label: baseSpecial ? `${s.baseContainerKg}KG特価より算出` : `国内缶（${s.baseContainerKg}KG算出価格より）`, price: d.domestic } : null;
        const unCand = d.un !== null ? { label: `UN缶（国内缶＋¥${UN_CAN_ADD_FEE}）`, price: d.un } : null;
        (un ? [unCand, domestic] : [domestic, unCand]).forEach(c=>{ if(c) cands.push(c); });
      }
    } else if(kg === s.baseContainerKg){
      // 16kg：4kg特価があれば4kgから逆算（コピーの経路と同じ式）。無ければ18kg特価から逆算
      const smallSpecial = client ? findSpecialPriceEntry(code, client, s.smallContainerKg) : null;
      const sp4 = smallSpecial ? Number(smallSpecial.specialPrice) : NaN;
      if(isFinite(sp4) && sp4 > s.smallAddFee){
        cands.push({ label: `${s.smallContainerKg}KG特価より算出`, price: roundUp10((sp4 - s.smallAddFee) / (s.smallContainerKg + s.smallAddKg) * s.baseContainerKg) });
      } else if(bigSpecial){
        const d = deriveFromBigPrice(bigSpecial.specialPrice, s);
        if(d) cands.push({ label: `${s.bigContainerKg}KG特価より算出`, price: d.base });
      }
    }
    const bucket = kg === s.baseContainerKg ? "base" : kg === s.smallContainerKg ? "small" : kg === s.bigContainerKg ? "big" : null;
    if(all && bucket){
      const minPrice = getMinPrice(product, lineMatch, kg, s);
      all[bucket].slice().sort((x, y)=> (y.recommended - x.recommended) || (x.index - y.index)).forEach(c=>{
        const approval = approvalLevel(c.index, s);
        let label = `原価${cost}円/kg×指数${c.index}`;
        if(c.recommended) label += "（標準指数）";
        if(approval) label += `【${approval}】`;
        if(minPrice && c.price < minPrice) label += `【最低価格${minPrice}円未満】`;
        cands.push({ label, price: c.price });
      });
    }
    findSimilarClientPriceCandidates(code, kg, client).forEach(c=>cands.push(c));
    if(cands.length) item.calcCandidates = cands;
    return item;
  });
}

function mailReplyText(q){
  const to = q.customerPerson ? `${q.customerCompany}　${q.customerPerson}様` : `${q.customerCompany}　御中`;
  return `${to}\n\nいつもお世話になっております。\n武蔵塗料の　　　です。\n\n御見積書を添付致しましたので、ご確認の程宜しくお願い致します。\n\n何卒、宜しくお願い致します。\n`;
}
async function copyTextToClipboard(text){
  try{ await navigator.clipboard.writeText(text); return true; }
  catch(e){
    const ta = document.createElement("textarea");
    ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select();
    let ok = false;
    try{ ok = document.execCommand("copy"); }catch(e2){}
    ta.remove();
    return ok;
  }
}

const MailImport = {
  /* 確認画面を開く。file / text のどちらかを渡すと、すぐ読み込む */
  open(initial){
    const overlay = document.createElement("div");
    overlay.className = "modal-overlay";
    overlay.innerHTML = `
      <div class="modal wide mail-import-modal">
        <div class="modal-head"><h2>📧 メールから見積書を作成</h2><button class="modal-close">×</button></div>
        <div class="modal-body" id="mi-body"></div>
        <div class="modal-foot">
          <button class="btn" id="mi-cancel">キャンセル</button>
          <button class="btn primary" id="mi-create" disabled>この内容で見積書を作成</button>
        </div>
      </div>`;
    document.body.appendChild(overlay);
    const close = ()=> overlay.remove();
    overlay.querySelector(".modal-close").addEventListener("click", close);
    overlay.querySelector("#mi-cancel").addEventListener("click", close);
    const body = overlay.querySelector("#mi-body");
    const createBtn = overlay.querySelector("#mi-create");
    const state = { mail: null, result: null };
    // 確認画面のどこに落としても読み込む（ブラウザがファイルを開いてしまうのを防ぐ）
    overlay.addEventListener("dragover", e=>{ e.preventDefault(); });
    overlay.addEventListener("drop", e=>{ e.preventDefault(); MailImport.handleDataTransfer(e.dataTransfer, f=>loadFile(f), t=>loadText(t)); });

    const showPicker = (errorMsg)=>{
      createBtn.disabled = true;
      body.innerHTML = `
        ${errorMsg ? `<p class="mi-error">${escapeHtml(errorMsg)}</p>` : ""}
        <div class="mail-drop-zone" id="mi-drop">
          <div class="big">📧</div>
          <div><strong>Outlookのメールをここにドラッグ</strong>してください</div>
          <div class="hint">保存したメール（.msg / .eml）も使えます</div>
          <button type="button" class="btn" id="mi-pick">ファイルを選ぶ</button>
          <input type="file" id="mi-file" accept=".msg,.eml,.txt" style="display:none;">
        </div>
        <details class="mi-paste">
          <summary>ドラッグできない場合：メール本文を貼り付けて読み込む</summary>
          <p class="hint">新しいOutlookやWeb版では、メールを開いて本文（署名まで）をコピーし、ここに貼り付けてください。</p>
          <textarea id="mi-text" rows="8" placeholder="ここにメール本文を貼り付け"></textarea>
          <button type="button" class="btn primary" id="mi-read-text">貼り付けた本文を読み込む</button>
        </details>`;
      const drop = body.querySelector("#mi-drop");
      const fileInput = body.querySelector("#mi-file");
      body.querySelector("#mi-pick").addEventListener("click", ()=> fileInput.click());
      fileInput.addEventListener("change", ()=>{ if(fileInput.files[0]) loadFile(fileInput.files[0]); });
      drop.addEventListener("dragover", e=>{ e.preventDefault(); drop.classList.add("over"); });
      drop.addEventListener("dragleave", ()=> drop.classList.remove("over"));
      drop.addEventListener("drop", e=>{
        e.preventDefault(); e.stopPropagation(); drop.classList.remove("over");
        MailImport.handleDataTransfer(e.dataTransfer, loadFile, loadText);
      });
      body.querySelector("#mi-read-text").addEventListener("click", ()=>{
        const t = body.querySelector("#mi-text").value;
        if(!t.trim()){ toast("本文を貼り付けてください", true); return; }
        loadText(t);
      });
    };
    const loadFile = async file=>{
      body.innerHTML = `<p class="hint">「${escapeHtml(file.name || "メール")}」を読み込んでいます…</p>`;
      try{ show(await readMailFromFile(file)); }
      catch(err){ console.error(err); showPicker(err.message || String(err)); }
    };
    const loadText = text=>{
      try{ show(mailFromPastedText(text)); }
      catch(err){ console.error(err); showPicker(err.message || String(err)); }
    };
    const show = mail=>{
      state.mail = mail;
      state.result = analyzeQuoteMail(mail);
      render();
    };
    const statusOf = (it, client)=>{
      if(it.codeCheck) return mailCodeCheckTagHtml(it);
      if(!it.registered) return `<span class="mi-tag warn">未登録（新規品番の可能性）</span>`;
      const tags = it.kgs.map(kg=>{
        const sp = client ? findSpecialPriceEntry(it.code, client, kg) : null;
        if(sp) return `<span class="mi-tag ok">${kg}kg 特価 ${yen(sp.specialPrice)}</span>`;
        const cond = client ? findConditionalPriceCandidates(it.code, client, kg, it.un) : [];
        if(cond.length) return `<span class="mi-tag cond" title="${escapeHtml(cond.map(c=>c.label + " " + yen(c.price)).join(" / "))}">${escapeHtml(mailCondTagText(kg, cond))}</span>`;
        return `<span class="mi-tag">${kg}kg 単価未登録</span>`;
      });
      return tags.join(" ");
    };
    const render = ()=>{
      const { mail, result } = state;
      const s = Store.data.settings;
      const kgOptions = it=> Array.from(new Set([s.smallContainerKg, s.baseContainerKg, s.bigContainerKg, ...it.kgs])).sort((a, b)=> a - b);
      const clientOptions = result.clients.slice(0, 15).map(c=>`<option value="${escapeHtml(c.client)}" ${c.client === result.client ? "selected" : ""}>${escapeHtml(c.client)}</option>`).join("");
      body.innerHTML = `
        <table class="mi-meta">
          <tr><th>差出人</th><td>${escapeHtml(mail.fromName || "")} ${mail.fromEmail ? `&lt;${escapeHtml(mail.fromEmail)}&gt;` : ""}${mail.source === "text" ? "（貼り付けた本文）" : ""}</td></tr>
          ${mail.subject ? `<tr><th>件名</th><td>${escapeHtml(mail.subject)}${mail.date ? `（${mail.date.getMonth()+1}/${mail.date.getDate()} ${String(mail.date.getHours()).padStart(2,"0")}:${String(mail.date.getMinutes()).padStart(2,"0")}）` : ""}</td></tr>` : ""}
          <tr><th>取引先</th><td>
            <input type="text" id="mi-client" list="mi-client-list" value="${escapeHtml(result.client)}" placeholder="取引先名（特価マスタ（標準価格含む）の取引先名）">
            <datalist id="mi-client-list">${clientOptions}</datalist>
            ${result.clients.length > 1 ? `<div class="hint">候補 ${result.clients.length} 件（入力欄をクリックすると一覧が出ます）</div>` : result.clients.length ? "" : `<div class="hint">メールから取引先を特定できませんでした。入力してください。</div>`}
          </td></tr>
          <tr><th>ご担当者</th><td><input type="text" id="mi-person" value="${escapeHtml(result.person)}" placeholder="空欄なら「御中」"></td></tr>
          <tr><th>缶</th><td>
            <label><input type="radio" name="mi-can" value="un" ${result.un ? "checked" : ""}> UN缶</label>
            <label style="margin-left:14px;"><input type="radio" name="mi-can" value="domestic" ${result.un ? "" : "checked"}> 国内缶</label>
            <span class="hint" style="margin-left:10px;">${result.un ? "本文に「UN」の指定があります" : "UNの指定はありません"}（品目ごとに変更可）</span>
          </td></tr>
        </table>
        ${result.notes.length ? `<ul class="mi-notes">${result.notes.map(n=>`<li>${escapeHtml(n)}</li>`).join("")}</ul>` : ""}
        <table class="grid mi-items">
          <thead><tr><th style="width:34px;"></th><th>品番 / 品名</th><th>容量</th><th>缶</th><th>単価の状況（取引先の特価）</th></tr></thead>
          <tbody>${result.items.map((it, i)=>`
            <tr data-i="${i}" class="${it.checked ? "" : "off"}">
              <td><input type="checkbox" data-f="checked" ${it.checked ? "checked" : ""}></td>
              <td><strong>${escapeHtml(it.code)}</strong>${it.name ? `<div class="hint" style="margin:0;">${escapeHtml(it.name)}</div>` : ""}</td>
              <td class="mi-kgs">${kgOptions(it).map(kg=>`<label><input type="checkbox" data-f="kg" value="${kg}" ${it.kgs.includes(kg) ? "checked" : ""}>${kg}kg</label>`).join("")}</td>
              <td><select data-f="un"><option value="un" ${it.un ? "selected" : ""}>UN缶</option><option value="domestic" ${it.un ? "" : "selected"}>国内缶</option></select></td>
              <td class="mi-status">${statusOf(it, result.client)}</td>
            </tr>`).join("") || `<tr><td colspan="5" style="text-align:center;color:#888;padding:16px;">品番が見つかりませんでした</td></tr>`}
          </tbody>
        </table>
        <details class="mi-mailbody"><summary>メール本文を見る（読み取り元）</summary><pre>${escapeHtml(mailNewPartLines(mail.body).join("\n"))}</pre></details>
        <p style="margin-top:10px;"><button type="button" class="btn ghost small" id="mi-other">別のメールを読み込む</button></p>`;
      const refreshStatus = ()=>{
        body.querySelectorAll(".mi-items tbody tr[data-i]").forEach(tr=>{
          const it = result.items[Number(tr.dataset.i)];
          tr.querySelector(".mi-status").innerHTML = statusOf(it, result.client);
          tr.classList.toggle("off", !it.checked);
        });
        createBtn.disabled = !result.items.some(it=>it.checked && it.kgs.length);
      };
      body.querySelector("#mi-client").addEventListener("input", e=>{ result.client = e.target.value.trim(); refreshStatus(); });
      body.querySelector("#mi-person").addEventListener("input", e=>{ result.person = e.target.value.trim(); });
      body.querySelectorAll('input[name="mi-can"]').forEach(r=> r.addEventListener("change", ()=>{
        result.un = r.value === "un";
        result.items.forEach(it=>{ it.un = result.un; });
        body.querySelectorAll('.mi-items select[data-f="un"]').forEach(sel=>{ sel.value = result.un ? "un" : "domestic"; });
      }));
      body.querySelector(".mi-items").addEventListener("change", e=>{
        const tr = e.target.closest("tr[data-i]");
        if(!tr) return;
        const it = result.items[Number(tr.dataset.i)];
        const f = e.target.dataset.f;
        if(f === "checked") it.checked = e.target.checked;
        else if(f === "kg"){
          const kg = Number(e.target.value);
          it.kgs = e.target.checked ? Array.from(new Set([...it.kgs, kg])) : it.kgs.filter(k=>k !== kg);
          if(e.target.checked) it.checked = true, tr.querySelector('[data-f="checked"]').checked = true;
        }
        else if(f === "un") it.un = e.target.value === "un";
        refreshStatus();
      });
      body.querySelector("#mi-other").addEventListener("click", ()=> showPicker());
      refreshStatus();
    };

    createBtn.addEventListener("click", ()=>{
      const { mail, result } = state;
      if(!result) return;
      const client = (body.querySelector("#mi-client") || {}).value ? body.querySelector("#mi-client").value.trim() : result.client;
      const person = (body.querySelector("#mi-person") || {}).value != null ? body.querySelector("#mi-person").value.trim() : result.person;
      const items = mailItemsForQuote(result.items, client);
      if(!items.length){ toast("見積書に入れる品目を選んでください", true); return; }
      const now = new Date().toISOString();
      const q = {
        id: uid(), number: "", date: toDateInputValue(new Date()),
        customerCompany: client, customerPerson: person, officeIndex: 0, theme: "",
        deliveryDate: "従来通り", deliveryPlace: "従来通り", tradeTerms: "従来通り", validPeriod: "発行後6カ月間",
        items, remarks: DEFAULT_REMARKS, toning: DEFAULT_TONING, toningEnabled: true, trialSheetNote: "", freightNotes: DEFAULT_FREIGHT.slice(),
        seals: [null,null,null], deletedAt: null, createdAt: now, updatedAt: now,
        sourceMail: { subject: mail.subject || "", fromName: mail.fromName || "", fromEmail: mail.fromEmail || "", date: mail.date ? mail.date.toISOString() : "" }
      };
      Store.data.quotes.push(q);
      Store.save();
      close();
      App.go("editor", { quoteId: q.id });
      const undecided = items.filter(it=>!(it.unitPrice > 0)).length;
      toast(`メールから見積書を作成しました（${items.length}品目${undecided ? `・単価未決定 ${undecided}品目` : ""}）`, undecided > 0);
    });

    if(initial && initial.file) loadFile(initial.file);
    else if(initial && initial.text) loadText(initial.text);
    else showPicker();
  },

  /* ドロップされたものを読む。Outlook（従来版）はメールが .msg ファイルとして渡る。ファイルが無ければ文字として読む */
  handleDataTransfer(dt, onFile, onText){
    const file = dt && dt.files && dt.files[0];
    if(file){ onFile(file); return true; }
    const text = dt ? (dt.getData("text/plain") || "") : "";
    if(text.trim()){ onText(text); return true; }
    toast("メールを読み取れませんでした。メールを .msg で保存してドロップするか、本文を貼り付けてください", true);
    return false;
  }
};

/* ==========================================================
   画面：見積書一覧
   ========================================================== */
// 見積書一覧のワード検索（2026-10-19）：見積書の中身すべて（全品目の品番・品名・備考、宛先、見積番号、テーマ、受渡し条件、摘要・注記）から探す。
// 戻り値 { match, hitCode }。hitCode は「1つ目の品目では合わず、2つ目以降の品目で合った」時のその品番（一覧に「一致：」と出す）
function quoteSearchMatch(q, term){
  const t = normalizeForSearch(String(term||"").trim());
  if(!t) return { match:true, hitCode:"" };
  const has = v => normalizeForSearch(v).includes(t);
  const items = q.items || [];
  const itemText = it => [it.code, it.name, it.note].join(" ");
  if(items[0] && has(itemText(items[0]))) return { match:true, hitCode:"" };
  const other = items.slice(1).find(it=> has(itemText(it)));
  if(other) return { match:true, hitCode: String(other.code||"").replace(/\n/g," ").trim() };
  // 運賃の注記は配列が普通だが、古いデータで文字列などの場合もあるので、配列でなければそのまま1件として扱う
  const freight = Array.isArray(q.freightNotes) ? q.freightNotes : (typeof q.freightNotes === "string" ? [q.freightNotes] : []);
  const rest = [q.number, q.customerCompany, q.customerPerson, q.theme, q.deliveryDate, q.deliveryPlace, q.tradeTerms, q.validPeriod,
    q.remarks, q.toning, q.trialSheetNote, ...freight].map(v=> v==null ? "" : String(v)).join(" ");
  return { match: has(rest), hitCode:"" };
}

const ViewQuotes = {
  showTrash: false,
  filterText: "",

  selectedIds: new Set(),
  folderHandle: null,
  autoImportHandle: null,
  autoImportPending: false,

  render(){
    const all = Store.data.quotes;
    const trashCount = all.filter(q=>q.deletedAt).length;
    const hits = new Map();   // 検索で2つ目以降の品目が合った見積書 → その品番
    const searching = !!String(this.filterText||"").trim();
    const quotes = all.filter(q=> this.showTrash ? !!q.deletedAt : !q.deletedAt)
      .filter(q=>{ const m = quoteSearchMatch(q, this.filterText); if(m.hitCode) hits.set(q.id, m.hitCode); return m.match; })
      .slice().sort((a,b)=> (b.updatedAt||"").localeCompare(a.updatedAt||""));

    const visibleIds = new Set(quotes.map(q=>q.id));
    Array.from(this.selectedIds).forEach(id=>{ if(!visibleIds.has(id)) this.selectedIds.delete(id); });
    const selectedCount = this.showTrash ? 0 : this.selectedIds.size;
    const allSelected = !this.showTrash && quotes.length>0 && quotes.every(q=>this.selectedIds.has(q.id));

    const rows = quotes.map(q=>{
      let statusCell;
      if(this.showTrash){
        const remainMs = TRASH_RETENTION_MS - (Date.now() - new Date(q.deletedAt).getTime());
        const remainDays = Math.max(0, Math.ceil(remainMs / (24*60*60*1000)));
        statusCell = `<span class="badge draft">あと${remainDays}日で完全削除</span>`;
      } else {
        const sealedCount = q.seals.filter(Boolean).length;
        statusCell = sealedCount>0
          ? `<span class="badge sealed">検印済み (${sealedCount}/3)</span>`
          : `<span class="badge draft">未検印</span>`;
      }
      const actions = this.showTrash
        ? `<button class="btn small" data-act="restore">復元</button>
           <button class="btn small danger" data-act="purge">完全に削除</button>`
        : `<button class="btn small" data-act="open">開く</button>
           <button class="btn small ghost" data-act="dup">複製</button>
           <button class="btn small danger" data-act="del">削除</button>`;
      const firstCode = q.items[0] ? q.items[0].code.replace(/\n/g," ").trim() : "";
      const checkboxCell = this.showTrash ? "" : `<td><input type="checkbox" class="q-select" data-id="${q.id}" ${this.selectedIds.has(q.id)?"checked":""}></td>`;
      return `
        <tr data-id="${q.id}">
          ${checkboxCell}
          <td>${escapeHtml(firstCode||"(品番未設定)")}${hits.has(q.id)?`<div class="hint quote-hit">一致：${escapeHtml(hits.get(q.id))}</div>`:""}</td>
          <td>${escapeHtml(q.customerCompany||"(宛先未設定)")}${q.customerPerson? "　"+escapeHtml(q.customerPerson)+"様":""}</td>
          <td>${formatDateJp(q.date)}</td>
          <td>${q.items.length}件</td>
          <td>${statusCell}</td>
          <td class="col-actions">${actions}</td>
        </tr>`;
    }).join("");

    const headerCol = this.showTrash ? "残り日数" : "状態";
    const checkboxHeaderCell = this.showTrash ? "" : `<th style="width:34px;"><input type="checkbox" id="q-select-all" ${allSelected?"checked":""}></th>`;

    return `
      <div class="page-header">
        <div>
          <h1>${this.showTrash ? "ゴミ箱" : "見積書一覧"}</h1>
          <div class="sub">
            ${this.showTrash
              ? `削除した見積書です。削除から${TRASH_RETENTION_DAYS}日が経過すると自動的に完全削除されます（アプリを開いたときに判定されます）。`
              : `作成した見積書はこのブラウザ内に保存されます（全 ${all.length - trashCount} 件）`}
          </div>
          ${(!this.showTrash && FS_ACCESS_SUPPORTED) ? `
          <div class="sub" style="margin-top:2px;">
            自動取込フォルダ：${this.autoImportHandle
              ? `<strong>${escapeHtml(this.autoImportHandle.name)}</strong>（置かれた見積書を自動で一覧に反映します${this.autoImportPending ? "。画面をクリックすると取込みます" : ""}）`
              : "未設定"}
          </div>` : ""}
        </div>
        <div class="btn-row">
          ${this.showTrash
            ? `<button class="btn ghost" id="btn-back-to-list">← 見積書一覧に戻る</button>`
            : `<button class="btn ghost" id="btn-show-trash">🗑 ゴミ箱を表示（${trashCount}件）</button>
               ${selectedCount>0?`<button class="btn danger" id="btn-delete-selected">選択した${selectedCount}件を削除</button>`:""}
               ${FS_ACCESS_SUPPORTED?`<button class="btn ghost" id="btn-set-autoimport">${this.autoImportHandle?"自動取込フォルダを変更":"自動取込フォルダを設定"}</button>`:""}
               <button class="btn primary" id="btn-new-quote">＋ 新規見積書を作成</button>
               <button class="btn primary" id="btn-mail-quote" title="Outlookのメールをこのボタン（または一覧の画面）にドラッグするか、クリックして読み込みます">📧 メールから作成</button>`}
        </div>
      </div>
      <div class="card card-pad" style="margin-bottom:16px;">
        <div class="product-toolbar align-left" style="margin-bottom:0;">
          <input type="text" class="search-input" id="quote-search" placeholder="品番・品名でワード検索" value="${escapeHtml(this.filterText)}" title="品番・品名だけでなく、宛先・備考・摘要など見積書の中身すべてから探します">
          ${searching ? `<span class="hint" style="margin:0;">検索結果 ${quotes.length}件（見積書の中身すべてから検索）</span>` : ""}
        </div>
      </div>
      <div class="card">
        ${quotes.length ? `
        <table class="grid">
          <thead><tr>${checkboxHeaderCell}<th>品番</th><th>宛先</th><th>日付</th><th>品目数</th><th>${headerCol}</th><th style="width:190px;">操作</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>` : `
        <div class="empty-state">
          <div class="big">${this.showTrash?"🗑":"📄"}</div>
          ${searching ? "検索語に合う見積書はありません。" : this.showTrash ? "ゴミ箱は空です。" : "見積書がまだありません。「新規見積書を作成」から始めましょう。"}
        </div>`}
      </div>`;
  },

  bind(){
    // ワード検索（日本語の変換中は絞り込まず、確定してから絞り込む）
    const searchInput = document.getElementById("quote-search");
    if(searchInput){
      let composing = false;
      const schedule = (value)=>{
        clearTimeout(this._searchTimer);
        this._searchTimer = setTimeout(()=>{
          this.filterText = value;
          if(App.view !== "quotes") return;   // 入力直後に別の画面へ移った時は、その画面を描き直さない
          App.render();
          setTimeout(()=>{ const el=document.getElementById("quote-search"); if(el){ el.focus(); el.selectionStart=el.selectionEnd=el.value.length; } },0);
        }, 250);
      };
      searchInput.addEventListener("compositionstart", ()=>{ composing = true; });
      searchInput.addEventListener("compositionend", (e)=>{ composing = false; schedule(e.target.value); });
      searchInput.addEventListener("input", (e)=>{ if(composing) return; schedule(e.target.value); });
      searchInput.addEventListener("change", (e)=>{ composing = false; schedule(e.target.value); });   // 変換を確定せずに欄を離れた時も絞り込む
    }

    const newBtn = document.getElementById("btn-new-quote");
    if(newBtn) newBtn.addEventListener("click", ()=>{
      const q = {
        id: uid(), number: "", date: toDateInputValue(new Date()),
        customerCompany: "", customerPerson: "", officeIndex: 0, theme: "",
        deliveryDate: "従来通り", deliveryPlace: "従来通り", tradeTerms: "従来通り", validPeriod: "発行後6カ月間",
        items: [], remarks: DEFAULT_REMARKS, toning: DEFAULT_TONING, toningEnabled: true, trialSheetNote: "", freightNotes: DEFAULT_FREIGHT.slice(),
        seals: [null,null,null], deletedAt: null, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
      };
      Store.data.quotes.push(q);
      Store.save();
      App.go("editor", { quoteId: q.id });
    });

    // メールから作成：ボタンのクリック、またはボタン・一覧画面へのドラッグ＆ドロップ
    const mailBtn = document.getElementById("btn-mail-quote");
    if(mailBtn) mailBtn.addEventListener("click", ()=> MailImport.open());
    if(!this._mailDropBound){
      this._mailDropBound = true;
      // 画面全体で受ける（ヘッダー等に落としてもブラウザがファイルを開いてしまわないように）
      const root = document;
      const active = ()=> App.view === "quotes" && !this.showTrash && !document.querySelector(".modal-overlay");
      root.addEventListener("dragover", e=>{
        if(!active() || !e.dataTransfer) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
        document.body.classList.add("mail-dragover");
      });
      root.addEventListener("dragleave", e=>{ if(!e.relatedTarget) document.body.classList.remove("mail-dragover"); });
      root.addEventListener("drop", e=>{
        document.body.classList.remove("mail-dragover");
        if(!active()) return;
        e.preventDefault();
        MailImport.handleDataTransfer(e.dataTransfer, file=> MailImport.open({ file }), text=> MailImport.open({ text }));
      });
    }

    const trashBtn = document.getElementById("btn-show-trash");
    if(trashBtn) trashBtn.addEventListener("click", ()=>{ this.showTrash = true; this.selectedIds.clear(); App.render(); });
    const backBtn = document.getElementById("btn-back-to-list");
    if(backBtn) backBtn.addEventListener("click", ()=>{ this.showTrash = false; this.selectedIds.clear(); App.render(); });

    const selectAllBox = document.getElementById("q-select-all");
    if(selectAllBox) selectAllBox.addEventListener("change", ()=>{
      const ids = Array.from(document.querySelectorAll("#view-root tbody tr[data-id]")).map(tr=>tr.dataset.id);
      if(selectAllBox.checked) ids.forEach(id=>this.selectedIds.add(id));
      else ids.forEach(id=>this.selectedIds.delete(id));
      App.render();
    });

    document.querySelectorAll(".q-select").forEach(box=>{
      box.addEventListener("change", ()=>{
        if(box.checked) this.selectedIds.add(box.dataset.id);
        else this.selectedIds.delete(box.dataset.id);
        App.render();
      });
    });

    const deleteSelectedBtn = document.getElementById("btn-delete-selected");
    if(deleteSelectedBtn) deleteSelectedBtn.addEventListener("click", ()=>{
      const targets = Store.data.quotes.filter(q=>this.selectedIds.has(q.id) && !q.deletedAt);
      if(!targets.length) return;
      if(!confirm(`選択した見積書 ${targets.length}件をゴミ箱に移動しますか？（${TRASH_RETENTION_DAYS}日以内なら復元できます）`)) return;
      const now = new Date().toISOString();
      targets.forEach(q=>{ q.deletedAt = now; });
      this.selectedIds.clear();
      Store.save();
      App.render();
      toast(`${targets.length}件をゴミ箱に移動しました`);
    });

    // 「共有フォルダを設定」「今すぐ取込む」「見積書をエクスポート」「見積書をインポート」は廃止（2026-10-19 平井さんの指示）。
    // 自動取込フォルダの見積は、アプリを開いた時・画面をクリックした時に自動で取込む
    const setAutoImportBtn = document.getElementById("btn-set-autoimport");
    if(setAutoImportBtn) setAutoImportBtn.addEventListener("click", async ()=>{
      try{
        const handle = await window.showDirectoryPicker({ mode: "readwrite" });
        await saveAutoImportHandle(handle);
        this.autoImportHandle = handle;
        this.autoImportPending = false;
        App._autoImportDenied = false;   // 設定し直したので、許可を断った記録は消す
        toast(`自動取込フォルダを「${handle.name}」に設定しました`);
        await App.runAutoImport({ silentIfNone: true });
        App.render();
      }catch(err){
        if(err && err.name === "AbortError") return;
        console.error(err);
        toast("フォルダの設定に失敗しました: " + err.message, true);
      }
    });

    document.querySelectorAll("#view-root tbody tr[data-id]").forEach(tr=>{
      const id = tr.dataset.id;
      const openBtn = tr.querySelector('[data-act="open"]');
      if(openBtn) openBtn.addEventListener("click", ()=> App.go("editor", { quoteId:id }));

      const dupBtn = tr.querySelector('[data-act="dup"]');
      if(dupBtn) dupBtn.addEventListener("click", ()=>{
        const src = Store.data.quotes.find(q=>q.id===id);
        const copy = JSON.parse(JSON.stringify(src));
        copy.id = uid(); copy.seals=[null,null,null]; copy.deletedAt = null;
        copy.createdAt = copy.updatedAt = new Date().toISOString();
        Store.data.quotes.push(copy); Store.save();
        toast("見積書を複製しました");
        App.render();
      });

      const delBtn = tr.querySelector('[data-act="del"]');
      if(delBtn) delBtn.addEventListener("click", ()=>{
        if(!confirm(`この見積書を削除します。ゴミ箱に移動し、${TRASH_RETENTION_DAYS}日後に自動的に完全削除されます。よろしいですか？`)) return;
        const q = Store.data.quotes.find(x=>x.id===id);
        q.deletedAt = new Date().toISOString();
        Store.save();
        toast("ゴミ箱に移動しました");
        App.render();
      });

      const restoreBtn = tr.querySelector('[data-act="restore"]');
      if(restoreBtn) restoreBtn.addEventListener("click", ()=>{
        const q = Store.data.quotes.find(x=>x.id===id);
        q.deletedAt = null;
        Store.save();
        toast("見積書を復元しました");
        App.render();
      });

      const purgeBtn = tr.querySelector('[data-act="purge"]');
      if(purgeBtn) purgeBtn.addEventListener("click", ()=>{
        if(!confirm("この見積書を完全に削除します。この操作は取り消せません。よろしいですか？")) return;
        Store.data.quotes = Store.data.quotes.filter(x=>x.id!==id);
        Store.save();
        App.render();
      });
    });
  },

  showImportModal(imported){
    const overlay = document.createElement("div");
    overlay.className = "modal-overlay";
    overlay.innerHTML = `
      <div class="modal">
        <div class="modal-head"><h2>見積書の取込み</h2><button class="modal-close">×</button></div>
        <div class="modal-body">
          <p>${imported.length} 件のデータを読み込みました。取込み方法を選択してください。</p>
          <div class="tag-note">同じ見積書（ID）が既にある場合は上書きされます。無いものは新規追加されます。</div>
        </div>
        <div class="modal-foot">
          <button class="btn" id="qim-cancel">キャンセル</button>
          <button class="btn danger" id="qim-replace">全て置き換える</button>
          <button class="btn primary" id="qim-merge">既存に反映（マージ）</button>
        </div>
      </div>`;
    document.body.appendChild(overlay);
    const close = ()=> overlay.remove();
    overlay.querySelector(".modal-close").addEventListener("click", close);
    overlay.querySelector("#qim-cancel").addEventListener("click", close);
    overlay.querySelector("#qim-replace").addEventListener("click", ()=>{
      Store.data.quotes = imported;
      this.selectedIds.clear();
      Store.save(); close(); App.render();
      toast(`${imported.length} 件で見積書一覧を置き換えました`);
    });
    overlay.querySelector("#qim-merge").addEventListener("click", ()=>{
      let added=0, updated=0;
      for(const item of imported){
        const idx = Store.data.quotes.findIndex(q=>q.id===item.id);
        if(idx !== -1){ Store.data.quotes[idx] = item; updated++; }
        else { Store.data.quotes.push(item); added++; }
      }
      Store.save(); close(); App.render();
      toast(`反映しました（新規 ${added} 件 / 更新 ${updated} 件）`);
    });
  }
};

/* 特価/原価管理リストの【コピー】で作る見積書の品目（硬化剤以外）。特価が0円の容量には、特価マスタの条件別の価格（国内缶／UN缶など）を価格候補として付ける。*/
function itemsFromProductRow(p){
  const s = Store.data.settings;
  const ownSpecial = hasRecordedPrice(p.specialPrice);
  const hasAnySpecial = ownSpecial
    || !!findSpecialPriceEntry(p.code, p.client, s.baseContainerKg)
    || !!findSpecialPriceEntry(p.code, p.client, s.smallContainerKg)
    || !!findSpecialPriceEntry(p.code, p.client, s.bigContainerKg);
  let baseItem, smallItem, bigItem = null;
  if(hasAnySpecial){
    const baseMatch = (ownSpecial && Number(p.specialKg)===s.baseContainerKg) ? p : findSpecialPriceEntry(p.code, p.client, s.baseContainerKg);
    const smallMatch = (ownSpecial && Number(p.specialKg)===s.smallContainerKg) ? p : findSpecialPriceEntry(p.code, p.client, s.smallContainerKg);
    const bigMatch = (ownSpecial && Number(p.specialKg)===s.bigContainerKg) ? p : findSpecialPriceEntry(p.code, p.client, s.bigContainerKg);
    const unit = unitForName(p.name);
    baseItem = baseMatch
      ? { code:p.code, name:p.name, capacity:s.baseContainerKg, unit, unitPrice:baseMatch.specialPrice, note:"(国内缶)" }
      : { code:p.code, name:p.name, capacity:s.baseContainerKg, unit, unitPrice:0, note:"(国内缶)", priceWarning:true };
    smallItem = smallMatch
      ? { code:p.code, name:p.name, capacity:s.smallContainerKg, unit, unitPrice:smallMatch.specialPrice, note:"(国内缶)" }
      : { code:p.code, name:p.name, capacity:s.smallContainerKg, unit, unitPrice:0, note:"(国内缶)", priceWarning:true };
    if(!smallMatch && baseMatch){
      smallItem.calcCandidate = roundUp10((baseMatch.specialPrice / s.baseContainerKg) * (s.smallContainerKg + s.smallAddKg) + s.smallAddFee);
      smallItem.calcCandidateLabel = `${s.baseContainerKg}KG特価より算出`;
    }
    if(!baseMatch && smallMatch){
      baseItem.calcCandidate = roundUp10((smallMatch.specialPrice - s.smallAddFee) / (s.smallContainerKg + s.smallAddKg) * s.baseContainerKg);
      baseItem.calcCandidateLabel = `${s.smallContainerKg}KG特価より算出`;
    }
    if(bigMatch){
      bigItem = { code:p.code, name:p.name, capacity:s.bigContainerKg, unit, unitPrice:bigMatch.specialPrice, note:"(国内缶)" };
    }
    addBigDerivedCandidates(baseItem, smallItem, baseMatch, smallMatch, bigMatch, p, s);
  } else {
    const unit = unitForName(p.name);
    baseItem = { code:p.code, name:p.name, capacity:s.baseContainerKg, unit, unitPrice:0, note:"(国内缶)", priceWarning:true };
    smallItem = { code:p.code, name:p.name, capacity:s.smallContainerKg, unit, unitPrice:0, note:"(国内缶)", priceWarning:true };
  }

  if(isThinnerProduct(p)){
    [[baseItem,s.baseContainerKg],[smallItem,s.smallContainerKg],[bigItem,s.bigContainerKg]].forEach(([it,cap])=>{
      if(!it) return;
      const cands = findSimilarClientPriceCandidates(p.code, cap, p.client);
      if(cands.length) it.calcCandidates = (it.calcCandidates || []).concat(cands);
    });
  }

  // 特価が0円の容量には、条件別の価格（国内缶／UN缶など）を価格候補として先頭に付ける。18kgは特価も無く条件別の価格が登録されている時だけ行を追加する
  if(!bigItem && findConditionalPriceCandidates(p.code, p.client, s.bigContainerKg, false).length){
    bigItem = { code:p.code, name:p.name, capacity:s.bigContainerKg, unit:unitForName(p.name), unitPrice:0, note:"(国内缶)", priceWarning:true };
  }
  [[baseItem,s.baseContainerKg],[smallItem,s.smallContainerKg],[bigItem,s.bigContainerKg]].forEach(([it,cap])=> addConditionalCandidatesToItem(it, p, cap));
  const items = [ baseItem, smallItem ];
  if(bigItem) items.push(bigItem);
  return applyLineNames(items);   // 品名の前にライン名を付ける
}

/* ==========================================================
   画面：原価リスト管理
   ========================================================== */
// Kg の絞り込みの選択肢（この順で固定。データに無い Kg も出す）
const PRODUCT_KG_CHOICES = ["18", "16", "13", "4", "1.6", "1", "0.4"];
// 数字として読める Kg は "16.0" も 16 も "16" にそろえる
function productKgText(p){
  const s = String(p.specialKg ?? "").trim();
  return s !== "" && isFinite(Number(s)) ? String(Number(s)) : s;
}
// kg が空文字なら全件
function filterProductsByKg(products, kg){
  if(!kg) return products;
  return products.filter(p=>productKgText(p) === kg);
}

const ViewProducts = {
  filterCode: "",
  filterClient: "",
  filterKg: "",
  DISPLAY_LIMIT: 200,
  masterFolderHandle: null,
  // ポータルの写し（2026-12-25）：社内ポータル「見積りアプリ（試作用）」の商品データ.json と、書く前のバックアップ先
  portalFileHandle: null,
  portalBackupHandle: null,
  portalMirrorSet(){ return !!(this.portalFileHandle && this.portalBackupHandle); },
  portalMirrorLineHtml(){
    if(!this.portalMirrorSet()) return "ポータルの写し：未設定（「ポータルの写しを選ぶ」で、社内ポータル「見積りアプリ（試作用）」の商品データ.json とバックアップ先を選ぶと、特価マスタで更新した時に同じ内容を自動で書きます）";
    const m = Store.data.portalMirror;
    return `ポータルの写し：「<strong>${escapeHtml(this.portalFileHandle.name)}</strong>」に特価マスタの更新と同じ内容を自動で書きます`
      + (m ? ` ／ 最終書き込み：${formatDateTimeJp(m.writtenAt)}（${Number(m.count).toLocaleString()}件）` : "")
      + `・バックアップ「<strong>${escapeHtml(this.portalBackupHandle.name)}</strong>」に新しい5つを残します`;
  },

  // 品番・品名の検索語が変わったら、Kg の選択は「すべて」に戻す
  setCodeFilter(value){
    if(value !== this.filterCode) this.filterKg = "";
    this.filterCode = value;
  },
  // 画面の検索条件（品番・品名、取引先、Kg）に合う製品すべて（表示の上限200件では切らない）
  filteredList(){
    const t1 = normalizeForSearch(this.filterCode);
    const t2 = normalizeForSearch(this.filterClient);
    return filterProductsByKg(Store.data.products, this.filterKg).filter(p=>{
      const match1 = !t1 || normalizeForSearch(p.code+p.name).includes(t1);
      const match2 = !t2 || normalizeForSearch(p.client||"").includes(t2);
      return match1 && match2;
    });
  },
  // Excel の書き出し対象：その時の検索結果だけ（2026-10-19 平井さんの指示）
  exportTargets(){
    return this.filteredList();
  },

  render(){
    if(this.filterKg && !PRODUCT_KG_CHOICES.includes(this.filterKg)) this.filterKg = "";
    const kgSelectHtml = `<select id="product-filter-kg" class="kg-filter" title="Kgで絞り込み"><option value="">すべて</option>${
      PRODUCT_KG_CHOICES.map(v=>`<option value="${v}"${v === this.filterKg ? " selected" : ""}>${v}</option>`).join("")}</select>`;
    const list = this.filteredList();
    const truncated = list.length > this.DISPLAY_LIMIT;
    // 「更新するPC」以外は読むだけ：取込・自動更新・新しいファイルに保存は出さない（ファイル連携できないブラウザは今までどおり）
    const readOnly = FS_ACCESS_SUPPORTED && !isProductFileWriter();
    const lm = Store.productFileLastModified ? new Date(Store.productFileLastModified) : null;
    const fileUpdated = lm ? `${lm.getFullYear()}/${lm.getMonth()+1}/${lm.getDate()} ${String(lm.getHours()).padStart(2,"0")}:${String(lm.getMinutes()).padStart(2,"0")}` : "";
    const shown = truncated ? list.slice(0, this.DISPLAY_LIMIT) : list;

    const uniqueClients = Array.from(new Set(Store.data.products.map(p=>(p.client||"").trim()).filter(Boolean))).sort((a,b)=>a.localeCompare(b,"ja"));
    const clientDatalistHtml = uniqueClients.map(c=>`<option value="${escapeHtml(c)}"></option>`).join("");

    const rows = shown.map(p=>`
      <tr data-id="${p.id}">
        <td class="ro-cell">${escapeHtml(p.code)}</td>
        <td class="ro-cell">${escapeHtml(p.name)}</td>
        <td class="ro-cell" style="width:70px;">${escapeHtml(p.specialKg??"")}</td>
        <td class="ro-cell" style="width:110px;">${escapeHtml(String(p.specialPrice??""))}</td>
        <td class="ro-cell" style="width:150px;">${escapeHtml(p.client||"")}</td>
        <td class="ro-cell" style="width:120px;">${escapeHtml(String(p.costPerKg))}</td>
        <td class="ro-cell" style="width:110px;">${escapeHtml(String(p.standardPrice??""))}</td>
        <td class="ro-cell note-cell">${escapeHtml(p.note||"")}</td>
        <td class="col-actions"><button class="btn small primary copy-btn" data-act="copy-to-quote">コピー</button></td>
      </tr>`).join("");

    return `
      <div class="page-header">
        <div>
          <h1>特価マスタ（標準価格含む）</h1>
          <div class="sub">${readOnly
            ? `製品の原価（円/kg）を確認できます。このPCは商品データを読むだけです（全 ${Store.data.products.length} 件）`
            : `製品の原価（円/kg）を管理します。一覧の内容は直接編集できません。更新は「特価マスタファイルを取込む」で行ってください（全 ${Store.data.products.length} 件）`}</div>
          ${FS_ACCESS_SUPPORTED ? `
          <div class="sub" style="margin-top:2px;">
            商品データファイル：${
              readOnly && Store.productFileActive ? `<strong>${escapeHtml(Store.productFileHandle.name)}</strong> と連携中 <span class="file-mode-badge readonly">読むだけ</span>${fileUpdated ? ` ／ ファイルの更新：${fileUpdated}` : ""}。新しくなると自動で読み直します`
              : Store.productFileActive ? `<strong>${escapeHtml(Store.productFileHandle.name)}</strong> と連携中 <span class="file-mode-badge writer">更新するPC</span>`
              : Store.pendingProductFileHandle ? `<strong style="color:#c0392b;">「${escapeHtml(Store.pendingProductFileHandle.name)}」との連携が切れています。</strong> 画面のどこかをクリックすると自動で再連携します（うまくいかない場合は下の「今すぐ再連携」ボタンを押してください）`
              : "未設定（ブラウザ内に保存されています。件数が多い場合はファイル連携をおすすめします）"
            }
          </div>
          ${readOnly ? "" : `<div class="sub" style="margin-top:2px;">
            特価マスタの自動更新：${this.masterFolderHandle
              ? `フォルダ「<strong>${escapeHtml(this.masterFolderHandle.name)}</strong>」に新しい特価マスタが置かれたら、アプリを開いた時に商品データを自動で更新します`
              : "未設定（「特価マスタの自動更新フォルダを設定」で特価マスタを置くフォルダを選ぶと、新しい特価マスタで自動更新します）"}
            ${Store.data.masterSync ? `／ 最終更新：${escapeHtml(Store.data.masterSync.name)}（${formatDateTimeJp(Store.data.masterSync.appliedAt)}・${Number(Store.data.masterSync.count).toLocaleString()}件）` : ""}
          </div>
          <div class="sub" style="margin-top:2px;">${this.portalMirrorLineHtml()}</div>`}` : ""}
        </div>
        <div class="btn-row">
          ${FS_ACCESS_SUPPORTED ? `
          ${Store.pendingProductFileHandle ? `<button class="btn primary" id="btn-reconnect-product-file">今すぐ再連携</button>` : ""}
          <button class="btn ghost" id="btn-open-product-file">既存の商品データファイルを開く</button>
          ${readOnly ? "" : `<button class="btn ghost" id="btn-save-product-file">今のデータを新しいファイルに保存</button>`}
          ${Store.productFileActive ? `<button class="btn ghost" id="btn-unlink-product-file">連携を解除</button>` : ""}
          ` : ""}
          <button class="btn" id="btn-export-xlsx" title="今の検索条件（品番・品名、取引先、Kg）に合う製品だけを Excel に書き出します">Excelで書き出す（検索結果のみ）</button>
          ${readOnly ? `<button class="btn ghost" id="btn-product-file-writer" title="平井さんのPCなど、商品データを更新するPCだけで使います">このPCで商品データを更新する（パスワード）</button>` : `
          <button class="btn primary" id="btn-import-master">特価マスタファイルを取込む</button>
          ${FS_ACCESS_SUPPORTED ? `
          <button class="btn ghost" id="btn-set-master-folder">${this.masterFolderHandle ? "特価マスタの自動更新フォルダを変更" : "特価マスタの自動更新フォルダを設定"}</button>
          ${this.masterFolderHandle ? `<button class="btn" id="btn-run-master-sync">特価マスタを今すぐ確認</button>` : ""}
          ${this.portalMirrorSet() ? `
          <button class="btn ghost" id="btn-portal-mirror-set">ポータルの写しを変更</button>
          <button class="btn ghost" id="btn-portal-mirror-run">ポータルの写しを今すぐ書く</button>
          <button class="btn ghost" id="btn-portal-mirror-clear">ポータルの写しを解除</button>` : `
          <button class="btn ghost" id="btn-portal-mirror-set">ポータルの写しを選ぶ</button>`}` : ""}
          ${FS_ACCESS_SUPPORTED ? `<button class="btn ghost" id="btn-product-file-readonly">読むだけに戻す</button>` : ""}`}
        </div>
      </div>

      <div class="card card-pad" style="margin-bottom:16px;">
        <div class="product-toolbar align-left">
          <input type="text" class="search-input" id="product-search-code" placeholder="品番・品名でワード検索" value="${escapeHtml(this.filterCode)}">
          <input type="text" class="search-input" id="product-search-client" list="product-client-datalist" autocomplete="off" placeholder="取引先（会社名）でワード検索" value="${escapeHtml(this.filterClient)}">
          <datalist id="product-client-datalist">${clientDatalistHtml}</datalist>
        </div>
        ${readOnly ? "" : `<div class="format-help">
          「特価マスタファイルを取込む」は、社内システムがそのまま出力する形式（パスワード保護されていても対応）を直接読み込み、品番とKgの分解、特価0円の品番への備考自動作成（次回価格見直し等）まで自動で行います。
        </div>`}
      </div>
      ${readOnly ? "" : `<input type="file" id="master-file-import" accept=".xlsx,.xls" style="display:none;">`}

      ${truncated ? `<p class="hint" style="margin:0 0 8px;">検索結果 ${list.length.toLocaleString()} 件中、上位 ${this.DISPLAY_LIMIT} 件を表示しています。絞り込み条件を追加すると対象の行が見つかりやすくなります。</p>` : ""}
      <div class="card">
        <table class="grid item-edit-table" style="font-size:13px;">
          <thead><tr><th style="width:13%;">品番</th><th style="width:17%;">品名</th><th style="width:8%;white-space:nowrap;">Kg ${kgSelectHtml}</th><th style="width:7%;">特価</th><th style="width:11%;">取引先</th><th style="width:8%;">原価（円/kg）</th><th style="width:8%;">標準価格</th><th>備考</th><th style="width:70px;">操作</th></tr></thead>
          <tbody>${rows || (Store.pendingProductFileHandle
            ? `<tr><td colspan="9" style="text-align:center;color:#c0392b;padding:30px;">商品データファイルとの連携が切れているため表示できません。画面のどこかをクリックするか、上の「今すぐ再連携」ボタンを押してください</td></tr>`
            : `<tr><td colspan="9" style="text-align:center;color:#888;padding:30px;">該当する製品がありません</td></tr>`)}</tbody>
        </table>
      </div>
    `;
  },

  bind(){
    const codeInput = document.getElementById("product-search-code");
    const clientInput = document.getElementById("product-search-client");
    let composingCode = false, composingClient = false;

    const scheduleCodeFilter = (value)=>{
      clearTimeout(this._searchTimer);
      this._searchTimer = setTimeout(()=>{
        this.setCodeFilter(value);
        App.render();
        setTimeout(()=>{ const el=document.getElementById("product-search-code"); el.focus(); el.selectionStart=el.selectionEnd=el.value.length; },0);
      }, 250);
    };
    const scheduleClientFilter = (value)=>{
      clearTimeout(this._searchTimer2);
      this._searchTimer2 = setTimeout(()=>{
        this.filterClient = value;
        App.render();
        setTimeout(()=>{ const el=document.getElementById("product-search-client"); el.focus(); el.selectionStart=el.selectionEnd=el.value.length; },0);
      }, 250);
    };

    codeInput.addEventListener("compositionstart", ()=>{ composingCode = true; });
    codeInput.addEventListener("compositionend", (e)=>{ composingCode = false; scheduleCodeFilter(e.target.value); });
    codeInput.addEventListener("input", (e)=>{ if(composingCode) return; scheduleCodeFilter(e.target.value); });
    codeInput.addEventListener("change", (e)=>{ composingCode = false; scheduleCodeFilter(e.target.value); });

    clientInput.addEventListener("compositionstart", ()=>{ composingClient = true; });
    clientInput.addEventListener("compositionend", (e)=>{ composingClient = false; scheduleClientFilter(e.target.value); });
    clientInput.addEventListener("input", (e)=>{ if(composingClient) return; scheduleClientFilter(e.target.value); });
    clientInput.addEventListener("change", (e)=>{ composingClient = false; scheduleClientFilter(e.target.value); });

    document.getElementById("product-filter-kg").addEventListener("change", (e)=>{
      // 品番の検索が待ち中なら先に反映してから Kg を選ぶ（後から検索が走って選んだ Kg が消えないように）
      clearTimeout(this._searchTimer);
      this.setCodeFilter(codeInput.value);
      this.filterKg = e.target.value;
      App.render();
      setTimeout(()=>{ const el=document.getElementById("product-filter-kg"); if(el) el.focus(); },0);
    });

    const reconnectProductFileBtn = document.getElementById("btn-reconnect-product-file");
    if(reconnectProductFileBtn) reconnectProductFileBtn.addEventListener("click", async ()=>{
      const handle = Store.pendingProductFileHandle;
      if(!handle) return;
      try{
        if(!(await ensureFilePermission(handle, productFilePermissionMode()))){
          toast("商品データファイルへのアクセスが許可されませんでした", true);
          return;
        }
        await App.activateProductFile(handle);
        toast(`商品データファイル「${handle.name}」と再連携しました（${Store.data.products.length}件）`);
      }catch(e){
        toast("商品データファイルとの再連携に失敗しました：" + e.message, true);
      }
    });

    const openProductFileBtn = document.getElementById("btn-open-product-file");
    if(openProductFileBtn) openProductFileBtn.addEventListener("click", async ()=>{
      try{
        const [handle] = await window.showOpenFilePicker({
          types: [{ description: "商品データファイル", accept: { "application/json": [".json"] } }]
        });
        const r = await readProductFileIfChanged(handle, null);
        const products = r.products;
        Store.productFileHandle = handle;
        Store.productFileActive = true;
        Store.pendingProductFileHandle = null;
        Store.productFileLastModified = r.lastModified;
        applyProductFileData(r);
        Store.save();
        saveProductFileHandle(handle).catch(()=>{});
        App.render();
        toast(`商品データファイル「${handle.name}」と連携しました（${products.length}件）`);
      }catch(e){
        if(e.name !== "AbortError") toast("商品データファイルを開けませんでした：" + e.message, true);
      }
    });

    const saveProductFileBtn = document.getElementById("btn-save-product-file");
    if(saveProductFileBtn) saveProductFileBtn.addEventListener("click", async ()=>{
      try{
        const handle = await window.showSaveFilePicker({
          suggestedName: "商品データ.json",
          types: [{ description: "商品データファイル", accept: { "application/json": [".json"] } }]
        });
        await writeProductsToFile(handle, Store.data.products, Store.productFileExtras());
        Store.productFileHandle = handle;
        Store.productFileActive = true;
        Store.pendingProductFileHandle = null;
        try{ Store.productFileLastModified = (await handle.getFile()).lastModified; }catch(e){}
        Store.save();
        saveProductFileHandle(handle).catch(()=>{});
        App.render();
        toast(`「${handle.name}」に保存し、連携しました（${Store.data.products.length}件）`);
      }catch(e){
        if(e.name !== "AbortError") toast("商品データファイルへの保存に失敗しました：" + e.message, true);
      }
    });

    const unlinkProductFileBtn = document.getElementById("btn-unlink-product-file");
    if(unlinkProductFileBtn) unlinkProductFileBtn.addEventListener("click", ()=>{
      Store.productFileHandle = null;
      Store.productFileActive = false;
      Store.save();
      clearProductFileHandle().catch(()=>{});
      App.render();
      toast("商品データファイルとの連携を解除しました（以後はブラウザ内に保存されます）");
    });

    // 「CSVで書き出す」「CSV / Excelから取込む」は廃止（2026-10-19）。Excel はその時の検索結果だけを書き出す
    document.getElementById("btn-export-xlsx").addEventListener("click", ()=>{
      const targets = this.exportTargets();
      if(!targets.length){ toast("該当する製品がありません", true); return; }
      buildProductsXlsx(targets);
    });

    // 「更新するPC」に切り替える（パスワード）。共有ファイルに書き込むので「編集」の許可もここで求める
    const writerBtn = document.getElementById("btn-product-file-writer");
    if(writerBtn) writerBtn.addEventListener("click", ()=>{
      promptEditUnlock("このPCで商品データを更新する", async ()=>{
        try{
          if(!(await App.enableProductFileWriter())){
            toast("商品データファイルの編集が許可されなかったため、読むだけのままです。もう一度お試しください", true);
            return;
          }
          App.render();
          toast("このPCを「更新するPC」にしました。特価マスタの取込・自動更新ができます");
        }catch(e){
          setProductFileWriter(false);
          App.render();
          toast("更新するPCに切り替えられませんでした：" + e.message, true);
        }
      });
    });
    const readonlyBtn = document.getElementById("btn-product-file-readonly");
    if(readonlyBtn) readonlyBtn.addEventListener("click", ()=>{
      if(!confirm("このPCを「読むだけ」に戻しますか？（商品データファイルに書き込まなくなります）")) return;
      setProductFileWriter(false);
      App.render();
      toast("このPCを「読むだけ」に戻しました");
      App.reloadProductFileIfChanged();
    });

    const masterFileInput = document.getElementById("master-file-import");
    const importMasterBtn = document.getElementById("btn-import-master");
    if(importMasterBtn) importMasterBtn.addEventListener("click", ()=>{
      if(FS_ACCESS_SUPPORTED && !Store.productFileActive){
        toast("先に「今のデータを新しいファイルに保存」または「既存の商品データファイルを開く」で商品データファイルと連携してから取込んでください（未連携のまま大量データを取込むと保存エラーになるおそれがあります）", true);
        return;
      }
      masterFileInput.click();
    });
    if(masterFileInput) masterFileInput.addEventListener("change", async ()=>{
      const file = masterFileInput.files[0];
      if(!file) return;
      try{
        const rows = await parseMasterExcelFile(file);
        const imported = mapMasterRowsToProducts(rows);
        if(!imported.length){ toast("取込めるデータが見つかりませんでした", true); return; }
        this.showImportModal(imported, { fromMaster: true });
      }catch(err){
        console.error(err);
        toast("取込に失敗しました: " + err.message, true);
      }
      masterFileInput.value = "";
    });

    const setMasterFolderBtn = document.getElementById("btn-set-master-folder");
    if(setMasterFolderBtn) setMasterFolderBtn.addEventListener("click", async ()=>{
      try{
        const handle = await window.showDirectoryPicker({ id: "masterFolder", mode: "read" });
        this.masterFolderHandle = handle;
        saveMasterFolderHandle(handle).catch(()=>{});
        App.render();
        toast(`特価マスタの自動更新フォルダを「${handle.name}」に設定しました`);
        await App.runMasterSync({ silent: false });
      }catch(e){
        if(e.name !== "AbortError") toast("フォルダを設定できませんでした：" + e.message, true);
      }
    });
    // ポータルの写し：①ファイル → ②書き込みの許可 → ③バックアップ先フォルダ の順に選ぶ（2026-12-25）
    const portalSetBtn = document.getElementById("btn-portal-mirror-set");
    if(portalSetBtn) portalSetBtn.addEventListener("click", async ()=>{
      try{
        const [fh] = await window.showOpenFilePicker({ id: "portalMirrorFile", multiple: false, types: [{ description: "商品データ", accept: { "application/json": [".json"] } }] });
        if(!(await ensureFilePermission(fh, "readwrite"))){ toast("ポータルの写しへの書き込みが許可されませんでした", true); return; }
        toast("次に、書く前のバックアップを置くフォルダ（作業場の バックアップ\\ポータル商品データ など）を選んでください");
        const dir = await window.showDirectoryPicker({ id: "portalMirrorBackup", mode: "readwrite" });
        const ng = await checkPortalMirrorTargets(fh, dir, Store.productFileHandle);
        if(ng){ toast("ポータルの写しを設定できませんでした：" + ng, true); return; }
        this.portalFileHandle = fh; this.portalBackupHandle = dir;
        await saveHandle(PORTAL_MIRROR_FILE_KEY, fh); await saveHandle(PORTAL_MIRROR_BACKUP_KEY, dir);
        App.render();
        toast(`ポータルの写しを「${fh.name}」に設定しました。特価マスタで更新した時に同じ内容を書きます`);
      }catch(e){
        if(e.name !== "AbortError") toast("ポータルの写しを設定できませんでした：" + e.message, true);
      }
    });
    const portalRunBtn = document.getElementById("btn-portal-mirror-run");
    if(portalRunBtn) portalRunBtn.addEventListener("click", ()=> App.runPortalMirror({ silent: false }));
    const portalClearBtn = document.getElementById("btn-portal-mirror-clear");
    if(portalClearBtn) portalClearBtn.addEventListener("click", async ()=>{
      this.portalFileHandle = null; this.portalBackupHandle = null;
      try{ await clearHandle(PORTAL_MIRROR_FILE_KEY); await clearHandle(PORTAL_MIRROR_BACKUP_KEY); }catch(e){}
      App.render();
      toast("ポータルの写しを解除しました（ポータルのファイルはそのままです）");
    });
    const runMasterSyncBtn = document.getElementById("btn-run-master-sync");
    if(runMasterSyncBtn) runMasterSyncBtn.addEventListener("click", async ()=>{
      try{
        if(!(await ensureReadPermission(this.masterFolderHandle))){ toast("特価マスタのフォルダへのアクセスが許可されませんでした", true); return; }
        await App.runMasterSync({ silent: false });
      }catch(e){ toast("特価マスタの確認に失敗しました：" + e.message, true); }
    });

    document.querySelectorAll("#view-root tbody tr[data-id]").forEach(tr=>{
      const id = tr.dataset.id;
      const p = Store.data.products.find(x=>x.id===id);
      tr.querySelector('[data-act="copy-to-quote"]').addEventListener("click", ()=>{
        if(isHardener(p)){
          const unit = unitForName(p.name);
          const cap = Number(p.specialKg) || 4;
          const hasOwnPrice = hasRecordedPrice(p.specialPrice);
          const item = { code:p.code, name:p.name, capacity:cap, unit, unitPrice: hasOwnPrice ? p.specialPrice : 0, note: p.note || "(国内缶)" };
          if(!hasOwnPrice) item.priceWarning = true;
          const items = [item];
          if(cap===4){
            const cands = findHardener1kgCandidates(p);
            if(cands.length) items.push({ code:p.code, name:p.name, capacity:1, unit, unitPrice:0, note:p.note||"(国内缶)", calcCandidates:cands });
          } else if(cap===1 && !hasOwnPrice){
            const cands = findHardener1kgCandidates(p);
            if(cands.length) item.calcCandidates = cands;
          }
          const q = {
            id: uid(), number: "", date: toDateInputValue(new Date()),
            customerCompany: "", customerPerson: "", officeIndex: 0, theme: "",
            deliveryDate: "従来通り", deliveryPlace: "従来通り", tradeTerms: "従来通り", validPeriod: "発行後6カ月間",
            items: applyLineNames(items),   // 品名の前にライン名を付ける
            remarks: DEFAULT_REMARKS, toning: DEFAULT_TONING, toningEnabled: true, trialSheetNote: "", freightNotes: DEFAULT_FREIGHT.slice(),
            seals: [null,null,null], deletedAt: null, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
          };
          Store.data.quotes.push(q);
          Store.save();
          App.go("editor", { quoteId: q.id });
          if(item.priceWarning) toast("特価が未登録のため単価が0円になっています（赤色のセルをご確認ください）", true);
          return;
        }

        const items = itemsFromProductRow(p);
        const q = {
          id: uid(), number: "", date: toDateInputValue(new Date()),
          customerCompany: "", customerPerson: "", officeIndex: 0, theme: "",
          deliveryDate: "従来通り", deliveryPlace: "従来通り", tradeTerms: "従来通り", validPeriod: "発行後6カ月間",
          items,
          remarks: DEFAULT_REMARKS, toning: DEFAULT_TONING, toningEnabled: true, trialSheetNote: "", freightNotes: DEFAULT_FREIGHT.slice(),
          seals: [null,null,null], deletedAt: null, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
        };
        Store.data.quotes.push(q);
        Store.save();
        App.go("editor", { quoteId: q.id });
        if(items.some(it=>it.priceWarning)) toast("特価が未登録の容量があります（赤色のセルをご確認ください）", true);
      });
    });
  },

  showImportModal(imported, opts){
    const overlay = document.createElement("div");
    overlay.className = "modal-overlay";
    overlay.innerHTML = `
      <div class="modal">
        <div class="modal-head"><h2>原価リストの取込み</h2><button class="modal-close">×</button></div>
        <div class="modal-body">
          <p>${imported.length} 件のデータを読み込みました。取込み方法を選択してください。</p>
          <div class="tag-note">「品番」が一致する製品は原価・品名・備考を上書きします。一致しない品番は新規追加されます。</div>
          <div class="tag-note">「このファイルの内容を削除」は、このファイルと品番・取引先・Kgが一致する製品を原価リストから削除します（過去に取込んだデータを取り消したい場合に使用）。</div>
        </div>
        <div class="modal-foot">
          <button class="btn" id="im-cancel">キャンセル</button>
          <button class="btn danger" id="im-delete">このファイルの内容を削除</button>
          <button class="btn danger" id="im-replace">全て置き換える</button>
          <button class="btn primary" id="im-merge">既存に反映（マージ）</button>
        </div>
      </div>`;
    document.body.appendChild(overlay);
    const close = ()=> overlay.remove();
    overlay.querySelector(".modal-close").addEventListener("click", close);
    overlay.querySelector("#im-cancel").addEventListener("click", close);
    overlay.querySelector("#im-delete").addEventListener("click", ()=>{
      const keyOf = p => p.code.trim() + "|" + (p.client||"") + "|" + (p.specialKg??"");
      const keys = new Set(imported.map(keyOf));
      const before = Store.data.products.length;
      Store.data.products = Store.data.products.filter(p => !keys.has(keyOf(p)));
      const deleted = before - Store.data.products.length;
      Store.save(); close(); App.render();
      toast(`${deleted} 件を原価リストから削除しました`);
    });
    overlay.querySelector("#im-replace").addEventListener("click", ()=>{
      Store.data.products = imported;
      const saved = Store.save(); close(); App.render();
      toast(`${imported.length} 件で原価リストを置き換えました`);
      // 特価マスタからの取込みの時だけ、保存の後にポータルの写しにも書く（2026-12-25）
      saved.then(r=>{ if(opts && opts.fromMaster && r === "written") App.runPortalMirror({ silent: true }); });
    });
    overlay.querySelector("#im-merge").addEventListener("click", ()=>{
      // 条件別の価格の扱いは、特価マスタからの取込みかどうかで変わる（mergeImportedProducts）
      const { added, updated } = mergeImportedProducts(Store.data.products, imported, !!(opts && opts.fromMaster));
      const saved = Store.save(); close(); App.render();
      toast(`反映しました（新規 ${added} 件 / 更新 ${updated} 件）`);
      // 特価マスタからの取込みの時だけ、保存の後にポータルの写しにも書く（2026-12-25）
      saved.then(r=>{ if(opts && opts.fromMaster && r === "written") App.runPortalMirror({ silent: true }); });
    });
  }
};

/* ==========================================================
   画面：指数・最低価格リスト（ラインコード別）
   ========================================================== */
const ViewLineCodes = {
  filterText: "",
  unlocked: false,   // 設定画面と同じパスワードで解除する編集ロック（2026-10-19。設定画面のロックとは別。開き直すとロック）

  // 検索条件（ラインコード・ライン名）に合う行すべて
  filteredList(){
    const t = normalizeForSearch(this.filterText);
    return Store.data.lineCodes.filter(lc=> !t || normalizeForSearch(lc.code+lc.name).includes(t));
  },
  // Excel の書き出し対象：その時の検索結果だけ
  exportTargets(){ return this.filteredList(); },

  render(){
    const locked = !this.unlocked;
    const dis = locked ? " disabled" : "";   // ロック中はキーボードでも編集できないように disabled にする
    const list = this.filteredList();

    const rows = list.map(lc=>`
      <tr data-id="${lc.id}">
        <td style="width:16%;"><input type="text" data-f="code" value="${escapeHtml(lc.code)}"${dis}></td>
        <td><input type="text" data-f="name" value="${escapeHtml(lc.name)}"${dis}></td>
        <td style="width:90px;"><input type="number" step="0.01" data-f="newIndex" value="${lc.newIndex}"${dis}></td>
        <td style="width:140px;"><input type="number" data-f="minEnamel16" value="${lc.minEnamel16||""}" placeholder="―"${dis}></td>
        <td style="width:140px;"><input type="number" data-f="minMetallic16" value="${lc.minMetallic16||""}" placeholder="―"${dis}></td>
        <td class="col-actions"><button class="btn small danger" data-act="del"${dis}>削除</button></td>
      </tr>`).join("");

    return `
      <div class="page-header">
        <div>
          <h1>指数・最低価格</h1>
          <div class="sub">ラインコード（品番の先頭部分）ごとの標準指数（新指数）と最低価格です。単価候補の第一候補選定に使われます（全 ${Store.data.lineCodes.length} 件）</div>
        </div>
        <div class="btn-row">
          <button class="btn" id="btn-export-xlsx" title="今の検索条件に合う行だけを Excel に書き出します">Excelで書き出す（検索結果のみ）</button>
        </div>
      </div>

      <div class="settings-lock-banner ${locked?"is-locked":"is-unlocked"}">
        ${locked
          ? `<span>🔒 内容の確認はできますが、変更にはパスワードが必要です</span><button class="btn small primary" id="btn-unlock-linecodes">ロックを解除して編集する</button>`
          : `<span>🔓 編集可能な状態です</span><button class="btn small ghost" id="btn-relock-linecodes">ロックする</button>`
        }
      </div>

      <div class="card card-pad" style="margin-bottom:16px;">
        <div class="product-toolbar">
          <input type="text" class="search-input" id="lc-search" placeholder="ラインコード・ライン名で検索" value="${escapeHtml(this.filterText)}">
          <button class="btn small" id="btn-add-lc"${locked?" disabled":""}>＋ 1件追加</button>
        </div>
        <div class="format-help">
          品番の先頭がラインコードと一致する製品について、最も長く一致したラインコードの新指数を単価候補の第一候補（標準指数）として提示します。4kgの最低価格は「設定」画面の共通値を使用します。
        </div>
      </div>

      <div class="settings-lock-wrap${locked?" locked":""}">
      <div class="card">
        <table class="grid item-edit-table" style="font-size:13px;">
          <thead><tr><th>ラインコード</th><th>ライン名</th><th>新指数</th><th>最低価格(エナメル16kg)</th><th>最低価格(メタリック16kg)</th><th style="width:70px;">操作</th></tr></thead>
          <tbody>${rows || `<tr><td colspan="6" style="text-align:center;color:#888;padding:30px;">該当するデータがありません</td></tr>`}</tbody>
        </table>
      </div>
      </div>
    `;
  },

  bind(){
    const unlockBtn = document.getElementById("btn-unlock-linecodes");
    if(unlockBtn) unlockBtn.addEventListener("click", ()=> promptEditUnlock("指数・最低価格の編集ロック解除", ()=>{
      this.unlocked = true; App.render(); toast("指数・最低価格のロックを解除しました");
    }));
    const relockBtn = document.getElementById("btn-relock-linecodes");
    if(relockBtn) relockBtn.addEventListener("click", ()=>{ this.unlocked = false; App.render(); toast("指数・最低価格をロックしました"); });

    document.getElementById("lc-search").addEventListener("input", (e)=>{
      this.filterText = e.target.value;
      App.render();
      setTimeout(()=>{ const el=document.getElementById("lc-search"); el.focus(); el.selectionStart=el.selectionEnd=el.value.length; },0);
    });

    document.getElementById("btn-add-lc").addEventListener("click", ()=>{
      if(!this.unlocked) return;
      Store.data.lineCodes.unshift({ id: uid(), code:"", name:"", newIndex:0.77, minEnamel16:null, minMetallic16:null });
      Store.save();
      App.render();
    });

    // 「CSVで書き出す」「CSV / Excelから取込む」は廃止（2026-10-19）。Excel はその時の検索結果だけを書き出す（ロック中でも使える）
    document.getElementById("btn-export-xlsx").addEventListener("click", ()=>{
      const targets = this.exportTargets();
      if(!targets.length){ toast("該当するデータがありません", true); return; }
      buildLineCodesXlsx(targets);
    });

    document.querySelectorAll("#view-root tbody tr[data-id]").forEach(tr=>{
      const id = tr.dataset.id;
      const lc = Store.data.lineCodes.find(x=>x.id===id);
      tr.querySelectorAll("[data-f]").forEach(inp=>{
        inp.addEventListener("change", ()=>{
          const f = inp.dataset.f;
          if(f==="code" || f==="name") lc[f] = inp.value;
          else lc[f] = inp.value===""?null:Number(inp.value)||0;
          Store.save();
        });
      });
      tr.querySelector('[data-act="del"]').addEventListener("click", ()=>{
        if(!confirm("このラインコードを削除しますか？")) return;
        Store.data.lineCodes = Store.data.lineCodes.filter(x=>x.id!==id);
        Store.save();
        App.render();
      });
    });
  }
};

/* 編集ロックの解除（パスワード入力画面）。設定画面と指数・最低価格で共通（パスワードは SETTINGS_EDIT_PASSWORD） */
function promptEditUnlock(title, onSuccess){
  const overlay = document.createElement("div");
  overlay.className = "modal-overlay";
  overlay.innerHTML = `
    <div class="modal">
      <div class="modal-head"><h2>${escapeHtml(title)}</h2><button class="modal-close">×</button></div>
      <div class="modal-body">
        <div class="field">
          <label>パスワード</label>
          <input type="password" id="edit-unlock-pw" autocomplete="off">
        </div>
        <p class="hint" id="edit-unlock-error" style="color:#c0392b; min-height:1.2em;"></p>
      </div>
      <div class="modal-foot">
        <button class="btn" id="edit-unlock-cancel">キャンセル</button>
        <button class="btn primary" id="edit-unlock-submit">解除</button>
      </div>
    </div>`;
  document.body.appendChild(overlay);
  const close = ()=> overlay.remove();
  overlay.querySelector(".modal-close").addEventListener("click", close);
  overlay.querySelector("#edit-unlock-cancel").addEventListener("click", close);
  const pwInput = overlay.querySelector("#edit-unlock-pw");
  const errorEl = overlay.querySelector("#edit-unlock-error");
  const submit = ()=>{
    if(pwInput.value === SETTINGS_EDIT_PASSWORD){ close(); onSuccess(); }
    else { errorEl.textContent = "パスワードが正しくありません"; pwInput.value = ""; pwInput.focus(); }
  };
  overlay.querySelector("#edit-unlock-submit").addEventListener("click", submit);
  pwInput.addEventListener("keydown", (e)=>{ if(e.key==="Enter") submit(); });
  setTimeout(()=> pwInput.focus(), 0);
}

/* ==========================================================
   画面：設定（単価自動計算パラメータ・営業所）
   ========================================================== */
const ViewSettings = {
  unlocked: false,
  sealDraft: null,   // 検印 氏名リストの保存前の下書き（配列 or null）。「氏名リストを保存」まで Store には入れない（2026-11-04）。ロック・画面を離れる時に捨てる
  render(){
    const s = Store.data.settings;
    const locked = !this.unlocked;   // 営業所（発行元）はロックの対象外（2026-11-02）。係数と、検印氏名・バックアップだけを囲ってロックする
    const lockWrap = `<div class="settings-lock-wrap${locked?" locked":""}"${locked?" inert":""}>`;   // inert：ロック中は Tab・Enter でも操作できないようにする（CSS の pointer-events だけではキーボードで書き換えられるため）
    const idxInputs = s.indices.map((v,i)=>
      `<input type="number" step="0.01" min="0.1" max="0.99" data-idx="${i}" class="idx-input" value="${v}" style="width:70px;">`
    ).join(" ");
    const officeRows = s.offices.map((o,i)=>`
      <tr data-i="${i}">
        <td><input type="text" data-f="name" value="${escapeHtml(o.name)}"></td>
        <td><textarea rows="2" data-f="address">${escapeHtml(o.address)}</textarea></td>
        <td class="col-actions">${s.offices.length>1?'<button class="btn small danger" data-act="del-office">削除</button>':''}</td>
      </tr>`).join("");
    const sealSrc = this.sealDraft || s.sealNames;   // 下書きがあれば下書きを表示する
    const sealNames = sealSrc && sealSrc.length ? sealSrc : [""];
    const sealNameRows = sealNames.map((n,i)=>`
      <tr data-i="${i}">
        <td><input type="text" data-f="sealname" maxlength="6" value="${escapeHtml(n)}"></td>
        <td class="col-actions">${sealNames.length>1?'<button class="btn small danger" data-act="del-sealname">削除</button>':''}</td>
      </tr>`).join("");

    return `
      <div class="page-header">
        <div><h1>設定</h1><div class="sub">単価自動計算の各種係数と、見積書に表示する営業所情報を設定します</div></div>
      </div>

      <div class="settings-lock-banner ${locked?"is-locked":"is-unlocked"}">
        ${locked
          ? `<span>🔒 内容の確認はできますが、変更にはパスワードが必要です（営業所は除く）</span><button class="btn small primary" id="btn-unlock-settings">ロックを解除して編集する</button>`
          : `<span>🔓 編集可能な状態です</span><button class="btn small ghost" id="btn-relock-settings">ロックする</button>`
        }
      </div>

      ${lockWrap}
      <div class="card card-pad" style="margin-bottom:18px;">
        <div class="panel-section"><h3>単価自動計算の係数</h3></div>
        <p class="hint" style="margin:-4px 0 14px;">原価リストの原価（円/kg）から、以下の式で基準容量の単価候補を算出します：<br>
        売上原価 ＝（原価 ＋ 製造コスト）× 基準容量 ＋ 缶代　／　単価候補 ＝ 売上原価 × (1＋販管費率) ÷ 指数（10円単位で切り上げ）<br>
        小容量の単価候補 ＝ 基準容量の単価候補 ÷ 基準容量 ×（小容量＋換算加算kg）＋ 換算加算額（10円単位で切り上げ）<br>
        大容量の単価候補 ＝ 基準容量の単価候補 ÷ 基準容量 × 大容量 ＋ 換算加算額（10円単位で切り上げ）</p>
        <div class="field-row">
          <div class="field"><label>製造コスト（円/kg）</label><input type="number" id="s-mfg" value="${s.manufacturingCostPerKg}"></div>
          <div class="field"><label>基準容量の缶代（円）</label><input type="number" id="s-can" value="${s.canFeeBase}"></div>
          <div class="field"><label>販管費率（%）</label><input type="number" step="0.1" id="s-sga" value="${s.sgaRate*100}"></div>
        </div>
        <div class="field-row">
          <div class="field"><label>基準容量（kg）</label><input type="number" id="s-base-kg" value="${s.baseContainerKg}"></div>
          <div class="field"><label>小容量（kg）</label><input type="number" id="s-small-kg" value="${s.smallContainerKg}"></div>
          <div class="field"><label>小容量換算：加算kg</label><input type="number" id="s-small-addkg" value="${s.smallAddKg}"></div>
          <div class="field"><label>小容量換算：加算額（円）</label><input type="number" id="s-small-addfee" value="${s.smallAddFee}"></div>
        </div>
        <div class="field-row">
          <div class="field"><label>大容量（kg）</label><input type="number" id="s-big-kg" value="${s.bigContainerKg}"></div>
          <div class="field"><label>大容量換算：加算額（円）</label><input type="number" id="s-big-addfee" value="${s.bigAddFee}"></div>
        </div>
        <div class="field">
          <label>利益率指数（5段階・低いほど高単価＝高利益）</label>
          <div>${idxInputs}</div>
          <div class="hint">既定値: 0.62 / 0.72 / 0.77（標準） / 0.82 / 0.87</div>
        </div>
        <div class="field-row">
          <div class="field" style="max-width:260px;">
            <label>課長判断が必要な指数の上限</label>
            <input type="number" step="0.01" id="s-manager-limit" value="${s.managerApprovalIndex}">
            <div class="hint">プリセット最大値を超え、この値までは課長判断で使用可。これを超える場合は副部長以上の判断が必要、として見積編集画面に警告表示します。</div>
          </div>
          <div class="field" style="max-width:260px;">
            <label>4kgの最低価格（全ライン共通・円）</label>
            <input type="number" id="s-min4kg" value="${s.minPrice4kg}">
            <div class="hint">「指数・最低価格」画面のラインコード別最低価格は16kgのみに適用され、4kgはこの共通値が使われます。</div>
          </div>
        </div>
        <div class="btn-row"><button class="btn primary" id="btn-save-settings">係数を保存</button></div>
      </div>
      </div>

      <div class="card card-pad">
        <div class="panel-section"><h3>営業所（発行元）</h3></div>
        <p class="hint" style="margin:-4px 0 14px;">見積書の発行元として選択できる営業所と、印字される住所です。</p>
        <table class="grid item-edit-table">
          <thead><tr><th style="width:26%;">営業所名</th><th>住所・連絡先</th><th style="width:70px;"></th></tr></thead>
          <tbody id="office-rows">${officeRows}</tbody>
        </table>
        <div class="btn-row" style="margin-top:12px;">
          <button class="btn small" id="btn-add-office">＋ 営業所を追加</button>
          <button class="btn primary" id="btn-save-offices">営業所情報を保存</button>
        </div>
      </div>

      ${lockWrap}
      <div class="card card-pad" style="margin-top:18px;">
        <div class="panel-section"><h3>検印 氏名リスト</h3></div>
        <p class="hint" style="margin:-4px 0 14px;">検印時にプルダウンから選択できる氏名の一覧です。リストにない氏名も自由入力欄で入力できます。部署は「${escapeHtml(FIXED_SEAL_DEPT)}」に固定されています。</p>
        <table class="grid item-edit-table">
          <thead><tr><th>氏名</th><th style="width:70px;"></th></tr></thead>
          <tbody id="sealname-rows">${sealNameRows}</tbody>
        </table>
        <div class="btn-row" style="margin-top:12px;">
          <button class="btn small" id="btn-add-sealname">＋ 氏名を追加</button>
          <button class="btn primary" id="btn-save-sealnames">氏名リストを保存</button>
        </div>
      </div>

      <div class="card card-pad" style="margin-top:18px;">
        <div class="panel-section"><h3>バックアップ（復元ポイント）</h3></div>
        <p class="hint" style="margin:-4px 0 14px;">
          アプリを開いたときに毎日${BACKUP_HOUR}:00以降であれば自動的にバックアップを作成し、直近${BACKUP_RETENTION_DAYS}日分を保持します（それより古いものは自動的に削除されます）。
          ${BACKUP_HOUR}:00より前にしかアプリを開かない日は作成されない点にご注意ください。
        </p>
        <div class="btn-row" style="margin-bottom:12px;">
          <button class="btn small primary" id="btn-backup-now">＋ 今すぐバックアップを作成</button>
        </div>
        ${this.renderBackupList()}
      </div>
      </div>
    `;
  },

  renderBackupList(){
    const backups = (Store.data.backups||[]).slice().sort((a,b)=> b.createdAt.localeCompare(a.createdAt));
    if(!backups.length) return `<p class="hint">バックアップはまだありません。</p>`;
    const rows = backups.map(b=>`
      <tr data-id="${b.id}">
        <td>${formatDateTimeJp(b.createdAt)}${b.manual?' <span class="badge draft">手動</span>':' <span class="badge sealed">自動</span>'}</td>
        <td>見積書${b.snapshot.quotes.length}件 ／ 原価リスト${b.snapshot.products.length}件</td>
        <td class="col-actions">
          <button class="btn small" data-act="restore-backup">復元</button>
          <button class="btn small danger" data-act="delete-backup">削除</button>
        </td>
      </tr>`).join("");
    return `
      <table class="grid item-edit-table">
        <thead><tr><th style="width:220px;">作成日時</th><th>内容</th><th style="width:150px;"></th></tr></thead>
        <tbody id="backup-rows">${rows}</tbody>
      </table>`;
  },

  // 検印 氏名リストの下書き操作（2026-11-04）。Store は書き換えず、「氏名リストを保存」で確定する
  ensureSealDraft(){
    if(!this.sealDraft){
      const cur = Store.data.settings.sealNames;
      this.sealDraft = cur && cur.length ? cur.slice() : [""];
    }
    return this.sealDraft;
  },
  setSealDraftName(i, v){ this.ensureSealDraft()[i] = String(v).trim(); },
  addSealDraft(){ this.ensureSealDraft().push(""); },
  deleteSealDraft(i){ this.ensureSealDraft().splice(i,1); },
  discardSealDraft(){
    const had = !!this.sealDraft;
    this.sealDraft = null;
    return had;
  },
  saveSealNames(){
    const src = this.sealDraft || Store.data.settings.sealNames || [];
    const cleaned = src.map(n=>n.trim()).filter(n=>n);
    Store.data.settings.sealNames = cleaned.length ? cleaned : [""];
    Store.save();
    this.sealDraft = null;
  },
  // ロックする：保存していない氏名リストの変更は取り消す。トーストの文言を返す
  relock(){
    this.unlocked = false;
    return this.discardSealDraft()
      ? "設定をロックしました。保存していない氏名リストの変更を取り消しました"
      : "設定をロックしました";
  },

  promptUnlock(){
    promptEditUnlock("設定の編集ロック解除", ()=>{
      this.unlocked = true;
      App.render();
      toast("設定のロックを解除しました");
    });
  },

  bind(){
    const unlockBtn = document.getElementById("btn-unlock-settings");
    if(unlockBtn) unlockBtn.addEventListener("click", ()=> this.promptUnlock());
    const relockBtn = document.getElementById("btn-relock-settings");
    if(relockBtn) relockBtn.addEventListener("click", ()=>{
      const msg = this.relock();
      App.render();
      toast(msg);
    });

    document.getElementById("btn-save-settings").addEventListener("click", ()=>{
      const s = Store.data.settings;
      s.manufacturingCostPerKg = Number(document.getElementById("s-mfg").value)||0;
      s.canFeeBase = Number(document.getElementById("s-can").value)||0;
      s.sgaRate = (Number(document.getElementById("s-sga").value)||0)/100;
      s.baseContainerKg = Number(document.getElementById("s-base-kg").value)||16;
      s.smallContainerKg = Number(document.getElementById("s-small-kg").value)||4;
      s.smallAddKg = Number(document.getElementById("s-small-addkg").value)||0;
      s.smallAddFee = Number(document.getElementById("s-small-addfee").value)||0;
      s.bigContainerKg = Number(document.getElementById("s-big-kg").value)||18;
      s.bigAddFee = Number(document.getElementById("s-big-addfee").value)||0;
      s.managerApprovalIndex = Number(document.getElementById("s-manager-limit").value)||0.95;
      s.minPrice4kg = Number(document.getElementById("s-min4kg").value)||0;
      s.indices = Array.from(document.querySelectorAll(".idx-input")).map(i=>Number(i.value)||0.01)
        .sort((a,b)=>a-b);
      Store.save();
      toast("係数を保存しました");
      App.render();
    });

    document.getElementById("btn-add-office").addEventListener("click", ()=>{
      Store.data.settings.offices.push({ name:"", address:"" });
      Store.save(); App.render();
    });

    document.querySelectorAll("#office-rows tr").forEach(tr=>{
      const i = Number(tr.dataset.i);
      tr.querySelectorAll("[data-f]").forEach(inp=>{
        inp.addEventListener("change", ()=>{ Store.data.settings.offices[i][inp.dataset.f] = inp.value; });
      });
      const delBtn = tr.querySelector('[data-act="del-office"]');
      if(delBtn) delBtn.addEventListener("click", ()=>{
        Store.data.settings.offices.splice(i,1);
        Store.save(); App.render();
      });
    });

    document.getElementById("btn-save-offices").addEventListener("click", ()=>{
      Store.save();
      toast("営業所情報を保存しました");
    });

    document.getElementById("btn-add-sealname").addEventListener("click", ()=>{
      this.addSealDraft();
      App.render();
    });

    document.querySelectorAll("#sealname-rows tr").forEach(tr=>{
      const i = Number(tr.dataset.i);
      tr.querySelector('[data-f="sealname"]').addEventListener("change", (e)=>{
        this.setSealDraftName(i, e.target.value);
      });
      const delBtn = tr.querySelector('[data-act="del-sealname"]');
      if(delBtn) delBtn.addEventListener("click", ()=>{
        this.deleteSealDraft(i);
        App.render();
      });
    });

    document.getElementById("btn-save-sealnames").addEventListener("click", ()=>{
      this.saveSealNames();
      toast("氏名リストを保存しました");
      App.render();
    });

    document.getElementById("btn-backup-now").addEventListener("click", ()=>{
      Store.createManualBackup();
      toast("バックアップを作成しました");
      App.render();
    });

    document.querySelectorAll("#backup-rows tr[data-id]").forEach(tr=>{
      const id = tr.dataset.id;
      const restoreBtn = tr.querySelector('[data-act="restore-backup"]');
      if(restoreBtn) restoreBtn.addEventListener("click", ()=>{
        if(!confirm("このバックアップ時点の状態に復元します。現在の見積書・原価リスト・設定などはすべてこのバックアップの内容で上書きされます。よろしいですか？")) return;
        Store.restoreBackup(id);
        toast("復元しました");
        App.go("quotes");
      });
      const delBtn = tr.querySelector('[data-act="delete-backup"]');
      if(delBtn) delBtn.addEventListener("click", ()=>{
        if(!confirm("このバックアップを削除しますか？")) return;
        Store.data.backups = Store.data.backups.filter(b=>b.id!==id);
        Store.save();
        App.render();
      });
    });
  }
};

/* ==========================================================
   見積書シート描画（原本Excelのレイアウトを再現／画面プレビューと印刷で共通利用）
   ========================================================== */
const LOGO_DATA_URI = "data:image/png;base64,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";

function getOffice(quote, settings){
  return settings.offices[quote.officeIndex] || settings.offices[0] || { name:"", address:"" };
}

function renderQuoteSheetHTML(quote, settings){
  const office = getOffice(quote, settings);
  const hasPerson = !!(quote.customerPerson && quote.customerPerson.trim());
  const customerLine = hasPerson
    ? `${escapeHtml(quote.customerCompany)}`
    : `${escapeHtml(quote.customerCompany)}　御中`;

  const qItems = quote.items;
  const itemRows = qItems.map((it, idx) => {
    const sameAsPrev = idx>0 && sameQuoteItem(qItems[idx-1], it);
    const capRow = `<td class="col-cap">${escapeHtml(it.capacity)} ${escapeHtml(it.unit||"Kg")}</td>
      <td class="col-price">${yen(it.unitPrice)}</td>
      <td class="col-note">${escapeHtml(it.note||"")}</td>`;
    if(sameAsPrev){
      return `<tr>${capRow}</tr>`;
    }
    let span = 1;
    for(let j=idx+1; j<qItems.length; j++){
      if(sameQuoteItem(qItems[j], it)) span++;
      else break;
    }
    const spanAttr = span>1 ? ` rowspan="${span}"` : "";
    return `<tr>
      <td class="col-code"${spanAttr}>${nl2br(quoteCellText(it.code))}</td>
      <td class="col-name"${spanAttr}>${nl2br(quoteCellText(it.name))}</td>
      ${capRow}
    </tr>`;
  }).join("");

  const sealBoxes = quote.seals.map(seal=>{
    if(!seal) return `<div class="qs-seal-box"></div>`;
    return `<div class="qs-seal-box">
      <div class="qs-seal-stamp">${sealStampInnerHTML(seal)}</div>
    </div>`;
  }).join("");

  return `
    <div class="quote-sheet">
      <div class="qs-logo-row">
        <img class="qs-logo" src="${LOGO_DATA_URI}" alt="musashi paint">
      </div>
      <div class="qs-no">${escapeHtml(quote.number||"")}</div>
      <div class="qs-title-row">
        <div style="flex:0 0 60px;"></div>
        <div class="qs-title">御　見　積　書</div>
        <div class="qs-date" style="flex:0 0 auto;">${formatDateJp(quote.date)}</div>
      </div>

      <div class="qs-head-row">
        <div class="qs-customer">
          ${customerLine}
          ${hasPerson ? `<div class="person">${escapeHtml(quote.customerPerson)}　様</div>` : ""}
        </div>
        <div class="qs-office">
          <div class="office-name">${escapeHtml(office.name)}</div>
          <div>${nl2br(office.address)}</div>
        </div>
      </div>

      <div class="qs-lead">下記の通り御見積り申し上げます。</div>

      <div class="qs-body-row">
        <div class="qs-meta-col">
          <table class="qs-meta-table">
            <tr><td class="label">テーマ/ユーザー名</td><td>${escapeHtml(quote.theme||"")}</td></tr>
            <tr><td class="label">受渡し期日又は納期</td><td>${escapeHtml(quote.deliveryDate||"")}</td></tr>
            <tr><td class="label">受　渡　し　場　所</td><td>${escapeHtml(quote.deliveryPlace||"")}</td></tr>
            <tr><td class="label">御　取　引　方　法</td><td>${escapeHtml(quote.tradeTerms||"")}</td></tr>
            <tr><td class="label">有　効　期　限</td><td>${escapeHtml(quote.validPeriod||"")}</td></tr>
          </table>
        </div>
        <div class="qs-seal-col">${sealBoxes}</div>
      </div>

      <table class="qs-item-table">
        <thead>
          <tr>
            <th class="col-code">品　番</th>
            <th class="col-name">品　名</th>
            <th class="col-cap">容　量</th>
            <th class="col-price">単　価</th>
            <th class="col-note">備　考</th>
          </tr>
        </thead>
        <tbody>
          ${itemRows || `<tr><td colspan="5" style="text-align:center;color:#888;">品目が登録されていません</td></tr>`}
        </tbody>
      </table>
      <div class="qs-remarks">
        <div><span class="r-title">摘要：</span>${escapeHtml(quote.remarks||"")}</div>
        <div>${quote.toningEnabled===false ? "今回は調色料の請求は御座いません" : escapeHtml(quote.toning||"")}</div>
        <div>～運賃について～</div>
        ${(quote.freightNotes||[]).map(n=>`<div>${escapeHtml(n)}</div>`).join("")}
      </div>
    </div>`;
}

/* ---------- 新試算表シート ---------- */
function buildTrialSheetGroups(quote, settings){
  const s = settings;
  const seen = [];
  const byCode = new Map();
  quote.items.forEach(it=>{
    const code = (it.code||"").trim();
    if(!byCode.has(code)){ byCode.set(code, []); seen.push(code); }
    byCode.get(code).push(it);
  });

  const shapeFor = cap => {
    if(Number(cap)===Number(s.baseContainerKg)) return "base";
    if(Number(cap)===Number(s.smallContainerKg)) return "small";
    if(Number(cap)===Number(s.bigContainerKg)) return "big";
    return null;
  };

  return seen.map(code=>{
    const groupItems = byCode.get(code);
    const first = groupItems[0];
    const product = Store.data.products.find(p=>p.code.trim()===code);
    const manualCostItem = groupItems.find(it=>it.manualCostPerKg!==undefined && it.manualCostPerKg!=="");
    const realCost = product ? (Number(product.costPerKg)||0) : (manualCostItem ? (Number(manualCostItem.manualCostPerKg)||0) : 0);
    // 指数は品番ごとの5段（標準指数があれば真ん中に、無ければ0.75）。見出しもこの5段にする（2026-10-21）
    const lineMatchIdx = matchLineCode(code, Store.data.lineCodes);
    const recIdx = normalizeRecommendedIndex(lineMatchIdx ? lineMatchIdx.newIndex : null);
    const candReal = calcPriceCandidates(realCost, s, recIdx);
    const candZero = calcPriceCandidates(0, s, recIdx);

    const presentCaps = [];
    [s.baseContainerKg, s.smallContainerKg, s.bigContainerKg].forEach(c=>{
      if(groupItems.some(it=>Number(it.capacity)===Number(c)) && !presentCaps.includes(Number(c))) presentCaps.push(Number(c));
    });
    groupItems.forEach(it=>{ const c=Number(it.capacity); if(!presentCaps.includes(c)) presentCaps.push(c); });

    const rowFor = (cap, costType, cand) => {
      const shape = shapeFor(cap);
      const matchItem = groupItems.find(it=>Number(it.capacity)===cap);
      return {
        capacity: cap,
        costType,
        costPerKg: costType==="サンプル原価" ? realCost : 0,
        manufacturingCost: s.manufacturingCostPerKg,
        gBase: cand.gBase,
        hBase: cand.hBase,
        candidates: shape ? cand[shape] : null,
        decidedPrice: matchItem ? matchItem.unitPrice : null
      };
    };

    const rows = [
      ...presentCaps.map(c=>rowFor(c, "サンプル原価", candReal)),
      ...presentCaps.map(c=>rowFor(c, "希望原価", candZero))
    ];

    // 備考欄：各品番ごとに実際に選んだ指数（設定指数）と、硬化剤/シンナーで参考にした既存の特価情報を自動で記載する
    // 標準指数は備考欄には出さず、試算表内の別枠（標準指数一覧）にまとめる
    const refLines = [];
    const lineMatch = matchLineCode(code, Store.data.lineCodes);
    groupItems.forEach(it=>{
      if(it.appliedIndex!==undefined && it.appliedIndex!==null){
        refLines.push(`設定指数（${it.capacity}${it.unit||"Kg"}）：${Number(it.appliedIndex).toFixed(2)}`);
      }
      if(it.priceRef && (isHardener(it) || isThinnerProduct(it))){
        refLines.push(`参考価格（${it.capacity}${it.unit||"Kg"}）：${displayCandidateLabel(it.priceRef.label)} ${yen(it.priceRef.price)}`);
      }
    });

    return {
      code, name: first.name,
      indices: priceIndexSteps(recIdx),
      note: product ? (product.note||"") : (first.note||""),
      refLines,
      recommendedIndexNote: lineMatch ? `${code}：標準指数 ${lineMatch.newIndex}（${lineMatch.code}／${lineMatch.name}）` : null,
      capsCountPerType: presentCaps.length,
      rows
    };
  });
}

function renderTrialSheetHTML(quote, settings){
  const s = settings;
  const groups = buildTrialSheetGroups(quote, settings);
  const sgaPct = Math.round(s.sgaRate*100);
  const primarySeal = quote.seals.find(Boolean) || null;

  // 指数の見出しは品番ごとの5段。表の見出しは1つ目の品番、2つ目以降は品番の前に見出しの行を入れる
  const idxTh = list=> list.map(i=>`<th class="col-idx">${i.toFixed(2)}</th>`).join("");
  const idxHeaders = idxTh(groups.length ? groups[0].indices : priceIndexSteps(null));

  const bodyRows = groups.map((g, gi)=>{
    const total = g.rows.length;
    const subHead = gi === 0 ? "" : `<tr class="ts-subhead"><th colspan="8" class="ts-subhead-label">指数</th>${idxTh(g.indices)}<th></th><th></th></tr>`;
    return subHead + g.rows.map((r, i)=>{
      const cells = [];
      if(i===0){
        cells.push(`<td class="col-code" rowspan="${total}">${nl2br(g.code)}</td>`);
        cells.push(`<td class="col-name" rowspan="${total}">${nl2br(g.name)}</td>`);
      }
      const isFirstOfBlock = (i===0) || (i===g.capsCountPerType);
      cells.push(isFirstOfBlock
        ? `<td class="col-costtype" rowspan="${g.capsCountPerType}">${escapeHtml(r.costType)}</td>`
        : "");
      cells.push(`<td class="col-cost">${yen(r.costPerKg)}</td>`);
      cells.push(`<td class="col-mfgcost">${yen(r.manufacturingCost)}</td>`);
      cells.push(`<td class="col-cap">${escapeHtml(String(r.capacity))}kg</td>`);
      cells.push(`<td class="col-gbase">${yen(r.gBase)}</td>`);
      cells.push(`<td class="col-hbase">${yen(r.hBase)}</td>`);
      cells.push(r.candidates
        ? r.candidates.map(c=>`<td class="col-idx">${yen(c.price)}</td>`).join("")
        : g.indices.map(()=>`<td class="col-idx">—</td>`).join(""));
      cells.push(`<td class="col-decided">${r.decidedPrice!=null ? yen(r.decidedPrice) : ""}</td>`);
      if(i===0){
        const noteHtml = [g.note, ...g.refLines].filter(Boolean).map(escapeHtml).join("<br>");
        cells.push(`<td class="col-note" rowspan="${total}">${noteHtml}</td>`);
      }
      return `<tr>${cells.filter(c=>c!=="").join("")}</tr>`;
    }).join("");
  }).join("");

  return `
    <div class="trial-sheet">
      <div class="ts-title">販売価格試算表</div>
      <div class="ts-meta-row">
        <div class="placeholder">[販売店]　[担当者宛名]</div>
        <div>試算日　${formatDateJp(quote.date)}</div>
      </div>
      <div class="ts-customer-row">
        ${escapeHtml(quote.customerCompany||"")}${quote.customerPerson?"　"+escapeHtml(quote.customerPerson)+"　様":""}
        ${quote.theme ? `　／　ユーザー：${escapeHtml(quote.theme)}` : ""}
      </div>
      <table class="ts-table">
        <thead>
          <tr>
            <th class="col-code">品番</th><th class="col-name">品名</th><th class="col-costtype">原価の種類</th>
            <th class="col-cost">k原価</th><th class="col-mfgcost">製造コスト</th><th class="col-cap">入目</th>
            <th class="col-gbase">売上原価</th><th class="col-hbase">×販管費${sgaPct}%</th>
            ${idxHeaders}
            <th class="col-decided">決定価格</th><th class="col-note">備考</th>
          </tr>
        </thead>
        <tbody>${bodyRows}</tbody>
      </table>
      ${(()=>{
        const idxNotes = groups.map(g=>g.recommendedIndexNote).filter(Boolean);
        if(!idxNotes.length) return "";
        return `
      <div class="ts-recidx-box">
        <div class="ts-recidx-title">標準指数</div>
        <div class="ts-recidx-list">${idxNotes.map(t=>`<div class="ts-recidx-item">${escapeHtml(t)}</div>`).join("")}</div>
      </div>`;
      })()}
      ${quote.trialSheetNote ? `
      <div class="ts-note-box">
        <div class="ts-note-title">備考</div>
        <div class="ts-note-body">${escapeHtml(quote.trialSheetNote).replace(/\n/g,"<br>")}</div>
      </div>` : ""}
      <div class="ts-footer-row">
        <div class="ts-footer-box"></div>
        <div class="ts-footer-box"></div>
        <div class="ts-footer-box">${primarySeal ? `<div class="qs-seal-stamp">${sealStampInnerHTML(primarySeal)}</div>` : ""}</div>
      </div>
    </div>`;
}

/* ---------- 社内用の見積シート出力（2026-12-16）----------
   共有フォルダの見本の Excel（見積書・試算表のブック）を読むだけで開き、決まったセルに値を書いた
   新しい xlsx をダウンロードする。見本は IndexedDB にファイルハンドルとして覚える。見本には書き込まない。
   書き込む内容・XML の書き換えは js/internal_sheet.js（planInternalSheet・fillInternalTemplate）。 */
const INTERNAL_SHEET_TEMPLATE_KEY = "internalSheetTemplate";
async function saveTemplateHandle(handle){
  const db = await openHandleDb();
  return new Promise((resolve, reject)=>{
    const tx = db.transaction(DIR_HANDLE_STORE, "readwrite");
    tx.objectStore(DIR_HANDLE_STORE).put(handle, INTERNAL_SHEET_TEMPLATE_KEY);
    tx.oncomplete = ()=> resolve();
    tx.onerror = ()=> reject(tx.error);
  });
}
async function loadTemplateHandle(){
  const db = await openHandleDb();
  return new Promise((resolve, reject)=>{
    const tx = db.transaction(DIR_HANDLE_STORE, "readonly");
    const req = tx.objectStore(DIR_HANDLE_STORE).get(INTERNAL_SHEET_TEMPLATE_KEY);
    req.onsuccess = ()=> resolve(req.result || null);
    req.onerror = ()=> reject(req.error);
  });
}
async function pickTemplateHandle(){
  const [handle] = await window.showOpenFilePicker({
    types: [{ description: "社内用見積シートの見本（Excel）", accept: { "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [".xlsx"] } }]
  });
  await saveTemplateHandle(handle);
  return handle;
}
/* 見本のバイト列。パスワード付き（先頭が D0 CF 11 E0）なら復号する */
async function readTemplateBytes(handle){
  const opts = { mode: "read" };
  if((await handle.queryPermission(opts)) !== "granted" && (await handle.requestPermission(opts)) !== "granted"){
    throw new Error("見本の Excel を読む許可がありません");
  }
  const file = await handle.getFile();
  const buf = await file.arrayBuffer();
  const b = new Uint8Array(buf);
  if(b[0] === 0xD0 && b[1] === 0xCF && b[2] === 0x11 && b[3] === 0xE0) return new Uint8Array(await decryptProtectedXlsx(buf));
  return b;
}
function internalSheetFileName(quote){
  const dateStr = (quote.date || toDateInputValue(new Date())).replace(/-/g, "");
  const firstCode = (quote.items && quote.items[0] && quote.items[0].code) ? String(quote.items[0].code).trim() : "";
  const base = [dateStr, (quote.customerCompany || "").trim(), firstCode].filter(Boolean).join("_").replace(/[\/:*?"<>|\r\n]/g, "_");
  return base + "_社内用見積シート.xlsx";
}
/* planInternalSheet に渡す計算の部品。原価は原価リスト、無ければ見積書の品目の manualCostPerKg */
function internalSheetDeps(quote){
  const s = Store.data.settings;
  return {
    settings: s,
    priceAt: (cost, idx, cap)=> priceAtIndex(cost, idx, cap, s),
    costFor: code=>{
      const c = String(code || "").trim();
      const product = (Store.data.products || []).find(p=>String(p.code || "").trim() === c);
      if(product) return Number(product.costPerKg) || 0;
      const it = (quote.items || []).find(x=>String(x.code || "").trim() === c && x.manualCostPerKg !== undefined && x.manualCostPerKg !== "");
      return it ? (Number(it.manualCostPerKg) || 0) : 0;
    },
    standardIndexFor: code=>{
      const m = matchLineCode(String(code || "").trim(), Store.data.lineCodes);
      return normalizeRecommendedIndex(m ? m.newIndex : null);
    }
  };
}
async function exportInternalSheet(quote){
  const handle = await loadTemplateHandle();
  if(!handle) throw new Error("見本の Excel を選んでください");
  const bytes = await readTemplateBytes(handle);
  const r = planInternalSheet(quote, internalSheetDeps(quote));
  if(!r.ok) throw new Error(r.message);
  const out = fillInternalTemplate(bytes, r.plan, XLSX);
  if(!out.ok) throw new Error(out.message);
  const name = internalSheetFileName(quote);
  downloadFile(name, out.bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  return name;
}


/* ==========================================================
   画面：見積書エディタ
   ========================================================== */
/* ---------- 見積書編集の「元に戻す」の控え（2026-12-16） ----------
   変更のたびに「変える前の見積書」を控えの山に積む。同じ欄に続けて打った分（同じ groupKey）はまとめて1回。
   印の無い変更（ボタン・欄を離れた時の自動の変更）は必ず別の1回。検印が変わったら控えを消す。 */
function createUndoHistory(limit = 30){
  const snap = q=>{ const o = Object.assign({}, q); delete o.updatedAt; return JSON.stringify(o); };
  const sealsOf = q=> JSON.stringify(q.seals || null);
  let stack = [], last = null, lastSeals = null, lastKey = null;
  return {
    quoteId: null,
    reset(q){
      stack = []; lastKey = null;
      last = q ? snap(q) : null;
      lastSeals = q ? sealsOf(q) : null;
      this.quoteId = q ? q.id : null;
    },
    record(q, groupKey){
      if(last === null || this.quoteId !== q.id){ this.reset(q); return; }
      if(sealsOf(q) !== lastSeals){ this.reset(q); return; }
      const cur = snap(q);
      if(cur === last) return;
      const key = groupKey || null;
      if(!(key && key === lastKey)){
        stack.push(last);
        if(stack.length > limit) stack.splice(0, stack.length - limit);
      }
      last = cur; lastKey = key;
    },
    undo(q){
      if(!stack.length) return false;
      const prev = stack.pop();
      const data = JSON.parse(prev);
      const id = q.id;
      Object.keys(q).forEach(k=>{ if(k !== "updatedAt") delete q[k]; });
      Object.assign(q, data, { id });
      last = prev; lastKey = null; lastSeals = sealsOf(q);
      return true;
    },
    canUndo(){ return stack.length > 0; },
    // 描き直す時に呼ぶ：別の見積書、または中身が控えの最後と違う（別のタブ・自動取込で入れ替わった）時は控えを消す
    ensure(q){
      if(!q){ this.reset(null); return; }
      if(this.quoteId !== q.id || last === null || snap(q) !== last) this.reset(q);
    }
  };
}

const ViewEditor = {
  candidateModalCtx: null,
  undoHistory: createUndoHistory(30),   // 「↶ 元に戻す」の控え（開いている見積書の分だけ）
  previewMode: "quote",

  getQuote(){ return Store.data.quotes.find(q=>q.id===App.editingQuoteId); },
  previewHtml(q, s){
    if(this.previewMode === "excel") return this.excelPanelHtml(q);
    return this.previewMode === "trial"
      ? renderQuoteSheetHTML(q, s) + renderTrialSheetHTML(q, s)
      : renderQuoteSheetHTML(q, s);
  },
  templateName: null,   // 覚えている見本の Excel のファイル名（Excel出力タブを開いた時に読む）
  excelPanelHtml(q){
    const name = this.templateName;
    return `
      <div class="excel-export-panel">
        <h3>社内用の見積シート出力</h3>
        <p>見本の Excel（見積書・試算表）に、この見積書の品番・原価・決定価格などを書き込んだ新しいファイルを保存します。見本のファイルは読むだけで、変更しません。</p>
        <p>見本：${name ? `<strong>${escapeHtml(name)}</strong>` : "見本の Excel を選んでください"}</p>
        <div class="excel-export-actions">
          <button type="button" class="btn" data-act="internal-sheet-template">${name ? "見本を変える" : "見本を選ぶ"}</button>
          <button type="button" class="btn primary" data-act="internal-sheet-export"${name ? "" : " disabled"}>📊 社内用の見積シートを出力</button>
        </div>
      </div>`;
  },
  isLocked(q){ return q.seals.some(Boolean); },

  render(){
    const q = this.getQuote();
    if(!q){ App.view="quotes"; return ViewQuotes.render(); }
    this.undoHistory.ensure(q);   // 別の見積書を開いた・別のタブや自動取込で中身が変わった時は控えを消す
    const locked = this.isLocked(q);
    const s = Store.data.settings;

    const officeOptions = s.offices.map((o,i)=>
      `<option value="${i}" ${q.officeIndex===i?"selected":""}>${escapeHtml(o.name)}</option>`).join("");

    // 品番の確認欄：同じお客様記載の品番の最初の行の上に1つだけ（検印済みは出さない）
    const ccFirst = {};
    if(!locked) codeCheckGroups(q.items).forEach(g=>{ ccFirst[g.indexes[0]] = g; });
    const itemRows = q.items.map((it,i)=>{
      const hasBigAlready = q.items.some(x=> x.code===it.code && Number(x.capacity)===s.bigContainerKg);
      const showBigMark = !locked && Number(it.capacity)===s.baseContainerKg && Number(it.unitPrice)>0 && !hasBigAlready;
      const showSmallUN = !locked && canCalcSmallUN(q.items, it, s);
      return `${ccFirst[i] ? `<tr class="code-check-row"><td colspan="7">${codeCheckHtml(ccFirst[i], q)}</td></tr>` : ""}
      <tr data-i="${i}">
        <td>
          <textarea rows="2" data-f="code" ${locked?"disabled":""}>${escapeHtml(it.code)}</textarea>
          <div class="hint line-hint" id="line-hint-${i}" style="margin:2px 0 0;">${lineHintHtml(it.code)}</div>
        </td>
        <td><textarea rows="2" data-f="name" ${locked?"disabled":""}>${escapeHtml(it.name)}</textarea></td>
        <td style="width:70px;"><input type="number" data-f="capacity" value="${it.capacity}" ${locked?"disabled":""}></td>
        <td style="width:64px;">
          <select data-f="unit" ${locked?"disabled":""}>
            <option value="Kg" ${it.unit==="Kg"?"selected":""}>Kg</option>
            <option value="L" ${it.unit==="L"?"selected":""}>L</option>
          </select>
        </td>
        <td style="width:120px;" class="${it.priceWarning?"cell-price-warn":""}">
          <input type="number" data-f="unitPrice" value="${it.unitPrice}" placeholder="${it.priceWarning?"特価未登録":""}" ${locked?"disabled":""}>
          ${it.priceWarning?`<div class="hint" style="color:var(--color-danger);margin:2px 0 0;">${it.capacity}KG特価無し</div>`:""}
          ${it.calcCandidate?`<div class="hint" style="margin:2px 0 0;">${escapeHtml(it.calcCandidateLabel)}：${yen(it.calcCandidate)}${locked?"":` <button type="button" class="price-suggest-btn" data-act="apply-calc-candidate" style="width:auto;display:inline;padding:1px 6px;margin:0;">適用</button>`}</div>`:""}
          <div data-cand-i="${i}">${(!locked && itemCandidateList(q.items, it, s).length) ? candidateSelectHtml(itemCandidateList(q.items, it, s)) : ""}</div>
          ${showBigMark?`<div class="hint" style="margin:2px 0 0;"><button type="button" class="price-suggest-btn" data-act="calc-big" style="width:auto;display:inline;padding:1px 6px;margin:0;">${s.bigContainerKg}kg UN缶を算出</button></div>`:""}
          ${showSmallUN?`<div class="hint" style="margin:2px 0 0;"><button type="button" class="price-suggest-btn" data-act="calc-small-un" style="width:auto;display:inline;padding:1px 6px;margin:0;">${s.smallContainerKg}kg UN缶を算出</button></div>`:""}
          <label class="roundup-check">
            <input type="checkbox" data-act="roundup10" ${it.roundUp?"checked":""} ${locked?"disabled":""}> 10円の位を切り上げ
          </label>
          ${locked?"":`<button type="button" class="price-suggest-btn" data-act="suggest">単価候補を見る</button>`}
        </td>
        <td style="width:110px;"><input type="text" data-f="note" value="${escapeHtml(it.note||"")}" ${locked?"disabled":""}></td>
        <td class="col-actions">
          ${locked?"":`
          <button type="button" data-act="up" title="上へ">▲</button>
          <button type="button" data-act="down" title="下へ">▼</button>
          <button type="button" data-act="del" title="削除">✕</button>`}
          ${otherPriceButtonHtml(it, q.customerCompany)}
        </td>
      </tr>`;}).join("");

    return `
      <div class="page-header">
        <div>
          <h1>見積書編集</h1>
          <div class="sub">${escapeHtml(q.number||"(見積番号未設定)")} ／ 更新日時 ${q.updatedAt ? formatDateTimeJp(q.updatedAt):""}</div>
        </div>
        <div class="btn-row">
          <button class="btn ghost" id="btn-back">← 一覧に戻る</button>
          <button class="btn" id="btn-undo" title="1つ前の状態に戻します（最大30回）" ${(!this.undoHistory.canUndo() || locked) ? "disabled" : ""}>↶ 元に戻す</button>
          <button class="btn primary" id="btn-print-quote">🖨 ①見積書を印刷/PDF保存</button>
          <button class="btn primary" id="btn-print-quote-trial">🖨 ②見積書＋新試算表を印刷/PDF保存</button>
          ${q.sourceMail ? `<button class="btn" id="btn-copy-reply" title="お客様への返信メールの文面をコピーします（「武蔵塗料の　　です」にお名前を入れてお使いください）">✉ 返信文をコピー</button>` : ""}
          ${locked && FS_ACCESS_SUPPORTED ? `<button class="btn primary" id="btn-attach-reply" title="検印済みの見積書をPDFにして、お客様への返信下書き（Outlook）に添付し、その下書きを開きます">📎 返信下書きにPDFを添付</button>` : ""}
        </div>
      </div>

      ${locked ? `
      <div class="locked-banner">
        <span><strong>検印済みのため内容は編集できません。</strong> 印刷・PDF保存はそのまま行えます。${FS_ACCESS_SUPPORTED ? `「📎 返信下書きにPDFを添付」で、Outlookの返信下書き${q.replyDraft ? "（見積依頼への返信）" : ""}にこの見積書のPDFを添付できます。` : ""}</span>
        <button class="btn small danger" id="btn-unlock">検印を解除して編集する</button>
      </div>` : ""}

      <div class="editor-layout">
        <div class="editor-panel">
          <div class="card card-pad panel-section">
            <h3>基本情報</h3>
            <div class="field-row">
              <div class="field"><label>見積番号</label><input type="text" id="f-number" value="${escapeHtml(q.number)}" ${locked?"disabled":""}></div>
              <div class="field"><label>日付</label><input type="date" id="f-date" value="${q.date}" ${locked?"disabled":""}></div>
            </div>
            <div class="field-row">
              <div class="field">
                <label>宛先会社名（入力すると得意先名を検索できます）</label>
                <input type="text" id="f-company" list="dealer-datalist" autocomplete="off" placeholder="会社名を入力または検索" value="${escapeHtml(q.customerCompany)}" ${locked?"disabled":""}>
                <datalist id="dealer-datalist">${dealerDatalistHtml()}</datalist>
              </div>
              <div class="field"><label>ご担当者名（空欄なら会社名に「御中」）</label><input type="text" id="f-person" value="${escapeHtml(q.customerPerson)}" ${locked?"disabled":""}></div>
            </div>
            <div class="field">
              <label>発行元営業所</label>
              <select id="f-office" ${locked?"disabled":""}>${officeOptions}</select>
            </div>
            <div class="field"><label>テーマ / ユーザー名</label><input type="text" id="f-theme" value="${escapeHtml(q.theme)}" ${locked?"disabled":""}></div>
            <div class="field-row">
              <div class="field"><label>受渡し期日又は納期</label><input type="text" id="f-deliveryDate" value="${escapeHtml(q.deliveryDate)}" ${locked?"disabled":""}></div>
              <div class="field"><label>受渡し場所</label><input type="text" id="f-deliveryPlace" value="${escapeHtml(q.deliveryPlace)}" ${locked?"disabled":""}></div>
            </div>
            <div class="field-row">
              <div class="field"><label>御取引方法</label><input type="text" id="f-tradeTerms" value="${escapeHtml(q.tradeTerms)}" ${locked?"disabled":""}></div>
              <div class="field"><label>有効期限</label><input type="text" id="f-validPeriod" value="${escapeHtml(q.validPeriod)}" ${locked?"disabled":""}></div>
            </div>
          </div>

          <div class="card card-pad panel-section">
            <h3>摘要・注記</h3>
            <div class="field"><label>摘要</label><textarea id="f-remarks" ${locked?"disabled":""}>${escapeHtml(q.remarks)}</textarea></div>
            <div class="field">
              <label>調色料に関する注記</label>
              <div class="toning-switch" style="margin-bottom:6px;">
                <label style="margin-right:14px;"><input type="radio" name="toning-mode" id="f-toning-on" ${q.toningEnabled!==false?"checked":""} ${locked?"disabled":""}> オン（調色料請求）</label>
                <label><input type="radio" name="toning-mode" id="f-toning-off" ${q.toningEnabled===false?"checked":""} ${locked?"disabled":""}> オフ（調色料請求無し）</label>
              </div>
              <textarea id="f-toning" ${locked||q.toningEnabled===false?"disabled":""}>${escapeHtml(q.toning)}</textarea>
            </div>
            <div class="field"><label>運賃について（1行につき1項目）</label><textarea id="f-freight" rows="4" ${locked?"disabled":""}>${escapeHtml((q.freightNotes||[]).join("\n"))}</textarea></div>
          </div>

          <div class="card card-pad panel-section">
            <h3>検印</h3>
            <div class="seal-box-row">
              ${[0,1,2].map(i=>{
                const seal = q.seals[i];
                if(seal){
                  return `<div class="seal-box filled" data-i="${i}" data-act="seal-info">
                    <div class="seal-stamp">${sealStampInnerHTML(seal)}</div>
                  </div>`;
                }
                return `<div class="seal-box" data-i="${i}" data-act="seal-empty">クリックして検印</div>`;
              }).join("")}
            </div>
          </div>
        </div>

        <div class="editor-panel">
          <div class="card card-pad panel-section">
            <h3>品目</h3>
            <div class="item-toolbar">
              <button class="btn small item-tab-btn" id="btn-add-from-master" ${locked?"disabled":""}>＋ 既存製品より選択（基準容量・小容量を自動追加）</button>
              <button class="btn small ghost item-tab-btn" id="btn-add-blank" ${locked?"disabled":""}>＋ 新規作成（手入力）</button>
              <button class="btn small item-tab-btn" id="btn-copy-quote" title="品目・単価・摘要などを同じ内容にした新しい見積書を作ります（宛先・検印は空欄。検印済みの見積書からもコピーできます）">⧉ この見積をコピー</button>
            </div>
            <div style="overflow-x:auto;">
              <table class="item-edit-table">
                <thead><tr><th>品番</th><th>品名</th><th>容量</th><th>単位</th><th>単価</th><th>備考</th><th>操作</th></tr></thead>
                <tbody id="item-rows">${itemRows || `<tr><td colspan="7" style="text-align:center;color:#888;padding:20px;">品目がありません</td></tr>`}</tbody>
              </table>
            </div>
          </div>

          <div class="card card-pad panel-section">
            <h3>試算表の備考</h3>
            <div class="field"><label>（試算表のみに反映）</label><textarea id="f-trial-note" ${locked?"disabled":""}>${escapeHtml(q.trialSheetNote||"")}</textarea></div>
          </div>

          <div class="panel-section">
            <h3>プレビュー（この見た目のまま印刷・PDF化されます）</h3>
            <div class="preview-tabs">
              <button type="button" class="preview-tab-btn ${this.previewMode==="quote"?"active":""}" id="tab-preview-quote">見積書</button>
              <button type="button" class="preview-tab-btn ${this.previewMode==="trial"?"active":""}" id="tab-preview-trial">見積書＋新試算表</button>
              <button type="button" class="preview-tab-btn ${this.previewMode==="excel"?"active":""}" id="tab-preview-excel">【Excel出力】</button>
            </div>
            <div class="preview-wrap" id="preview-wrap"><div id="preview-inner">${this.previewHtml(q, s)}</div></div>
          </div>
        </div>
      </div>
    `;
  },

  updatePreview(){
    const q = this.getQuote();
    const s = Store.data.settings;
    document.getElementById("preview-inner").innerHTML = this.previewHtml(q, s);
  },

  touch(q, groupKey){
    q.updatedAt = new Date().toISOString(); Store.save();
    this.undoHistory.record(q, groupKey);
    // 打っている間は描き直さないので、「↶ 元に戻す」の押せる・押せないだけここで直す
    const undoBtn = document.getElementById("btn-undo");
    if(undoBtn) undoBtn.disabled = !this.undoHistory.canUndo() || this.isLocked(q);
  },
  // 「↶ 元に戻す」：1つ前の状態に書き戻して保存し、描き直す（2026-12-16）
  undo(q){
    if(this.isLocked(q)) return;   // 検印済みは戻さない
    if(!this.undoHistory.undo(q)) return;
    q.updatedAt = new Date().toISOString();
    Store.save();
    App.render();
    toast("1つ前に戻しました");
  },
  /* 「価格候補から選ぶ」を選んだ時。描画と同じ itemCandidateList から選ぶ（別の入り目から計算した候補が先頭に入るため。2026-12-09） */
  bindCandSelect(candSelect, q, i){
    candSelect.addEventListener("change", ()=>{
      if(candSelect.value === "") return;
      const idx = Number(candSelect.value);
      const chosen = itemCandidateList(q.items, q.items[i], Store.data.settings)[idx];
      if(!chosen) return;
      setItemPrice(q.items[i], chosen.price);
      q.items[i].priceWarning = false;
      q.items[i].priceRef = { label: displayCandidateLabel(chosen.label), price: chosen.price };
      q.items[i].note = noteForChosenCandidate(q.items[i].note, chosen.label);
      q.items[i].appliedIndex = undefined;
      q.items[i].calcCandidates = undefined;
      this.touch(q);
      App.render();
    });
  },
  /* 単価・品番・容量を入力した時、各行の候補欄だけを作り直す（画面全体は描き直さず、入力中の欄から外れない。2026-12-09） */
  refreshKgCandidateCells(q){
    const s = Store.data.settings;
    document.querySelectorAll("#item-rows [data-cand-i]").forEach(cell=>{
      const j = Number(cell.dataset.candI);
      const it = q.items[j];
      if(!it || cell.contains(document.activeElement)) return;
      const list = itemCandidateList(q.items, it, s);
      cell.innerHTML = list.length ? candidateSelectHtml(list) : "";
      cell.querySelectorAll('[data-act="apply-calc-candidate-select"]').forEach(sel=> this.bindCandSelect(sel, q, j));
    });
  },

  bind(){
    const q = this.getQuote();
    if(!q) return;
    const locked = this.isLocked(q);

    document.getElementById("btn-back").addEventListener("click", ()=>{
      this.undoHistory.reset(null);   // 一覧に戻ったら控えを忘れる
      App.go("quotes");
    });
    const undoBtn = document.getElementById("btn-undo");
    if(undoBtn){
      // 押した時に入力欄からカーソルを外さない（外れると欄を離れた時の自動計算で画面が描き直され、クリックが消えるため）
      undoBtn.addEventListener("mousedown", e=> e.preventDefault());
      undoBtn.addEventListener("click", ()=> this.undo(q));
    }
    document.getElementById("btn-print-quote").addEventListener("click", ()=> this.printQuote(q, {includeTrial:false}));
    document.getElementById("btn-print-quote-trial").addEventListener("click", ()=> this.printQuote(q, {includeTrial:true}));
    const attachBtn = document.getElementById("btn-attach-reply");
    if(attachBtn) attachBtn.addEventListener("click", ()=> this.attachToReplyDraft(q));
    const copyReplyBtn = document.getElementById("btn-copy-reply");
    if(copyReplyBtn) copyReplyBtn.addEventListener("click", async ()=>{
      const ok = await copyTextToClipboard(mailReplyText(q));
      toast(ok ? "返信文をコピーしました。Outlookの返信画面に貼り付け、お名前を入れてPDFを添付してください" : "コピーできませんでした", !ok);
    });
    const setPreviewMode = (mode)=>{
      this.previewMode = mode;
      document.querySelectorAll(".preview-tab-btn").forEach(b=> b.classList.toggle("active", b.id === `tab-preview-${mode}`));
      this.updatePreview();
    };
    document.getElementById("tab-preview-quote").addEventListener("click", ()=> setPreviewMode("quote"));
    document.getElementById("tab-preview-trial").addEventListener("click", ()=> setPreviewMode("trial"));
    document.getElementById("tab-preview-excel").addEventListener("click", ()=>{
      setPreviewMode("excel");
      loadTemplateHandle().then(h=>{
        const n = h ? h.name : null;
        if(n !== this.templateName){ this.templateName = n; if(this.previewMode === "excel") this.updatePreview(); }
      }).catch(()=>{});
    });
    // Excel出力タブのボタン（プレビューは入力のたびに描き直されるので、外枠でまとめて受ける）
    document.getElementById("preview-wrap").addEventListener("click", async (e)=>{
      const pick = e.target.closest('[data-act="internal-sheet-template"]');
      const exp = e.target.closest('[data-act="internal-sheet-export"]');
      if(!pick && !exp) return;
      const btn = pick || exp;
      btn.disabled = true;
      try{
        if(pick){
          const handle = await pickTemplateHandle();
          this.templateName = handle.name;
          this.updatePreview();
          toast(`見本の Excel「${handle.name}」を覚えました`);
        }else{
          const name = await exportInternalSheet(q);
          toast(`社内用の見積シート「${name}」を保存しました（ブラウザのダウンロードに保存されます）`);
        }
      }catch(err){
        if(err && err.name === "AbortError") return;
        console.error(err);
        toast((pick ? "見本の Excel を選べませんでした：" : "社内用の見積シートを作れませんでした：") + err.message, true);
      }finally{
        btn.disabled = false;
      }
    });

    if(locked){
      document.getElementById("btn-unlock").addEventListener("click", ()=>{
        if(!confirm("検印をすべて解除し、内容を編集できるようにします。よろしいですか？")) return;
        q.seals = [null,null,null];
        this.touch(q);
        App.render();
      });
    }

    // 検印ボックス
    document.querySelectorAll(".seal-box").forEach(box=>{
      const i = Number(box.dataset.i);
      if(box.dataset.act === "seal-empty"){
        box.addEventListener("click", ()=> this.openSealModal(q, i));
      } else {
        box.addEventListener("click", ()=>{
          if(!confirm("この検印を取り消しますか？")) return;
          q.seals[i] = null;
          this.touch(q);
          App.render();
        });
      }
    });

    // 「参考：他社価格」：カーソルを合わせると一覧、クリックで開いたままにする／閉じる（タッチ操作用。検印済みでも使える）。
    // 一覧は画面基準（position:fixed）で印の近くに出す。印と一覧の間を移る時に消えないよう、外れてから少し待って閉じる。
    const placeTasha = wrap=>{
      const pop = wrap.querySelector(".tasha-pop"), btn = wrap.querySelector(".tasha-btn");
      const pos = tashaPopupPosition(btn.getBoundingClientRect(), pop.offsetWidth || 460, pop.offsetHeight || 300, window.innerWidth, window.innerHeight);
      pop.style.left = pos.left + "px"; pop.style.top = pos.top + "px";
    };
    const bindTasha = wrap=>{
      if(!wrap) return;
      const btn = wrap.querySelector(".tasha-btn");
      let timer = null;
      wrap.addEventListener("mouseenter", ()=>{ clearTimeout(timer); wrap.classList.add("hov"); placeTasha(wrap); });
      wrap.addEventListener("mouseleave", ()=>{ timer = setTimeout(()=> wrap.classList.remove("hov"), 250); });
      btn.addEventListener("click", e=>{
        e.preventDefault();
        const open = !wrap.classList.contains("pinned");
        document.querySelectorAll(".tasha-wrap.pinned").forEach(w=> w.classList.remove("pinned"));
        if(open){ wrap.classList.add("pinned"); placeTasha(wrap); }
      });
    };
    // 品番・容量・宛先が変わった時に、その行の印と一覧を作り直す
    const refreshTasha = (tr, item)=>{
      const cell = tr && tr.querySelector(".col-actions");
      if(!cell) return;
      const old = cell.querySelector(".tasha-wrap");
      if(old) old.remove();
      cell.insertAdjacentHTML("beforeend", otherPriceButtonHtml(item, q.customerCompany));
      bindTasha(cell.querySelector(".tasha-wrap"));
    };
    document.querySelectorAll(".tasha-wrap").forEach(bindTasha);
    this._placeTasha = placeTasha;
    if(!this._tashaGlobalBound){
      this._tashaGlobalBound = true;
      const closeAll = ()=> document.querySelectorAll(".tasha-wrap.pinned, .tasha-wrap.hov").forEach(w=> w.classList.remove("pinned", "hov"));
      // 開いたままの一覧：画面のスクロール・大きさの変更で位置を付け直す（一覧の中のスクロールは除く）。外側のクリックと Esc で閉じる
      window.addEventListener("scroll", e=>{
        if(e.target && e.target.closest && e.target.closest(".tasha-pop")) return;
        document.querySelectorAll(".tasha-wrap.pinned").forEach(w=> this._placeTasha(w));
      }, true);
      window.addEventListener("resize", ()=> document.querySelectorAll(".tasha-wrap.pinned").forEach(w=> this._placeTasha(w)));
      document.addEventListener("click", e=>{ if(!(e.target.closest && e.target.closest(".tasha-wrap"))) closeAll(); });
      document.addEventListener("keydown", e=>{ if(e.key === "Escape") closeAll(); });
    }

    // 同じ内容の見積書を他のお客様にも出す時用：宛先・検印・見積番号・メール連携を空にした写しを作って開く
    // （検印済みの見積書からもコピーできるよう、下の「ロック中は return」より前で登録する）
    document.getElementById("btn-copy-quote").addEventListener("click", ()=>{
      const copy = JSON.parse(JSON.stringify(q));
      const now = new Date().toISOString();
      Object.assign(copy, {
        id: uid(), number: "", date: toDateInputValue(new Date()),
        customerCompany: "", customerPerson: "",
        seals: [null,null,null], deletedAt: null, createdAt: now, updatedAt: now
      });
      delete copy.replyDraft;
      delete copy.shisanRequestId;   // 見積依頼ID（添付ボタンで登録依頼の下書きを作る印）は複製しない
      delete copy.sourceMail;
      Store.data.quotes.push(copy);
      Store.save();
      App.go("editor", { quoteId: copy.id });
      toast(`この見積書をコピーしました（${copy.items.length}品目）。宛先の会社名・ご担当者名を入力してください`);
      const companyInput = document.getElementById("f-company");
      if(companyInput) companyInput.focus();
    });

    if(locked) return; // これ以降は編集系のバインドなので、ロック中は不要

    // 基本情報フィールド
    const bindField = (id, key, transform)=>{
      const el = document.getElementById(id);
      el.addEventListener("input", ()=>{
        q[key] = transform ? transform(el.value) : el.value;
        this.touch(q, "field:" + key);
        this.updatePreview();
      });
    };
    bindField("f-number","number");
    bindField("f-date","date");
    bindField("f-company","customerCompany");
    // 宛先が変わったら、全行の「参考：他社価格」を作り直す（自社の行を除く・同じ会社を先頭にするため）
    let tashaCompanyTimer = null;
    document.getElementById("f-company").addEventListener("input", ()=>{
      clearTimeout(tashaCompanyTimer);
      tashaCompanyTimer = setTimeout(()=> document.querySelectorAll("#item-rows tr[data-i]").forEach(tr=> refreshTasha(tr, q.items[Number(tr.dataset.i)])), 300);
    });
    bindField("f-person","customerPerson");
    bindField("f-theme","theme");
    bindField("f-deliveryDate","deliveryDate");
    bindField("f-deliveryPlace","deliveryPlace");
    bindField("f-tradeTerms","tradeTerms");
    bindField("f-validPeriod","validPeriod");
    bindField("f-remarks","remarks");
    bindField("f-trial-note","trialSheetNote");
    bindField("f-toning","toning");
    const toningOnRadio = document.getElementById("f-toning-on");
    const toningOffRadio = document.getElementById("f-toning-off");
    const toningTextarea = document.getElementById("f-toning");
    const applyToningEnabled = (enabled)=>{
      q.toningEnabled = enabled;
      toningTextarea.disabled = !enabled || locked;
      this.touch(q);
      this.updatePreview();
    };
    if(toningOnRadio) toningOnRadio.addEventListener("change", ()=>{ if(toningOnRadio.checked) applyToningEnabled(true); });
    if(toningOffRadio) toningOffRadio.addEventListener("change", ()=>{ if(toningOffRadio.checked) applyToningEnabled(false); });
    document.getElementById("f-freight").addEventListener("input", (e)=>{
      q.freightNotes = e.target.value.split("\n");
      this.touch(q, "field:freightNotes"); this.updatePreview();
    });
    document.getElementById("f-office").addEventListener("change", (e)=>{
      q.officeIndex = Number(e.target.value);
      this.touch(q); this.updatePreview();
    });

    // 品番の確認欄：「この品番にする」で選んだ品番に作り直す（「どれでもない」はお客様記載のまま）
    document.querySelectorAll('#item-rows [data-act="code-check-apply"]').forEach(btn=>{
      btn.addEventListener("click", ()=>{
        const sel = btn.parentElement.querySelector('select[data-act="code-check-select"]');
        const chosen = sel ? sel.value : "";
        resolveCodeCheck(q, btn.dataset.code, chosen || null);
        this.touch(q);
        App.render();
        toast(chosen ? `品番を ${chosen} にしました` : "お客様記載の品番のままにしました");
      });
    });

    // 品目テーブル
    document.querySelectorAll("#item-rows tr[data-i]").forEach(tr=>{
      const i = Number(tr.dataset.i);
      tr.querySelectorAll("[data-f]").forEach(inp=>{
        const ev = (inp.tagName==="SELECT") ? "change" : "input";
        inp.addEventListener(ev, ()=>{
          const f = inp.dataset.f;
          q.items[i][f] = (f==="capacity"||f==="unitPrice") ? Number(inp.value)||0 : inp.value;
          if(f==="unitPrice"){ q.items[i].appliedIndex = undefined; q.items[i].priceRef = undefined; }
          if(f==="name"){
            const nu = unitForName(inp.value);   // シンナーは L、塗料・硬化剤は Kg（2026-12-09 の指示）
            if(q.items[i].unit!==nu){
              q.items[i].unit = nu;
              const unitSelect = tr.querySelector('select[data-f="unit"]');
              if(unitSelect) unitSelect.value = nu;
            }
          }
          this.touch(q, `item:${i}:${f}`);
          this.updatePreview();
          if(f==="unitPrice" || f==="code" || f==="capacity" || f==="unit" || f==="name") this.refreshKgCandidateCells(q);   // 品名で自動で L にした時・単位を変えた時も（最終レビュー I1）
          if(f==="code" || f==="capacity"){
            // 品番・容量が変わったら、その行の「参考：他社価格」を作り直す（入力中は少し待つ）
            clearTimeout(tr._tashaTimer);
            tr._tashaTimer = setTimeout(()=> refreshTasha(tr, q.items[i]), 300);
          }
          if(f==="code"){
            const hintEl = document.getElementById(`line-hint-${i}`);
            if(hintEl) hintEl.innerHTML = lineHintHtml(inp.value);
          }
        });
      });
      // 新規作成（手入力）の行：品番を入れ終えた時（欄を離れた時）に品名が空なら、品名を入れる（2026-10-19 ライン名／2026-11-16 商品データの登録の品名も）
      const codeInput = tr.querySelector('[data-f="code"]');
      if(codeInput) codeInput.addEventListener("change", ()=>{
        const it = q.items[i];
        if(!it || String(it.name||"").trim()) return;
        const nm = autoNameForItem(q, it, Store.data.products);   // 同じ品番の別の行の品名 → 商品データの登録の品名 → ライン名（2026-11-16）
        if(!nm) return;
        it.name = nm;
        const nameInput = tr.querySelector('[data-f="name"]');
        if(nameInput) nameInput.value = nm;
        this.touch(q); this.updatePreview();
      });
      const priceInput = tr.querySelector('input[data-f="unitPrice"]');
      let priceAtFocus = null;
      if(priceInput) priceInput.addEventListener("focus", ()=>{ priceAtFocus = q.items[i].unitPrice; });
      if(priceInput) priceInput.addEventListener("blur", ()=>{
        const editedByHand = priceAtFocus !== null && q.items[i].unitPrice !== priceAtFocus;
        priceAtFocus = null;
        let changed = false;
        // 切り上げのチェックが入っている時、手で入れ直した価格（切りのよい価格も）を「切り上げ前の価格」として覚え直す（2026-10-29）
        if(q.items[i].roundUp && (editedByHand || roundUp100(q.items[i].unitPrice) !== q.items[i].unitPrice)){
          const before = q.items[i].unitPrice;
          setItemPrice(q.items[i], before);
          priceInput.value = q.items[i].unitPrice;
          changed = q.items[i].unitPrice !== before || editedByHand;
        }
        if(this.autoAddSmallItem(q, i)){
          this.touch(q);
          App.render();
          return;
        }
        if(editedByHand && this.syncSmallFromBase(q, i)){
          this.touch(q);
          App.render();
          return;
        }
        if(changed){
          this.touch(q);
          this.updatePreview();
        }
      });
      const roundBox = tr.querySelector('[data-act="roundup10"]');
      if(roundBox) roundBox.addEventListener("change", ()=>{
        setItemRoundUp(q.items[i], roundBox.checked);
        this.touch(q);
        App.render();
      });
      const suggestBtn = tr.querySelector('[data-act="suggest"]');
      if(suggestBtn) suggestBtn.addEventListener("click", ()=> this.openCandidateModal(q, i));
      const applyCalcBtn = tr.querySelector('[data-act="apply-calc-candidate"]');
      if(applyCalcBtn) applyCalcBtn.addEventListener("click", ()=>{
        setItemPrice(q.items[i], q.items[i].calcCandidate);
        q.items[i].priceWarning = false;
        q.items[i].priceRef = { label: q.items[i].calcCandidateLabel, price: q.items[i].calcCandidate };
        q.items[i].appliedIndex = undefined;
        q.items[i].calcCandidate = undefined;
        this.autoAddSmallItem(q, i);
        this.touch(q);
        App.render();
      });
      tr.querySelectorAll('[data-act="apply-calc-candidate-select"]').forEach(candSelect=> this.bindCandSelect(candSelect, q, i));
      const calcBigBtn = tr.querySelector('[data-act="calc-big"]');
      if(calcBigBtn) calcBigBtn.addEventListener("click", ()=>{
        const s = Store.data.settings;
        const add = bigUnItemFrom(q.items[i], s);
        q.items.splice(i+1, 0, add);
        this.touch(q);
        App.render();
        toast(`${s.bigContainerKg}kg UN缶の単価（${yen(add.unitPrice)}）を算出して追加しました`);
      });
      const calcSmallUnBtn = tr.querySelector('[data-act="calc-small-un"]');
      if(calcSmallUnBtn) calcSmallUnBtn.addEventListener("click", ()=>{
        const s = Store.data.settings;
        if(!canCalcSmallUN(q.items, q.items[i], s)) return;   // 描いた後に備考・単価が変わっていたら足さない
        const add = smallUnItemFrom(q.items[i], s);
        q.items.splice(i+1, 0, add);
        this.touch(q);
        App.render();
        toast(`${s.smallContainerKg}kg UN缶の単価（${yen(add.unitPrice)}）を算出して追加しました`);
      });
      const upBtn = tr.querySelector('[data-act="up"]');
      if(upBtn) upBtn.addEventListener("click", ()=>{
        if(i===0) return;
        [q.items[i-1], q.items[i]] = [q.items[i], q.items[i-1]];
        this.touch(q); App.render();
      });
      const downBtn = tr.querySelector('[data-act="down"]');
      if(downBtn) downBtn.addEventListener("click", ()=>{
        if(i===q.items.length-1) return;
        [q.items[i+1], q.items[i]] = [q.items[i], q.items[i+1]];
        this.touch(q); App.render();
      });
      const delBtn = tr.querySelector('[data-act="del"]');
      if(delBtn) delBtn.addEventListener("click", ()=>{
        q.items.splice(i,1);
        this.touch(q); App.render();
      });
    });

    document.getElementById("btn-add-blank").addEventListener("click", ()=>{
      q.items.push({ code:"", name:"", capacity: Store.data.settings.baseContainerKg, unit:"Kg", unitPrice:0, note:"(国内缶)" });
      this.touch(q); App.render();
    });

    document.getElementById("btn-add-from-master").addEventListener("click", ()=> this.openProductPicker(q));
  },

  // 16KGの単価が確定した際、対応する4KGの行が無ければ換算式で自動追加する
  autoAddSmallItem(q, itemIndex){
    const s = Store.data.settings;
    const src = q.items[itemIndex];
    if(!src || Number(src.capacity)!==s.baseContainerKg || !(Number(src.unitPrice)>0)) return false;
    const hasSmallAlready = q.items.some(x=> x.code===src.code && Number(x.capacity)===s.smallContainerKg);
    if(hasSmallAlready) return false;
    const smallPrice = roundUp10((src.unitPrice / s.baseContainerKg) * (s.smallContainerKg + s.smallAddKg) + s.smallAddFee);
    q.items.splice(itemIndex+1, 0, { code:src.code, name:src.name, capacity:s.smallContainerKg, unit:src.unit||"Kg", unitPrice:smallPrice, note:src.note||"(国内缶)" });
    toast(`${s.smallContainerKg}kgの単価（${yen(smallPrice)}）を自動算出して追加しました`);
    return true;
  },

  // 16KGの単価を手入力で訂正した時、同じ品番の4KGの行があれば、その単価も換算式で16KGに合わせて入れ直す
  syncSmallFromBase(q, itemIndex){
    const s = Store.data.settings;
    const src = q.items[itemIndex];
    if(!src || Number(src.capacity)!==s.baseContainerKg || !(Number(src.unitPrice)>0)) return false;
    const smallPrice = roundUp10((src.unitPrice / s.baseContainerKg) * (s.smallContainerKg + s.smallAddKg) + s.smallAddFee);
    const code = (src.code||"").trim();
    let changed = 0, newPrice = smallPrice;
    q.items.forEach(t=>{
      if(t===src || (t.code||"").trim()!==code || Number(t.capacity)!==s.smallContainerKg) return;
      newPrice = t.roundUp ? roundUp100(smallPrice) : smallPrice;
      // 表示価格が同じでも「切り上げ前の価格」が変わる時は覚え直す（外した時に古い価格に戻らないように。2026-10-29 レビュー対応）
      const beforeSame = !t.roundUp || t.priceBeforeRoundUp === smallPrice;
      if(t.unitPrice === newPrice && beforeSame && !t.priceWarning) return;
      setItemPrice(t, smallPrice);
      t.priceWarning = false; t.appliedIndex = undefined; t.priceRef = undefined;
      t.calcCandidate = undefined; t.calcCandidates = undefined;
      changed++;
    });
    if(changed) toast(`${s.smallContainerKg}kgの単価も${s.baseContainerKg}kgに合わせて${yen(newPrice)}に変更しました`);
    return changed > 0;
  },

  // 単価未登録の品目に、特価マスタの条件別の価格（国内缶／UN缶など）を価格候補として先頭に付ける
  addConditionalCandidates(it, p, cap){ addConditionalCandidatesToItem(it, p, cap); },

  PP_DISPLAY_LIMIT: 200,
  openProductPicker(q){
    const overlay = document.createElement("div");
    overlay.className = "modal-overlay";
    const products = Store.data.products;
    overlay.innerHTML = `
      <div class="modal wide">
        <div class="modal-head"><h2>製品一覧から追加</h2><button class="modal-close">×</button></div>
        <div class="modal-body">
          <div style="display:flex; gap:8px; margin-bottom:12px;">
            <input type="text" class="search-input" id="pp-search-code" style="flex:1;" placeholder="品番・品名でワード検索">
            <input type="text" class="search-input" id="pp-search-client" style="flex:1;" placeholder="取引先（会社名）でワード検索">
          </div>
          <p class="hint" id="pp-trunc-note" style="margin:0 0 8px;"></p>
          <table class="grid" id="pp-table">
            <thead><tr><th>品番</th><th>品名</th><th>特価</th><th>取引先</th><th>原価(円/kg)</th><th>標準指数</th><th></th></tr></thead>
            <tbody></tbody>
          </table>
          ${!products.length? `<p class="hint">原価リストが空です。先に「特価マスタ（標準価格含む）」で製品を登録してください。</p>`:""}
        </div>
        <div class="modal-foot"><button class="btn" id="pp-cancel">閉じる</button></div>
      </div>`;
    document.body.appendChild(overlay);
    const close = ()=> overlay.remove();
    overlay.querySelector(".modal-close").addEventListener("click", close);
    overlay.querySelector("#pp-cancel").addEventListener("click", close);

    const tbody = overlay.querySelector("#pp-table tbody");
    const truncNote = overlay.querySelector("#pp-trunc-note");
    const renderPpRows = ()=>{
      const t1 = normalizeForSearch(document.getElementById("pp-search-code").value.trim());
      const t2 = normalizeForSearch(document.getElementById("pp-search-client").value.trim());
      const filtered = products.filter(p=>{
        const match1 = !t1 || normalizeForSearch(p.code+" "+p.name).includes(t1);
        const match2 = !t2 || normalizeForSearch(p.client||"").includes(t2);
        return match1 && match2;
      });
      const shown = filtered.slice(0, this.PP_DISPLAY_LIMIT);
      tbody.innerHTML = shown.map(p=>{
        const lm = matchLineCode(p.code, Store.data.lineCodes);
        return `
        <tr data-id="${p.id}">
          <td style="white-space:pre-line;">${escapeHtml(p.code)}</td>
          <td style="white-space:pre-line;">${escapeHtml(p.name)}</td>
          <td>${hasRecordedPrice(p.specialPrice) ? yen(p.specialPrice) + (p.specialKg!==undefined && p.specialKg!==""? `（${escapeHtml(String(p.specialKg))}kg）`:"") : "-"}</td>
          <td>${p.client ? escapeHtml(p.client) : ""}</td>
          <td>${yen(p.costPerKg)}</td>
          <td>${lm ? `${lm.newIndex}<div class="hint" style="margin:0;">${escapeHtml(lm.name)}</div>` : "-"}</td>
          <td><button class="btn small primary" data-act="pick">追加</button></td>
        </tr>`;
      }).join("") || (products.length ? `<tr><td colspan="7" style="text-align:center;color:#888;padding:20px;">該当する製品がありません</td></tr>` : "");
      truncNote.textContent = filtered.length > this.PP_DISPLAY_LIMIT
        ? `検索結果 ${filtered.length.toLocaleString()} 件中、上位 ${this.PP_DISPLAY_LIMIT} 件を表示しています。品番や取引先で絞り込むと見つけやすくなります。`
        : "";
    };
    renderPpRows();

    let ppSearchTimer = null;
    const scheduleFilter = ()=>{ clearTimeout(ppSearchTimer); ppSearchTimer = setTimeout(renderPpRows, 200); };
    overlay.querySelector("#pp-search-code").addEventListener("input", scheduleFilter);
    overlay.querySelector("#pp-search-client").addEventListener("input", scheduleFilter);
    overlay.querySelector("#pp-table").addEventListener("click", (e)=>{
      const btn = e.target.closest('[data-act="pick"]');
      if(!btn) return;
      {
        const tr = btn.closest("tr");
        const p = products.find(x=>x.id===tr.dataset.id);
        const s = Store.data.settings;
        const lineMatch = matchLineCode(p.code, Store.data.lineCodes);
        const recIdx = lineMatch ? lineMatch.newIndex : null;
        const ownSpecial = hasRecordedPrice(p.specialPrice);
        const hasAnySpecial = ownSpecial
          || !!findSpecialPriceEntry(p.code, p.client, s.baseContainerKg)
          || !!findSpecialPriceEntry(p.code, p.client, s.smallContainerKg)
          || !!findSpecialPriceEntry(p.code, p.client, s.bigContainerKg);

        const unit = unitForName(p.name);
        const nm = itemNameForQuote(q, p.code, p.name);   // 品名の前にライン名を付ける（同じ品番の行があればその品名に合わせる）
        if(isHardener(p)){
          const cap = Number(p.specialKg) || 4;
          const hasOwnPrice = hasRecordedPrice(p.specialPrice);
          const item = { code:p.code, name:nm, capacity:cap, unit, unitPrice: hasOwnPrice ? p.specialPrice : 0, note: p.note || "(国内缶)" };
          if(!hasOwnPrice) item.priceWarning = true;
          const items = [item];
          if(cap===4){
            const already1kg = q.items.some(x=>x.code===p.code && Number(x.capacity)===1);
            if(!already1kg){
              const cands = findHardener1kgCandidates(p);
              if(cands.length) items.push({ code:p.code, name:nm, capacity:1, unit, unitPrice:0, note:p.note||"(国内缶)", calcCandidates:cands });
            }
          } else if(cap===1 && !hasOwnPrice){
            const cands = findHardener1kgCandidates(p);
            if(cands.length) item.calcCandidates = cands;
          }
          q.items.push(...items);
          this.touch(q);
          close();
          App.render();
          if(item.priceWarning) toast("特価が未登録のため単価が0円になっています（赤色のセルをご確認ください）", true);
          else toast(`「${p.code}」を追加しました`);
          return;
        }
        if(hasAnySpecial){
          const baseMatch = (ownSpecial && Number(p.specialKg)===s.baseContainerKg) ? p : findSpecialPriceEntry(p.code, p.client, s.baseContainerKg);
          const smallMatch = (ownSpecial && Number(p.specialKg)===s.smallContainerKg) ? p : findSpecialPriceEntry(p.code, p.client, s.smallContainerKg);
          const bigMatch = (ownSpecial && Number(p.specialKg)===s.bigContainerKg) ? p : findSpecialPriceEntry(p.code, p.client, s.bigContainerKg);
          const baseItem = baseMatch
            ? { code:p.code, name:nm, capacity:s.baseContainerKg, unit, unitPrice:baseMatch.specialPrice, note:"(国内缶)" }
            : { code:p.code, name:nm, capacity:s.baseContainerKg, unit, unitPrice:0, note:"(国内缶)", priceWarning:true };
          const smallItem = smallMatch
            ? { code:p.code, name:nm, capacity:s.smallContainerKg, unit, unitPrice:smallMatch.specialPrice, note:"(国内缶)" }
            : { code:p.code, name:nm, capacity:s.smallContainerKg, unit, unitPrice:0, note:"(国内缶)", priceWarning:true };
          if(!smallMatch && baseMatch){
            smallItem.calcCandidate = roundUp10((baseMatch.specialPrice / s.baseContainerKg) * (s.smallContainerKg + s.smallAddKg) + s.smallAddFee);
            smallItem.calcCandidateLabel = `${s.baseContainerKg}KG特価より算出`;
          }
          if(!baseMatch && smallMatch){
            baseItem.calcCandidate = roundUp10((smallMatch.specialPrice - s.smallAddFee) / (s.smallContainerKg + s.smallAddKg) * s.baseContainerKg);
            baseItem.calcCandidateLabel = `${s.smallContainerKg}KG特価より算出`;
          }
          addBigDerivedCandidates(baseItem, smallItem, baseMatch, smallMatch, bigMatch, p, s);
          const bigConds = bigMatch ? [] : findConditionalPriceCandidates(p.code, p.client, s.bigContainerKg, false);
          const bigItem = bigMatch
            ? { code:p.code, name:nm, capacity:s.bigContainerKg, unit, unitPrice:bigMatch.specialPrice, note:"(国内缶)" }
            : bigConds.length ? { code:p.code, name:nm, capacity:s.bigContainerKg, unit, unitPrice:0, note:"(国内缶)", priceWarning:true } : null;
          if(isThinnerProduct(p)){
            [[baseItem,s.baseContainerKg],[smallItem,s.smallContainerKg],[bigItem,s.bigContainerKg]].forEach(([it,cap])=>{
              if(!it) return;
              const cands = findSimilarClientPriceCandidates(p.code, cap, p.client);
              if(cands.length) it.calcCandidates = (it.calcCandidates || []).concat(cands);
            });
          }
          [[baseItem,s.baseContainerKg],[smallItem,s.smallContainerKg],[bigItem,s.bigContainerKg]].forEach(([it,cap])=> this.addConditionalCandidates(it, p, cap));
          if(ownSpecial && Number(p.specialKg)!==s.baseContainerKg && Number(p.specialKg)!==s.smallContainerKg && Number(p.specialKg)!==s.bigContainerKg){
            q.items.push({ code:p.code, name:nm, capacity:p.specialKg, unit, unitPrice:p.specialPrice, note:"(国内缶)" });
          }
          q.items.push(baseItem, smallItem);
          if(bigItem) q.items.push(bigItem);
          this.touch(q);
          close();
          App.render();
          if(baseItem.priceWarning || smallItem.priceWarning) toast("特価が未登録の容量があります（赤色のセルをご確認ください）", true);
          else toast(`「${p.code}」の特価を反映しました`);
        } else {
          const costBaseItem = { code:p.code, name:nm, capacity:s.baseContainerKg, unit, unitPrice:0, note:"(国内缶)", priceWarning:true };
          const costSmallItem = { code:p.code, name:nm, capacity:s.smallContainerKg, unit, unitPrice:0, note:"(国内缶)", priceWarning:true };
          if(isThinnerProduct(p)){
            [[costBaseItem,s.baseContainerKg],[costSmallItem,s.smallContainerKg]].forEach(([it,cap])=>{
              const cands = findSimilarClientPriceCandidates(p.code, cap, p.client);
              if(cands.length) it.calcCandidates = cands;
            });
          }
          this.addConditionalCandidates(costBaseItem, p, s.baseContainerKg);
          this.addConditionalCandidates(costSmallItem, p, s.smallContainerKg);
          q.items.push(costBaseItem);
          q.items.push(costSmallItem);
          // 18kgは条件別の価格が登録されている時だけ追加する
          if(findConditionalPriceCandidates(p.code, p.client, s.bigContainerKg, false).length){
            const costBigItem = { code:p.code, name:nm, capacity:s.bigContainerKg, unit, unitPrice:0, note:"(国内缶)", priceWarning:true };
            this.addConditionalCandidates(costBigItem, p, s.bigContainerKg);
            q.items.push(costBigItem);
          }
          this.touch(q);
          close();
          App.render();
          toast("特価が未登録のため単価が0円になっています（赤色のセルをご確認ください）", true);
        }
      }
    });
  },

  openCandidateModal(q, itemIndex){
    const item = q.items[itemIndex];
    const s = Store.data.settings;
    const product = Store.data.products.find(p=>p.code.trim()===item.code.trim());
    const overlay = document.createElement("div");
    overlay.className = "modal-overlay";

    const lineMatch = matchLineCode(product ? product.code : item.code, Store.data.lineCodes);
    const recIdx = lineMatch ? lineMatch.newIndex : null;
    const minPrice = getMinPrice(product, lineMatch, item.capacity, s);
    const isStdCapacity = item.capacity === s.baseContainerKg || item.capacity === s.smallContainerKg || item.capacity === s.bigContainerKg;

    let bodyHtml;
    if(!product){
      const lineInfo = lineMatch
        ? `ラインコード一致：<strong>${escapeHtml(lineMatch.code)}</strong>（${escapeHtml(lineMatch.name)}）／標準指数 <strong>${lineMatch.newIndex}</strong>${minPrice?` ／ 最低価格：${yen(minPrice)}`:""}`
        : "一致するラインコードも見つかりませんでした。";
      bodyHtml = `<p class="hint">この品番は原価リストに登録されていません。${lineInfo}</p>`;
      if(isStdCapacity){
        bodyHtml += `
          <div class="field" style="margin-top:14px;">
            <label>原価（円/kg）を手入力して単価候補を計算</label>
            <div style="display:flex;gap:8px;align-items:center;">
              <input type="number" step="1" id="manual-cost" style="width:140px;" placeholder="例：850" value="${item.manualCostPerKg ? escapeHtml(String(item.manualCostPerKg)) : ""}">
              <button class="btn small primary" id="btn-manual-cost-calc">計算</button>
            </div>
            <div id="manual-cost-result" style="margin-top:10px;"></div>
          </div>${customIndexFieldHtml()}`;
      } else {
        bodyHtml += `<p class="hint">容量が基準容量（${s.baseContainerKg}kg）・小容量（${s.smallContainerKg}kg）・大容量（${s.bigContainerKg}kg）以外のため、自動計算の対象外です。単価は手入力してください。</p>`;
      }
    } else if(!isStdCapacity){
      bodyHtml = `<p class="hint">容量が基準容量（${s.baseContainerKg}kg）・小容量（${s.smallContainerKg}kg）・大容量（${s.bigContainerKg}kg）以外のため、自動計算の対象外です。単価は手入力してください。</p>`;
    } else {
      const cand = calcPriceCandidates(product.costPerKg, s, recIdx);
      const candList = candidatesForCapacity(cand, item.capacity, s);
      const list = candList.slice()
        .sort((a,b)=> (b.recommended - a.recommended) || (a.index - b.index));
      bodyHtml = `
        <p class="hint">品番：${escapeHtml(product.code).replace(/\n/g," ")} ／ 原価：${yen(product.costPerKg)}/kg ／ 容量：${item.capacity}kg
          ${lineMatch?` ／ ラインコード一致：<strong>${escapeHtml(lineMatch.code)}</strong>（${escapeHtml(lineMatch.name)}）`:" ／ ラインコード一致なし（標準指数なし）"}
          ${minPrice?` ／ 最低価格：${yen(minPrice)}`:""}
        </p>
        <div class="candidate-list">
          ${list.map(c=>{
            const warn = approvalLevel(c.index, s);
            const belowMin = minPrice && c.price < minPrice;
            return `<div class="candidate-item" data-price="${c.price}" data-idx="${c.index}">
              <div>
                <div class="idx">指数 ${c.index.toFixed(2)} ${c.recommended?`<span class="badge sealed" style="margin-left:4px;">標準指数</span>`:""}</div>
                <div class="price">${yen(c.price)}</div>
                ${warn?`<div class="warn">⚠ ${warn}</div>`:""}
                ${belowMin?`<div class="warn">⚠ 最低価格（${yen(minPrice)}）を下回っています</div>`:""}
              </div>
              <button class="btn small primary" data-act="apply-candidate">この単価にする</button>
            </div>`;
          }).join("")}
        </div>${customIndexFieldHtml()}`;
    }
    // カスタム指数の計算に使う原価：登録ありは原価リスト、登録なしは入力済みの原価（［計算］したらその原価）
    let customCost = product ? Number(product.costPerKg) : (Number(item.manualCostPerKg) || null);

    const manualHtml = `
      <div class="field" style="margin-top:16px; padding-top:14px; border-top:1px solid var(--color-border);">
        <label>単価を直接入力（任意の金額をそのまま適用）</label>
        <div style="display:flex;gap:8px;align-items:center;">
          <input type="number" step="1" id="manual-price" style="width:140px;" placeholder="例：15000" value="${item.unitPrice||""}">
          <button class="btn small primary" id="btn-manual-apply">この価格にする</button>
        </div>
      </div>`;

    overlay.innerHTML = `
      <div class="modal">
        <div class="modal-head"><h2>単価候補（${escapeHtml(String(item.capacity))}${escapeHtml(item.unit||"Kg")}）</h2><button class="modal-close">×</button></div>
        <div class="modal-body">${bodyHtml}${manualHtml}</div>
        <div class="modal-foot"><button class="btn" id="cm-cancel">閉じる</button></div>
      </div>`;
    document.body.appendChild(overlay);
    const close = ()=> overlay.remove();
    overlay.querySelector(".modal-close").addEventListener("click", close);
    overlay.querySelector("#cm-cancel").addEventListener("click", close);
    overlay.querySelector("#btn-manual-apply").addEventListener("click", ()=>{
      const price = Number(overlay.querySelector("#manual-price").value);
      if(!Number.isFinite(price) || price < 0){ toast("有効な金額を入力してください", true); return; }
      setItemPrice(item, price);
      item.appliedIndex = undefined;
      item.priceRef = undefined;
      this.autoAddSmallItem(q, itemIndex);
      this.touch(q);
      close();
      App.render();
    });
    overlay.querySelectorAll('[data-act="apply-candidate"]').forEach(btn=>{
      btn.addEventListener("click", ()=>{
        const el = btn.closest(".candidate-item");
        const price = Number(el.dataset.price);
        setItemPrice(item, price);
        item.appliedIndex = el.dataset.idx!==undefined ? Number(el.dataset.idx) : undefined;
        item.priceRef = undefined;
        this.autoAddSmallItem(q, itemIndex);
        this.touch(q);
        close();
        App.render();
      });
    });
    const customBtn = overlay.querySelector("#btn-custom-calc");
    if(customBtn){
      customBtn.addEventListener("click", ()=>{
        // 登録の無い品番は、原価の欄に今入っている値を使う（［計算］を押し忘れても取り違えない）
        const costInput = overlay.querySelector("#manual-cost");
        if(!product && costInput && Number(costInput.value) > 0) customCost = Number(costInput.value);
        if(!(customCost > 0)){ toast(product ? "原価リストの原価が0のため計算できません" : "先に原価を入れて計算してください", true); return; }
        const idx = Number(overlay.querySelector("#custom-idx").value);
        const cost = customCost;
        const price = priceAtIndex(cost, idx, item.capacity, s);
        if(price === null){ toast("有効な指数を入力してください（0.10〜0.99）", true); return; }
        const warn = approvalLevel(idx, s);
        const belowMin = minPrice && price < minPrice;
        const resultEl = overlay.querySelector("#custom-result");
        resultEl.innerHTML = `<div class="candidate-item" data-price="${price}">
          <div><div class="idx">指数 ${idx.toFixed(2)}（原価${escapeHtml(String(cost))}円/kgで計算）</div><div class="price">${yen(price)}</div>${warn?`<div class="warn">⚠ ${warn}</div>`:""}${belowMin?`<div class="warn">⚠ 最低価格（${yen(minPrice)}）を下回っています</div>`:""}</div>
          <button class="btn small primary" data-act="apply-candidate">この単価にする</button>
        </div>`;
        resultEl.querySelector('[data-act="apply-candidate"]').addEventListener("click", ()=>{
          setItemPrice(item, price);
          if(!product) item.manualCostPerKg = cost;   // 試算表の原価欄に使われる
          item.appliedIndex = idx;
          item.priceRef = undefined;
          this.autoAddSmallItem(q, itemIndex);
          this.touch(q);
          close();
          App.render();
        });
      });
    }
    const manualCostBtn = overlay.querySelector("#btn-manual-cost-calc");
    if(manualCostBtn){
      manualCostBtn.addEventListener("click", ()=>{
        const cost = Number(document.getElementById("manual-cost").value);
        if(!cost || cost<=0){ toast("有効な原価を入力してください", true); return; }
        const cand = calcPriceCandidates(cost, s, recIdx);
        const list = candidatesForCapacity(cand, item.capacity, s).slice()
          .sort((a,b)=> (b.recommended - a.recommended) || (a.index - b.index));
        // カスタム指数は今の原価で計算し直す（前の原価の結果は消す）
        customCost = cost;
        const customRes = overlay.querySelector("#custom-result");
        if(customRes) customRes.innerHTML = "";
        const resultEl = document.getElementById("manual-cost-result");
        resultEl.innerHTML = `<div class="candidate-list">${list.map(c=>{
          const warn = approvalLevel(c.index, s);
          const belowMin = minPrice && c.price < minPrice;
          return `<div class="candidate-item" data-price="${c.price}" data-idx="${c.index}">
            <div>
              <div class="idx">指数 ${c.index.toFixed(2)} ${c.recommended?`<span class="badge sealed" style="margin-left:4px;">標準指数</span>`:""}</div>
              <div class="price">${yen(c.price)}</div>
              ${warn?`<div class="warn">⚠ ${warn}</div>`:""}
              ${belowMin?`<div class="warn">⚠ 最低価格（${yen(minPrice)}）を下回っています</div>`:""}
            </div>
            <button class="btn small primary" data-act="apply-candidate">この単価にする</button>
          </div>`;
        }).join("")}</div>`;
        resultEl.querySelectorAll('[data-act="apply-candidate"]').forEach(btn=>{
          btn.addEventListener("click", ()=>{
            const el = btn.closest(".candidate-item");
            const price = Number(el.dataset.price);
            setItemPrice(item, price);
            item.manualCostPerKg = cost;
            item.appliedIndex = el.dataset.idx!==undefined ? Number(el.dataset.idx) : undefined;
            item.priceRef = undefined;
            this.autoAddSmallItem(q, itemIndex);
            this.touch(q);
            close();
            App.render();
          });
        });
      });
    }
  },

  openSealModal(q, index){
    const overlay = document.createElement("div");
    overlay.className = "modal-overlay";
    const settings = Store.data.settings;
    const sealNames = settings.sealNames || [];
    const lastName = Store.data.lastSealName || "";
    const nameOptions = sealNames.map(n=>
      `<option value="${escapeHtml(n)}" ${n===lastName?"selected":""}>${escapeHtml(n)}</option>`
    ).join("");
    overlay.innerHTML = `
      <div class="modal">
        <div class="modal-head"><h2>検印</h2><button class="modal-close">×</button></div>
        <div class="modal-body">
          <div style="display:flex; gap:20px; align-items:flex-start;">
            <div style="flex:1;">
              <div class="field"><label>部署</label><input type="text" value="${escapeHtml(FIXED_SEAL_DEPT)}" disabled></div>
              <div class="field">
                <label>氏名（リストから選択）</label>
                <select id="seal-name-picker">
                  <option value="">－ 選択してください －</option>
                  ${nameOptions}
                </select>
              </div>
              <div class="field"><label>氏名（自由入力も可・2〜4文字程度）</label><input type="text" id="seal-name" maxlength="6" placeholder="例：平井" value="${escapeHtml(lastName)}"></div>
              <p class="hint">確定すると、検印した日付とあわせて見積書に記録されます。検印後は内容編集がロックされます。</p>
            </div>
            <div class="seal-stamp" id="seal-preview"></div>
          </div>
        </div>
        <div class="modal-foot">
          <button class="btn" id="seal-cancel">キャンセル</button>
          <button class="btn primary" id="seal-confirm">検印する</button>
        </div>
      </div>`;
    document.body.appendChild(overlay);
    const close = ()=> overlay.remove();
    const pickerEl = overlay.querySelector("#seal-name-picker");
    const nameInput = overlay.querySelector("#seal-name");
    const previewEl = overlay.querySelector("#seal-preview");
    const updatePreview = ()=>{
      previewEl.innerHTML = sealStampInnerHTML({ dept: FIXED_SEAL_DEPT, name: nameInput.value.trim() || "　", sealedAt: new Date().toISOString() });
    };
    pickerEl.addEventListener("change", ()=>{
      if(pickerEl.value) nameInput.value = pickerEl.value;
      updatePreview();
    });
    nameInput.addEventListener("input", ()=>{
      if(pickerEl.value && pickerEl.value !== nameInput.value.trim()) pickerEl.value = "";
      updatePreview();
    });
    overlay.querySelector(".modal-close").addEventListener("click", close);
    overlay.querySelector("#seal-cancel").addEventListener("click", close);
    updatePreview();
    nameInput.focus();
    nameInput.select();
    overlay.querySelector("#seal-confirm").addEventListener("click", ()=>{
      const name = nameInput.value.trim();
      if(!name){ toast("氏名を入力してください", true); return; }
      applySeal(q, index, name, FIXED_SEAL_DEPT, new Date());
      Store.data.lastSealName = name;
      this.touch(q);
      close();
      App.render();
    });
  },

  // 検印済みの見積書を、このPCの連携プログラム（mitsumori: リンク）経由でOutlookの返信下書きに添付する。
  // ブラウザからOutlookは直接操作できないため、自動取込フォルダの「添付依頼」に見積書と設定を書き出してから
  // mitsumori:attach/<見積ID> を開く。連携プログラムがPDF化・添付・下書きの表示を行う（送信はしない）。
  async attachToReplyDraft(q){
    if(!this.isLocked(q)){ toast("検印を押してから実行してください", true); return; }
    const handle = ViewQuotes.autoImportHandle;
    if(!handle){
      toast("先に「見積書一覧」で自動取込フォルダ（見積取込待ち）を設定してください", true);
      return;
    }
    try{
      if(!(await ensureDirPermission(handle))){ toast("自動取込フォルダへのアクセスが許可されませんでした", true); return; }
      const dir = await handle.getDirectoryHandle(ATTACH_REQUEST_DIR, { create: true });
      const fh = await dir.getFileHandle(`${q.id}.json`, { create: true });
      const w = await fh.createWritable();
      await w.write(JSON.stringify({
        type: "mitsumoriApp_attach_request", version: 1, requestedAt: new Date().toISOString(),
        settings: Store.data.settings, quote: q
      }, null, 2));
      await w.close();
    }catch(e){
      console.error(e);
      toast("添付依頼の書き出しに失敗しました: " + e.message, true);
      return;
    }
    const link = document.createElement("a");
    link.href = `mitsumori:attach/${q.id}`;
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    link.remove();
    toast("Outlookの返信下書きに見積書PDFを添付しています。下書きが開いたら内容を確認して送信してください（ブラウザに「開きますか？」と出たら許可してください）");
  },

  printQuote(q, opts){
    const includeTrial = !!(opts && opts.includeTrial);
    const s = Store.data.settings;
    const printRoot = document.getElementById("print-root");
    printRoot.innerHTML = includeTrial
      ? renderQuoteSheetHTML(q, s) + renderTrialSheetHTML(q, s)
      : renderQuoteSheetHTML(q, s);

    const dateStr = (q.date || toDateInputValue(new Date())).replace(/-/g, "");
    const clientStr = (q.customerCompany || "").trim();
    const firstCode = (q.items && q.items[0] && q.items[0].code) ? q.items[0].code.trim() : "";
    let fileName = [dateStr, clientStr, firstCode].filter(Boolean).join("_").replace(/[\\/:*?"<>|]/g, "_") || "見積書";
    if(includeTrial) fileName += "_見積書＋新試算表";
    const originalTitle = document.title;
    document.title = fileName;
    const restoreTitle = ()=>{ document.title = originalTitle; window.removeEventListener("afterprint", restoreTitle); };
    window.addEventListener("afterprint", restoreTitle);

    setTimeout(()=> window.print(), 50);
  }
};

/* ==========================================================
   起動
   ========================================================== */
document.addEventListener("DOMContentLoaded", ()=> App.init());

