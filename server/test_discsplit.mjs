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

const mko=async(code,items)=>{const r=await call('placeOrder',{name:'王',phone:'0912345678',code,items});if(!r.ok)throw r.error;return DB['訂單'].at(-1)};
const run=(f)=>{const R=createRuntime({H:code.H,tableData:Object.fromEntries(Object.keys(TABLES).map(n=>[n,DB[n].map(x=>({...x}))])),kv:KV,props:{},fetchMap:{}});Object.assign(globalThis,R.globals);code.__reset();return f(code.INTERNAL)};
let o=await mko('lovecos',[{id:A,qty:1},{id:B,qty:1}]); ok(Number(o.promo_discount)===100,'單 '+o.promo_discount);
const ln=(I,pid)=>I.rows_('訂單明細').filter(l=>String(l.訂單ID)===o.order_id&&(!pid||l.商品ID===pid));
ok(run(I=>I.shipCalc_(ln(I,A)).disc)===0,'氣墊先出:不扣折扣'); ok(run(I=>I.shipCalc_(ln(I,B)).disc)===100,'口紅先出:扣全部'); ok(run(I=>I.shipCalc_(ln(I)).disc)===100,'一起出');
DB['出貨單'].push({ship_id:'S1',order_id:o.order_id,status:'已出貨',subtotal:599,promo_discount:0,total:599,shipping:0,credit_used:0,phone:'0912345678',name:'王',pay_method:'刷卡',ship_method:'宅配',discount_detail:JSON.stringify({[o.order_id]:[0,0]})});
const la=DB['訂單明細'].find(l=>l.order_id===o.order_id&&l.product_id===A); la.ship_id='S1'; ok(run(I=>I.shipCalc_(ln(I,B)).disc)===100,'最後一批拿剩下的'); la.ship_id='';
let pl=(await call('adminPurchaseList',tk)); let L=pl.result.lines.filter(l=>l.oid===o.order_id); ok(L.find(l=>l.pid===A).dna===true&&L.find(l=>l.pid===B).dna===false,'清單標記');
la.ship_id='S1'; DB['訂單明細'].find(l=>l.order_id===o.order_id&&l.product_id===B).ship_id='S1'; Object.assign(DB['出貨單'].at(-1),{subtotal:1599,promo_discount:100,total:1499});
const iv=run(I=>{const x=I.invPrep_(null,['S1'],false,'t');return x}); ok(/599/.test(JSON.stringify(iv.list))&&/900/.test(JSON.stringify(iv.list)),'發票 '+JSON.stringify(iv.list.map(x=>(x.data.Items||[]).map(i=>i.ItemName+i.ItemAmount)))+JSON.stringify(iv.skip));
la.ship_id='';DB['訂單明細'].find(l=>l.order_id===o.order_id&&l.product_id===B).ship_id='';DB['出貨單'].pop();
const sp=(oo)=>run(I=>{const od=I.rows_('訂單').find(x=>x.訂單ID===oo.order_id),ls=I.rows_('訂單明細').filter(l=>l.訂單ID===oo.order_id),m=I.discSplit_(od,ls,I.discNo_());return ls.map(l=>m[l._r]).join()});
ok(sp(o)==='0,100','報表分攤 '+sp(o));
o=await mko('other',[{id:A,qty:1},{id:B,qty:1}]); ok(sp(o)==='60,100','其他折扣碼照比例 '+sp(o)); ok(run(I=>I.shipCalc_(ln(I,A)).disc)===60,'其他折扣碼分批照比例');
await sc('lovecos','','lovecos'); o=await mko('lovecos',[{id:A,qty:1},{id:B,qty:1}]); await sc('lovecos',A,'lovecos'); ok(sp(o)==='60,100','舊單維持比例 '+sp(o));
o=await mko('lovecos',[{id:A,qty:1},{id:B,qty:1}]); r=await call('memberOrders','Lt0912345678'); const mo=r.result&&r.result.orders.find(x=>x.id===o.order_id); ok(mo&&mo.items.find(i=>i.pid===A).na===1&&!mo.items.find(i=>i.pid===B).na,'客人頁標示 '+(r.error||'')); ok(!r.result.orders.some(x=>x.code!=='lovecos'&&x.items.some(i=>i.na)),'其他訂單不標');
const fx=run(I=>{const q=I.calc_({[A]:1,[B]:1},null,0,'lovecos');return JSON.stringify(I.orderFlex_('O1','王',q,'x'))}); ok(/不適用折扣碼/.test(fx)&&/氣墊/.test(fx),'LINE 卡片');
process.exit(fails?1:0);
