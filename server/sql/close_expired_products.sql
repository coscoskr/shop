-- 關團時間到(每分鐘由 pg_cron 呼叫):
--  ・預購商品還有「預購到貨多出來的現貨」→ 不下架,改成只賣現貨(預購名額 0、清掉關團時間),現貨可以一直賣到賣完
--  ・其他 → 自動下架
CREATE OR REPLACE FUNCTION public.close_expired_products()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r record;
begin
  for r in
    with rdy as materialized (select substr(key, 4) pid, value from public.settings where key ~ '^現貨 P[0-9]+$' and value ~ '^\s*\{'),
    rq as (select distinct rd.pid from rdy rd, jsonb_each(rd.value::jsonb) e,
             jsonb_array_elements(case when jsonb_typeof(e.value) = 'array' then e.value else '[]'::jsonb end) x
           where jsonb_typeof(x) = 'array' and coalesce((x->>0)::numeric, 0) > 0),
    due as (
      select p.id from public.products p join rq on rq.pid = p.id
      where p.on_sale = 'Y' and p.sale_type <> '現貨' and p.close_date ~ '^\d{4}-\d{2}-\d{2}( \d{1,2}:\d{2})?$'
        and (case when p.close_date ~ ' ' then p.close_date || ':00' else p.close_date || ' 14:00:00' end)::timestamp at time zone 'Asia/Taipei' <= now()
    )
    update public.products p set stock = 0, close_date = '', specs = regexp_replace(coalesce(p.specs, ''), '=[0-9]+', '', 'g')
    from due where p.id = due.id
    returning p.id, p.name
  loop
    insert into public.audit_log(at, account, action, target, detail)
    values (to_char(now() at time zone 'Asia/Taipei', 'YYYY-MM-DD HH24:MI:SS'), '系統', '關團(現貨繼續賣)', r.id || ' ' || r.name,
            '關團時間到:預購停止(預購名額 0),還有現貨,繼續上架只賣現貨');
  end loop;
  for r in
    update public.products set on_sale = 'N'
    where on_sale = 'Y' and close_date ~ '^\d{4}-\d{2}-\d{2}( \d{1,2}:\d{2})?$'
      and (case when close_date ~ ' ' then close_date || ':00' else close_date || ' 14:00:00' end)::timestamp at time zone 'Asia/Taipei' <= now()
    returning id, name, close_date
  loop
    insert into public.audit_log(at, account, action, target, detail)
    values (to_char(now() at time zone 'Asia/Taipei', 'YYYY-MM-DD HH24:MI:SS'), '系統', '關團自動下架', r.id || ' ' || r.name,
            '關團時間 ' || case when r.close_date ~ ' ' then r.close_date else r.close_date || ' 14:00' end);
  end loop;
end $function$;
