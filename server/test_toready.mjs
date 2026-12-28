// 預購商品、已到貨(非現貨下單)的品項:後台加數量要從現貨扣,不是看預購名額
import * as code from './code.js';
import { TABLES, createRuntime } from './adapter.js';
import { execute } from './core.js';
const INT = new Set(['stock','qty','used','usage_limit','item_count','valid_days']);
const DB = {}; Object.keys(TABLES).forEach(n => DB[n] = []); let NEXT = 1; const KV = new Map();
const tname = (tbl) => Object.keys(TABLES).find(k => TABLES[k].table === tbl);
const fakeDb = { async withTx(fn) { return fn({
  async loadAll() { const td = {}; for (const n in TABLES) { const t = TABLES[n]; td[n] = DB[n].map(r => { const o = {}; for (const k in r) { const v = r[k]; o[k] = (v !== null && typeof v === 'number' && t.numSet.has(k) && !INT.has(k)) ? String(v) : v; } return o; }); } return { tableData: td, kv: KV, props: {} }; },
  async commit(ops) { for (const o of ops) { const n = tname(o.table), t = TABLES[n], rows = DB[n];
    if (o.kind === 'delete') { const i = rows.findIndex(r => String(r[o.pkcol]) === String(o.pk)); if (i >= 0) rows.splice(i, 1); }
    else if (o.kind === 'update') Object.assign(rows.find(r => String(r[o.pkcol]) === String(o.pk)), o.rec);
    else { const r = { ...o.rec }; if (t.hasId) r.id = NEXT++; rows.push(r); } } },
}); } };
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
{ const rt = createRuntime({ H: code.H, tableData: Object.fromEntries(Object.keys(TABLES).map(n => [n, []])), kv: KV, props: {}, fetchMap: {} });
  Object.assign(globalThis, rt.globals); code.__reset(); code.INTERNAL.setup(); code.INTERNAL.saveAdmin_('admin', '管理員', 'Passw0rd!', true);
  for (const o of rt.collectOps()) { const n = tname(o.table), t = TABLES[n]; const r = { ...o.rec }; if (t.hasId) r.id = NEXT++; DB[n].push(r); } }
const call = async (fn, ...args) => { const { body } = await execute({ fn, args, db: fakeDb, env: {} }); return body; };
let r = await call('adminLogin', 'admin', 'Passw0rd!'); const tk = r.result.token;

await call('adminSaveProduct', tk, { name:'手鍊', price:1200, stock:'', unlimited:true, type:'預購', tiers:'', cats:['美妝'], on:true, vendor:'酷柏', cost:770, taxIncl:true, source:'', newBrand:'LLOYD', specs:[{n:'S',q:''},{n:'M',q:5}] });
const P = DB['商品'].find(p=>p.name==='手鍊').id; r = await call('adminAddStockIn', tk, { pid:P, qty:3, cost:757, spec:'S', arrived:true });
const p0=()=>DB['商品'].find(p=>p.id===P); Object.assign(p0(),{stock:null,specs:'S|M=5',on_sale:'Y'});
const rd=()=>{const o=JSON.parse(DB['設定'].find(x=>x.key==='現貨 '+P).value);return (o.S||[]).reduce((a,x)=>a+Number(x[0]),0)};
let on=0; const add=(sp,x={})=>{const id='OX'+(++on);DB['訂單'].push({order_id:id,ordered_at:'2026-12-27 12:00:00',name:'王',phone:'0912345678',status:'已下訂',subtotal:1200,shipping:0,total:1200});DB['訂單明細'].push({id:NEXT++,order_id:id,product_id:P+'~'+sp,product_name:'手鍊',spec:sp,qty:1,unit_price:1200,line_total:1200,arrival_status:'待到貨',shippable:'N',sale_type:'預購',cost:770,cost_tax_incl:'Y',vendor:'酷柏',source:'',ordered_status:'',...x});return id};
const Ln=(id)=>DB['訂單明細'].find(l=>l.order_id===id);
const ed=(id,x)=>{const l=Ln(id);return call('adminEditLineFull',tk,id,l.product_id,{name:'手鍊',type:l.sale_type,qty:l.qty,unit:1200,arr:l.arrival_status,spec:l.spec,vendor:'酷柏',cost:l.cost,tax:true,src:'',eta:'',...x})};
ok(rd()===3,'S 現貨 3');
let a=add('M'); r=await ed(a,{spec:'S'}); ok(r.ok&&Ln(a).arrival_status==='待到貨'&&rd()===3&&/有現貨 3 件/.test(r.result.msg||''),'只改規格:提醒 '+(r.error||r.result.msg));
r=await ed(a,{type:'現貨'}); ok(r.ok&&Ln(a).arrival_status==='已到貨'&&Ln(a).shippable==='Y'&&Ln(a).ordered_by==='預購現貨'&&Number(Ln(a).cost)===757&&rd()===2,'改現貨:扣庫存 '+(r.error||rd()+' '+r.result.msg));
let b=add('M'); r=await ed(b,{spec:'S',type:'現貨'}); ok(r.ok&&Ln(b).product_id===P+'~S'&&Ln(b).arrival_status==='已到貨'&&rd()===1&&p0().specs==='S|M=7','規格+現貨一次改,M 名額退回 '+(r.error||rd()+p0().specs));
let c=add('S',{qty:2,line_total:2400}); r=await ed(c,{type:'現貨'}); ok(!r.ok&&/只剩 1 件/.test(r.error)&&rd()===1&&Ln(c).arrival_status==='待到貨','現貨不足擋下 '+r.error);
r=await ed(c,{type:'現貨',arr:'已到貨'}); ok(r.ok&&rd()===1&&Ln(c).arrival_status==='已到貨','手動指定已到貨照舊 '+(r.error||''));
r=await ed(a,{type:'預購',arr:'待到貨'}); ok(r.ok&&rd()===2,'改回預購退回現貨 '+(r.error||rd()));
let e=add('S',{ordered_status:'已叫貨',ordered_by:'乙瑄'}); const k0=DB['庫存進貨'].length; r=await ed(e,{type:'現貨'}); ok(r.ok&&rd()===1&&(DB['庫存進貨'].length===k0+1||DB['訂單明細'].some(l=>l.order_id===a&&l.ordered_status==='已叫貨')),'已叫的貨不會消失 '+(r.error||r.result.msg));
process.exit(fails?1:0);
