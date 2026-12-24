import * as code from './code.js';
import { TABLES, createRuntime } from './adapter.js';
import { execute } from './core.js';
const INT = new Set(['stock','qty','used','usage_limit','item_count','valid_days']);
const DB = {}; Object.keys(TABLES).forEach(n => DB[n] = []); let NEXT = 1; const KV = new Map(); let txCount = 0;
const tname = (tbl) => Object.keys(TABLES).find(k => TABLES[k].table === tbl);
const fakeDb = { async withTx(fn) { txCount++; return fn({
  async loadAll() { const td = {}; for (const n in TABLES) { const t = TABLES[n]; td[n] = DB[n].map(r => { const o = {}; for (const k in r) { const v = r[k]; o[k] = (v !== null && typeof v === 'number' && t.numSet.has(k) && !INT.has(k)) ? String(v) : v; } return o; }); } return { tableData: td, kv: KV, props: {} }; },
  async commit(ops) { for (const o of ops) { const n = tname(o.table), t = TABLES[n], rows = DB[n];
    if (o.kind === 'delete') { const i = rows.findIndex(r => String(r[o.pkcol]) === String(o.pk)); if (i >= 0) rows.splice(i, 1); }
    else if (o.kind === 'update') Object.assign(rows.find(r => String(r[o.pkcol]) === String(o.pk)), o.rec);
    else { const r = { ...o.rec }; if (t.hasId) r.id = NEXT++; rows.push(r); } } },
}); } };
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
// 以模組方式(嚴格模式)直接種入初始資料
{ const rt = createRuntime({ H: code.H, tableData: Object.fromEntries(Object.keys(TABLES).map(n => [n, []])), kv: KV, props: {}, fetchMap: {} });
  Object.assign(globalThis, rt.globals); code.__reset(); code.INTERNAL.setup(); code.INTERNAL.saveAdmin_('admin', '管理員', 'Passw0rd!', true);
  for (const o of rt.collectOps()) { const n = tname(o.table), t = TABLES[n]; const r = { ...o.rec }; if (t.hasId) r.id = NEXT++; DB[n].push(r); } }
let call = async (fn, ...args) => { const { body } = await execute({ fn, args, db: fakeDb, env: {} }); return body; };
// 2026-12-03 起關閉遊客下單:測試裡沒帶 token 的下單,改用以電話區分的 LINE 會員下單(各電話是不同客人)
{ const call0 = call; call = async (fn, ...args) => { const o = args[0];
  if (fn === 'placeOrder' && o && !o.token && o.phone) { const lid = 'U' + o.phone, tk = 'Lt' + o.phone;
    if (!DB['登入階段'].some(x => x.line_id === lid)) DB['登入階段'].push({ hash: code.INTERNAL.sha_(tk), line_id: lid, expires: '2099-01-01 00:00:00' });
    if (!DB['會員'].some(x => x.line_id === lid)) DB['會員'].push({ line_id: lid, nickname: o.name || '客', level: '一般會員', friend: 'Y' });
    args[0] = { ...o, token: tk }; }
  return call0(fn, ...args); }; }
let r = await call('adminLogin', 'admin', 'Passw0rd!'); const tk = r.result.token;
const base = { price: 1200, type: '預購', arrival: '下單後4週', tiers: '', cats: ['美妝'], on: true, vendor: '酷柏', cost: 900, taxIncl: true, source: '', newBrand: 'TB', unlimited: true, stock: '' };


const mk=async(n,price)=>{const q=await call('adminSaveProduct',tk,{...base,name:n,price,specs:[]});if(!q.ok)throw q.error;return DB['商品'].find(p=>p.name===n).id};
const A=await mk('氣墊',599),B=await mk('口紅',1000);
const sc=async(code,excl,old)=>{const q=await call('adminSaveCode',tk,{code,old,type:'百分比',value:10,on:true,excl});return q.ok?q.result:q.error};
ok(Array.isArray(await sc('lovecos',A.toLowerCase())),'存排除'); await sc('other',''); ok(/找不到商品編號 P999/.test(await sc('bad','P999')),'擋不存在編號');
const Q=async(items,code)=>(await call('quote','Lt0912345678',items,false,code)).result; 
await call('placeOrder',{name:'王',phone:'0912345678',items:[{id:B,qty:1}]});
let q=await Q([{id:A,qty:1}],'lovecos'); ok(q.discount===0&&q.codeOk===false&&q.codeNa[0]==='氣墊','只有氣墊:不能用 '+JSON.stringify(q.codeNa));
q=await Q([{id:A,qty:1},{id:B,qty:1}],'LOVECOS'); ok(q.discount===100&&q.codeOk===true&&q.codeNa.join()==='氣墊','混買只折口紅 '+q.discount);
q=await Q([{id:A,qty:1}],'other'); ok(q.discount===60&&q.codeOk===true&&!q.codeNa.length,'其他折扣碼可用 '+q.discount);
q=await Q([{id:B,qty:1}],'nope'); ok(q.codeOk===false&&!q.codeNa.length,'錯的碼');
r=await call('placeOrder',{name:'王',phone:'0912345678',code:'lovecos',items:[{id:A,qty:1}]}); ok(!r.ok&&/不適用「氣墊」/.test(r.error),'下單擋 '+r.error);
r=await call('placeOrder',{name:'王',phone:'0912345678',items:[{id:A,qty:1}]}); let o=DB['訂單'].at(-1);
r=await call('adminOrderAdjust',tk,o.order_id,{code:'lovecos'}); ok(!r.ok&&/不適用/.test(r.error),'後台補碼擋 '+r.error);
r=await call('adminOrderAdjust',tk,o.order_id,{code:'other'}); ok(r.ok&&Number(o.promo_discount)===60,'後台補其他碼 '+o.promo_discount);
r=await call('placeOrder',{name:'王',phone:'0912345678',items:[{id:A,qty:1},{id:B,qty:1}]}); o=DB['訂單'].at(-1);
r=await call('adminOrderAdjust',tk,o.order_id,{code:'lovecos'}); ok(r.ok&&Number(o.promo_discount)===100,'後台混買 '+o.promo_discount);
r=await call('adminEditLine',tk,o.order_id,A,2,599); ok(r.ok&&Number(o.promo_discount)===100,'改氣墊數量折扣不變 '+(r.error||'')+o.promo_discount);
r=await call('adminEditLine',tk,o.order_id,B,2,1000); ok(r.ok&&Number(o.promo_discount)===200,'改口紅數量重算 '+o.promo_discount);
// 設定不適用之前就折過整筆的舊訂單:照原本方式
await sc('lovecos','','lovecos'); r=await call('placeOrder',{name:'王',phone:'0912345678',code:'lovecos',items:[{id:A,qty:1}]}); o=DB['訂單'].at(-1); ok(Number(o.promo_discount)===60,'舊單');
await sc('lovecos',A,'lovecos'); r=await call('adminEditLine',tk,o.order_id,A,2,599); ok(r.ok&&Number(o.promo_discount)===120,'舊單不收回折扣 '+o.promo_discount);
process.exit(fails?1:0);
