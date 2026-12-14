import { createHash } from 'node:crypto';
// 綠界電子發票(B2C)API:加解密與開立/查詢。Deno 與 Node 18+ 都可用(WebCrypto)
const STAGE = { mid: '2000132', key: 'ejCk326UnaZWKisg', iv: 'q9jcZX8Ib9LM8wYk', host: 'https://einvoice-stage.ecpay.com.tw', test: true };

/** 有填正式金鑰(props:ECPAY_INV_MID / ECPAY_INV_KEY / ECPAY_INV_IV)就用正式環境,否則用綠界公開的測試環境 */
export function ecpayCfg(props) {
  props = props || {};
  if (props.ECPAY_INV_MID && props.ECPAY_INV_KEY && props.ECPAY_INV_IV)
    return { mid: String(props.ECPAY_INV_MID).trim(), key: String(props.ECPAY_INV_KEY).trim(), iv: String(props.ECPAY_INV_IV).trim(), host: 'https://einvoice.ecpay.com.tw', test: false };
  return Object.assign({}, STAGE);
}

const te = new TextEncoder(), td = new TextDecoder();
const b64e = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
const b64d = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function aesKey(cfg) { return crypto.subtle.importKey('raw', te.encode(cfg.key), { name: 'AES-CBC' }, false, ['encrypt', 'decrypt']); }
// 綠界規格:JSON → urlencode → AES-128-CBC(PKCS7) → base64
export async function encData(cfg, obj) {
  const enc = await crypto.subtle.encrypt({ name: 'AES-CBC', iv: te.encode(cfg.iv) }, await aesKey(cfg), te.encode(encodeURIComponent(JSON.stringify(obj))));
  return b64e(new Uint8Array(enc));
}
export async function decData(cfg, s) {
  const dec = await crypto.subtle.decrypt({ name: 'AES-CBC', iv: te.encode(cfg.iv) }, await aesKey(cfg), b64d(s));
  return JSON.parse(decodeURIComponent(td.decode(dec).replace(/\+/g, ' ')));
}
export async function ecpayBody(cfg, data) {
  return JSON.stringify({ MerchantID: cfg.mid, RqHeader: { Timestamp: Math.floor(Date.now() / 1000) }, Data: await encData(cfg, Object.assign({ MerchantID: cfg.mid }, data)) });
}
async function post(cfg, path, data, fetchFn) {
  const r = await (fetchFn || fetch)(cfg.host + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: await ecpayBody(cfg, data) });
  const t = await r.text();
  let j; try { j = JSON.parse(t); } catch (e) { throw new Error('綠界回應格式錯誤(HTTP ' + r.status + ')'); }
  if (Number(j.TransCode) !== 1) throw new Error('綠界:' + (j.TransMsg || '傳輸失敗'));
  return j.Data ? await decData(cfg, j.Data) : {};
}

/** 查詢一張已開立的發票(完整資料:號碼、時間、隨機碼、金額、品項、作廢狀態…)。先用出貨單號(自訂編號)查,查不到再用發票號碼+日期查 */
export async function ecpayQuery(cfg, q, fetchFn) {
  const tries = [];
  if (q.relate) tries.push({ RelateNumber: q.relate });
  if (q.no && q.date) tries.push({ InvoiceNo: q.no, InvoiceDate: String(q.date).slice(0, 10) });
  let last = null;
  for (const t of tries) {
    try { const r = await post(cfg, '/B2CInvoice/GetIssue', t, fetchFn); if (Number(r.RtnCode) === 1 && r.IIS_Number) return { ok: true, d: r }; last = r.RtnMsg || ''; }
    catch (e) { last = String(e && e.message || e); }
  }
  return { ok: false, msg: last || '綠界查不到這張發票' };
}

/** 發票列印網址(一小時內有效);統編發票用 B2B A4(PrintStyle 4) */
export async function ecpayPrint(cfg, no, date, b2b, fetchFn) {
  const d = { InvoiceNo: no, InvoiceDate: String(date).slice(0, 10), PrintStyle: b2b ? 4 : 1 };
  const r = await post(cfg, '/B2CInvoice/InvoicePrint', d, fetchFn);
  if (Number(r.RtnCode) !== 1 || !r.InvoiceHtml) throw new Error('綠界列印失敗:' + (r.RtnMsg || ''));
  return String(r.InvoiceHtml);
}

/** 手機條碼驗證:回 'Y' 存在、'N' 不存在、'' 查不到(財政部維護或連線失敗,不擋客人) */
export async function ecpayCheckBarcode(cfg, code, fetchFn) {
  try { const r = await post(cfg, '/B2CInvoice/CheckBarcode', { BarCode: code }, fetchFn); return Number(r.RtnCode) === 1 ? String(r.IsExist || '') : ''; }
  catch (e) { return ''; }
}

