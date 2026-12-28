// 現貨品項改成預購:退回現貨、扣預購名額、變回未叫貨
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

const R={sale_type:'現貨',arrival_status:'已到貨',shippable:'Y',ordered_status:'已叫貨',ordered_by:'預購現貨',ordered_at:'2026-12-27 12:00:00',cost:757};
let a=add('S',R); r=await ed(a,{type:'預購'}); let l=Ln(a);
ok(r.ok&&rd()===4&&l.arrival_status==='待到貨'&&l.shippable==='N'&&l.ordered_status===''&&l.ordered_by===''&&l.ordered_at===''&&Number(l.cost)===770&&/未叫貨/.test(r.result.msg),'S 改預購(不限名額) '+(r.error||rd()+' '+l.cost+' '+r.result.msg));
let b=add('S',R); r=await ed(b,{type:'預購',spec:'M',arr:'待到貨'}); l=Ln(b);
ok(r.ok&&rd()===5&&l.product_id===P+'~M'&&p0().specs==='S|M=4'&&l.ordered_status==='','規格+預購一起改,扣 M 名額 '+(r.error||rd()+' '+p0().specs));
r=await ed(b,{type:'預購'}); ok(r.ok&&rd()===5&&p0().specs==='S|M=4','再存一次不重複扣 '+(r.error||''));
let c=add('S',{...R,qty:5,line_total:6000}); r=await ed(c,{type:'預購',spec:'M'}); ok(!r.ok&&/只剩 4 件/.test(r.error)&&rd()===5&&p0().specs==='S|M=4'&&Ln(c).sale_type==='現貨','名額不足擋下、什麼都沒動 '+r.error);
let e=add('S',R); r=await ed(e,{arr:'待到貨'}); ok(!r.ok&&/改成「預購」/.test(r.error)&&rd()===5,'只改待到貨擋下 '+r.error);
r=await call('adminLineInfo',tk,[e+'|'+P+'~S'],{arr:'待到貨'}); ok(r.ok&&Ln(e).arrival_status==='已到貨'&&/略過 1/.test(r.result.msg),'批次也擋 '+(r.error||r.result.msg));
let f=add('S',{...R,ship_id:'S1'}); r=await ed(f,{type:'預購'}); ok(!r.ok&&/出貨單/.test(r.error)&&rd()===5,'已建出貨單擋下 '+r.error);
r=await ed(e,{type:'預購',cost:800}); ok(r.ok&&Number(Ln(e).cost)===800&&rd()===6,'手動成本保留 '+(r.error||Ln(e).cost));
r=await call('adminAddStockIn', tk, { pid:P, qty:1, cost:700, spec:'M', arrived:false }); const k0=DB['庫存進貨'].length;
let g=add('S',R); r=await ed(g,{type:'預購',spec:'M'}); l=Ln(g); ok(r.ok&&l.ordered_status==='已叫貨'&&l.ordered_by==='庫存待到貨'&&Number(l.cost)===700&&DB['庫存進貨'].length===k0-1&&p0().specs==='S|M=3','有多叫的庫存就分給它 '+(r.error||l.ordered_by+' '+l.cost+' '+p0().specs));
r=await ed(g,{type:'現貨',spec:'S'}); ok(r.ok&&rd()===6&&Ln(g).ordered_by==='預購現貨','再改回現貨 '+(r.error||rd()));
let h=add('M',{ordered_status:'已叫貨',ordered_by:'cow'}); r=await ed(h,{spec:'S'}); ok(r.ok&&/已叫貨/.test(r.result.msg)&&Ln(h).ordered_status==='已叫貨','已叫貨改規格有提醒 '+(r.error||r.result.msg));
let o=add('S',{...R,ordered_by:'系統'}); r=await ed(o,{type:'預購'}); ok(r.ok&&Ln(o).arrival_status==='已到貨'&&Ln(o).ordered_status==='已叫貨','舊品項維持已到貨=只改型態 '+(r.error||''));
Object.assign(Ln(o),{sale_type:'現貨'}); const r0=rd(); r=await ed(o,{type:'預購',arr:'待到貨'}); ok(r.ok&&Ln(o).ordered_status===''&&rd()===r0+1,'舊品項改預購+待到貨 '+(r.error||rd()));
await call('adminSaveProduct', tk, { name:'現貨包', price:500, stock:2, type:'現貨', tiers:'', cats:['美妝'], on:true, vendor:'酷柏', cost:300, taxIncl:true, source:'', newBrand:'LLOYD', specs:[] });
const Q=DB['商品'].find(p=>p.name==='現貨包'); let q=add('S',{...R,ordered_by:'系統',product_id:Q.id,spec:'',cost:300}); r=await ed(q,{type:'預購',arr:'待到貨',spec:''}); ok(r.ok&&Number(DB['商品'].find(p=>p.id===Q.id).stock)===3&&Ln(q).ordered_status==='','現貨型態商品改預購 '+(r.error||''));
process.exit(fails?1:0);
