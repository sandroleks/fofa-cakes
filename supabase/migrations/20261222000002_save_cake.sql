-- Saves a cake and its recipe together, or not at all.
-- p_expected_version is the version the app loaded, or null for a new cake.
create function public.save_cake(p_cake jsonb, p_expected_version integer default null)
returns integer
language plpgsql security invoker set search_path = ''
as $$
declare
  v_id uuid := (p_cake ->> 'id')::uuid;
  v_version integer;
begin
  -- Checked before anything is written: the recipe is replaced below, so a
  -- payload without one would wipe it.
  if jsonb_typeof(p_cake -> 'lines') is distinct from 'array' then
    raise exception 'invalid_cake' using errcode = '22023';
  end if;

  if p_expected_version is null then
    insert into public.cakes (
      id, name, type, tin_cm, description, weight_label, on_menu,
      box, energy, delivery, labour_hours, markup, my_price, position
    )
    select v_id, c.name, c.type, c.tin_cm, c.description, c.weight_label, c.on_menu,
           c.box, c.energy, c.delivery, c.labour_hours, c.markup, c.my_price,
           (select coalesce(max(k.position), 0) + 1 from public.cakes k)
    from jsonb_populate_record(null::public.cakes, p_cake) c
    on conflict (id) do nothing
    returning version into v_version;
  else
    update public.cakes k
    set name = c.name, type = c.type, tin_cm = c.tin_cm, description = c.description,
        weight_label = c.weight_label, on_menu = c.on_menu, box = c.box, energy = c.energy,
        delivery = c.delivery, labour_hours = c.labour_hours, markup = c.markup, my_price = c.my_price
    from jsonb_populate_record(null::public.cakes, p_cake) c
    where k.id = v_id and k.version = p_expected_version and k.deleted_at is null
    returning k.version into v_version;
  end if;

  if v_version is null then
    raise exception 'cake_changed' using errcode = 'PT409';
  end if;

  delete from public.cake_ingredients where cake_id = v_id;
  insert into public.cake_ingredients (cake_id, ingredient_id, amount, unit, position)
  select v_id, (l.value ->> 'ingredient_id')::uuid, (l.value ->> 'amount')::numeric,
         (l.value ->> 'unit')::public.unit, l.ordinality
  from jsonb_array_elements(p_cake -> 'lines') with ordinality l;

  return v_version;
end;
$$;
grant execute on function public.save_cake(jsonb, integer) to authenticated;