/** 開立一張發票。成功回 { ok, no, date, rand };失敗時再用自訂編號查一次(避免上次其實已開成功卻沒記錄) */
export async function ecpayIssue(cfg, data, fetchFn) {
  let r, err;
  try { r = await post(cfg, '/B2CInvoice/Issue', data, fetchFn); } catch (e) { err = e; }
  if (r && Number(r.RtnCode) === 1 && r.InvoiceNo) return { ok: true, no: r.InvoiceNo, date: String(r.InvoiceDate || ''), rand: String(r.RandomNumber || '') };
  try {
    const q = await post(cfg, '/B2CInvoice/GetIssue', { RelateNumber: data.RelateNumber }, fetchFn);
    if (Number(q.RtnCode) === 1 && q.IIS_Number && String(q.IIS_Invalid_Status || '0') === '0')
      return { ok: true, no: q.IIS_Number, date: String(q.IIS_Create_Date || ''), rand: String(q.IIS_Random_Number || ''), recovered: true };
  } catch (e) { /* 查不到就回報原本的錯誤 */ }
  return { ok: false, msg: err ? err.message : (r && r.RtnMsg ? r.RtnMsg + '(' + r.RtnCode + ')' : '開立失敗') };
}

/* ---------- 全方位金流(信用卡) ---------- */
const PAY_STAGE = { mid: '3002607', key: 'pwFHCqoQZGmho4w6', iv: 'EkRm7iFT261dpevs', action: 'https://payment-stage.ecpay.com.tw/Cashier/AioCheckOut/V5', test: true };
/** props 有 ECPAY_PAY_LIVE=1 且填了 ECPAY_PAY_MID/KEY/IV 才用正式環境 */
export function payCfg(props) {
  props = props || {};
  if (String(props.ECPAY_PAY_LIVE || '') === '1' && props.ECPAY_PAY_MID && props.ECPAY_PAY_KEY && props.ECPAY_PAY_IV)
    return { mid: String(props.ECPAY_PAY_MID).trim(), key: String(props.ECPAY_PAY_KEY).trim(), iv: String(props.ECPAY_PAY_IV).trim(), action: 'https://payment.ecpay.com.tw/Cashier/AioCheckOut/V5', test: false };
  return Object.assign({}, PAY_STAGE);
}
// 綠界 CheckMacValue:參數依名稱排序 → 前後加 HashKey/HashIV → .NET 式 urlencode → 小寫 → SHA256 → 大寫
export async function payMac(cfg, params) {
  const keys = Object.keys(params).filter((k) => k !== 'CheckMacValue').sort((a, b) => { const x = a.toLowerCase(), y = b.toLowerCase(); return x < y ? -1 : x > y ? 1 : 0; });
  const raw = 'HashKey=' + cfg.key + '&' + keys.map((k) => k + '=' + params[k]).join('&') + '&HashIV=' + cfg.iv;
  const enc = encodeURIComponent(raw).replace(/%20/g, '+').replace(/~/g, '%7e').replace(/'/g, '%27').toLowerCase();
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', te.encode(enc)));
  return Array.from(h).map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
}
export async function payVerify(cfg, params) { return !!params.CheckMacValue && (await payMac(cfg, params)) === String(params.CheckMacValue).toUpperCase(); }
function twNow() { const d = new Date(Date.now() + 8 * 3600 * 1000), p = (n) => String(n).padStart(2, '0'); return d.getUTCFullYear() + '/' + p(d.getUTCMonth() + 1) + '/' + p(d.getUTCDate()) + ' ' + p(d.getUTCHours()) + ':' + p(d.getUTCMinutes()) + ':' + p(d.getUTCSeconds()); }
export async function payFields(cfg, o) {
  const f = { MerchantID: cfg.mid, MerchantTradeNo: (String(o.sid).replace(/[^A-Za-z0-9]/g, '') + 'C' + Date.now().toString(36).toUpperCase()).slice(-20), MerchantTradeDate: twNow(), PaymentType: 'aio',
    TotalAmount: String(o.total), TradeDesc: 'coscos', ItemName: o.items, ReturnURL: o.returnUrl, ChoosePayment: o.kind === 'BNPL' ? 'BNPL' : 'Credit', EncryptType: '1', CustomField1: String(o.sid), NeedExtraPaidInfo: 'Y' }; // Y:付款通知多帶授權碼、處理時間、卡號末四碼
  if (o.backUrl) f.ClientBackURL = o.backUrl;
  if (o.kind === 'Installment') f.CreditInstallment = '3,6,12,18,24';
  if (o.kind === 'BNPL') f.PaymentInfoURL = o.returnUrl; // 無卡分期為審核制,申請結果也送到同一個網址
  f.CheckMacValue = await payMac(cfg, f);
  return { action: cfg.action, fields: f, test: cfg.test };
}

/* ---------- 物流(超商店到店 C2C) ---------- */
const LOGI_STAGE = { mid: '2000933', key: 'XBERn1YOvpM9nfZc', iv: 'h1ONHk4P4yqbl5LK', host: 'https://logistics-stage.ecpay.com.tw', test: true };
/** 正式環境:ECPAY_LOGI_LIVE=1,或金流已上線(ECPAY_PAY_LIVE=1,物流與金流共用同一組金鑰)。
 *  ECPAY_LOGI_LIVE 另外控制「客人可選超商取貨付款」;後台替已付款的店到店產生物流單號只需要正式金鑰 */
export function logiCfg(props) {
  props = props || {};
  if (String(props.ECPAY_LOGI_LIVE || '') === '1' || (String(props.ECPAY_PAY_LIVE || '') === '1' && props.ECPAY_PAY_MID && props.ECPAY_PAY_KEY && props.ECPAY_PAY_IV)) return { mid: String(props.ECPAY_LOGI_MID || props.ECPAY_PAY_MID || '').trim(), key: String(props.ECPAY_LOGI_KEY || props.ECPAY_PAY_KEY || '').trim(), iv: String(props.ECPAY_LOGI_IV || props.ECPAY_PAY_IV || '').trim(), host: 'https://logistics.ecpay.com.tw', test: false };
  return Object.assign({}, LOGI_STAGE);
}
export function logiMac(cfg, params) {
  const keys = Object.keys(params).filter((k) => k !== 'CheckMacValue').sort((a, b) => { const x = a.toLowerCase(), y = b.toLowerCase(); return x < y ? -1 : x > y ? 1 : 0; });
  const raw = 'HashKey=' + cfg.key + '&' + keys.map((k) => k + '=' + params[k]).join('&') + '&HashIV=' + cfg.iv;
  const enc = encodeURIComponent(raw).replace(/%20/g, '+').replace(/~/g, '%7e').replace(/'/g, '%27').toLowerCase();
  return createHash('md5').update(enc).digest('hex').toUpperCase();
}
export function logiVerify(cfg, params) { return !!params.CheckMacValue && logiMac(cfg, params) === String(params.CheckMacValue).toUpperCase(); }
/** 超商電子地圖(客人選門市,不需檢查碼) */
export function logiMapFields(cfg, o) {
  return { action: cfg.host + '/Express/map', fields: { MerchantID: cfg.mid, LogisticsType: 'CVS', LogisticsSubType: o.sub, IsCollection: o.cod ? 'Y' : 'N', ServerReplyURL: o.reply, Device: o.mobile ? '1' : '0' }, test: cfg.test };
}
/** 建立超商店到店物流單,回傳 { ok, id, payNo, valNo } 或 { ok:false, msg } */
export async function logiCreate(cfg, o, fetchFn) {
  const f = { MerchantID: cfg.mid, MerchantTradeNo: (String(o.sid).replace(/[^A-Za-z0-9]/g, '') + 'L' + Date.now().toString(36).toUpperCase()).slice(-20), MerchantTradeDate: twNow(),
    LogisticsType: 'CVS', LogisticsSubType: o.sub, GoodsAmount: String(o.amt), IsCollection: o.cod ? 'Y' : 'N', GoodsName: 'coscos商品',
    SenderName: o.sn, SenderCellPhone: o.sp, ReceiverName: o.rn, ReceiverCellPhone: o.ph, ServerReplyURL: o.reply, ReceiverStoreID: o.store };
  if (o.cod) f.CollectionAmount = String(o.amt);
  f.CheckMacValue = logiMac(cfg, f);
  const r = await (fetchFn || fetch)(cfg.host + '/Express/Create', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(f).toString() });
  const t = (await r.text()).trim();
  if (/^1\|/.test(t)) { const q = new URLSearchParams(t.slice(2)); return { ok: true, id: q.get('AllPayLogisticsID') || '', payNo: q.get('CVSPaymentNo') || '', valNo: q.get('CVSValidationNo') || '' }; }
  return { ok: false, msg: t.replace(/^0\|/, '').slice(0, 200) || ('HTTP ' + r.status) };
}
/** 列印寄件單(託運單)表單 */
export function logiPrintFields(cfg, o) {
  const fam = o.sub === 'FAMIC2C', f = { MerchantID: cfg.mid, AllPayLogisticsID: o.id, CVSPaymentNo: o.payNo };
  if (!fam) f.CVSValidationNo = o.valNo;
  f.CheckMacValue = logiMac(cfg, f);
  return { action: cfg.host + (fam ? '/Express/PrintFAMIC2COrderInfo' : '/Express/PrintUniMartC2COrderInfo'), fields: f };
}
