-- Moves old Fofa data into the signed-in account in one transaction.
-- Rows whose legacy_id is already there are left alone, so running it twice is safe.
create function public.import_legacy(p_data jsonb)
returns jsonb
language plpgsql security invoker set search_path = ''
as $$
declare
  v_new_cakes uuid[];
  v_ingredients integer;
begin
  -- Checked before anything is written, so a bad file changes nothing.
  if jsonb_typeof(p_data -> 'ingredients') is distinct from 'array'
     or jsonb_typeof(p_data -> 'cakes') is distinct from 'array'
     or exists (
       select 1 from jsonb_array_elements(p_data -> 'cakes') c
       where jsonb_typeof(c -> 'lines') is distinct from 'array'
     ) then
    raise exception 'invalid_import' using errcode = '22023';
  end if;

  insert into public.settings (hourly_rate, box, energy, delivery, markup, menu_title)
  select s.hourly_rate, s.box, s.energy, s.delivery, s.markup, s.menu_title
  from jsonb_populate_record(null::public.settings, p_data -> 'settings') s
  on conflict (user_id) do nothing;

  insert into public.ingredients (legacy_id, name, price, amount, unit, note, checked_on)
  select i.legacy_id, i.name, i.price, i.amount, i.unit, i.note, i.checked_on
  from jsonb_populate_recordset(null::public.ingredients, p_data -> 'ingredients') i
  on conflict (user_id, legacy_id) do nothing;
  get diagnostics v_ingredients = row_count;

  with added as (
    insert into public.cakes (
      legacy_id, name, type, tin_cm, description, weight_label, on_menu,
      box, energy, delivery, labour_hours, markup, my_price, position
    )
    select c.legacy_id, c.name, c.type, c.tin_cm, c.description, c.weight_label, c.on_menu,
           c.box, c.energy, c.delivery, c.labour_hours, c.markup, c.my_price,
           (select coalesce(max(k.position), 0) from public.cakes k) + r.ordinality
    from jsonb_array_elements(p_data -> 'cakes') with ordinality r
    cross join lateral jsonb_populate_record(null::public.cakes, r.value) c
    on conflict (user_id, legacy_id) do nothing
    returning id
  )
  select coalesce(array_agg(id), '{}') into v_new_cakes from added;

  insert into public.cake_ingredients (cake_id, ingredient_id, amount, unit, position)
  select k.id, i.id, (l.value ->> 'amount')::numeric, (l.value ->> 'unit')::public.unit, l.ordinality
  from jsonb_array_elements(p_data -> 'cakes') c
  join public.cakes k on k.legacy_id = c.value ->> 'legacy_id' and k.id = any (v_new_cakes)
  cross join lateral jsonb_array_elements(c.value -> 'lines') with ordinality l
  left join public.ingredients i on i.legacy_id = l.value ->> 'ingredient_legacy_id';

  return jsonb_build_object('cakes', cardinality(v_new_cakes), 'ingredients', v_ingredients);
end;
$$;
grant execute on function public.import_legacy(jsonb) to authenticated;
