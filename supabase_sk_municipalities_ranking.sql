-- Slovenské obce (zenvoria.sk): oprava vyhledávání obcí.
-- 1) Bratislava a Košice jsou v registru jen po městských částech (Bratislava-Petržalka, Košice-Juh…),
--    celé město chybělo → doplněno jako samostatné položky (střed města, kód obce ŠÚ SR).
-- 2) Řazení: hledaný text se porovnával s „název + okres“, takže pro „Nitra“ měly stejné skóre všechny
--    vesnice okresu Nitra a samotné město se nemuselo vůbec objevit. Nově má přednost shoda názvu obce
--    (přesná → začátek → podobnost), teprve pak podobnost s okresem.
insert into public.zenvoria_municipalities_sk (municipality_code, municipality, district, postal_code, lat, lng, search, search_unaccent)
values
  (582000, 'Bratislava', 'Bratislava', '81101', 48.1486, 17.1077, 'bratislava bratislava', 'bratislava bratislava'),
  (598186, 'Košice', 'Košice', '04001', 48.7164, 21.2611, 'košice košice', 'kosice kosice')
on conflict (municipality_code) do nothing;

create or replace function public.search_municipalities_ranked_sk(q text, lim integer default 8)
 returns table(municipality_code integer, municipality text, district text, postal_code text, lat double precision, lng double precision, label text)
 language plpgsql
 stable
as $function$
declare
  digits text := regexp_replace(trim(q), '\s', '', 'g');
  qu text := public.zv_unaccent(lower(trim(q)));
begin
  perform set_config('pg_trgm.word_similarity_threshold', '0.3', true);
  if digits ~ '^[0-9]{2,5}$' then
    return query
      select m.municipality_code, m.municipality, m.district, m.postal_code, m.lat, m.lng,
        m.municipality || case when m.postal_code is not null then ', ' || left(m.postal_code,3) || ' ' || right(m.postal_code,2) else '' end as label
      from public.zenvoria_municipalities_sk m
      where m.postal_code like (digits || '%')
      order by m.postal_code, m.municipality
      limit greatest(1, least(lim, 20));
  else
    return query
      select m.municipality_code, m.municipality, m.district, m.postal_code, m.lat, m.lng,
        m.municipality || case when m.postal_code is not null then ', ' || left(m.postal_code,3) || ' ' || right(m.postal_code,2) else '' end as label
      from public.zenvoria_municipalities_sk m
      where qu <% m.search_unaccent
      order by (public.zv_unaccent(lower(m.municipality)) = qu) desc,
               (public.zv_unaccent(lower(m.municipality)) like qu || '%') desc,
               word_similarity(qu, public.zv_unaccent(lower(m.municipality))) desc,
               word_similarity(qu, m.search_unaccent) desc,
               length(m.municipality), m.municipality
      limit greatest(1, least(lim, 20));
  end if;
end;
$function$;
