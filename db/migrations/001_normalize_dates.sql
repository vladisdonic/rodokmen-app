-- Dátumy z Excelu prišli čiastočne ako sériové čísla (13317 = 16. 6. 1936, základ 1899-12-30)
-- a v rôznych zápisoch (09.08.1975). Zjednotí ich na „D. M. RRRR“, roky a text („zomrel“) nechá.
begin;

create function pg_temp.normalize_date_text(value text)
returns text
language sql
immutable
as $$
  select case
    when trim(value) ~ '^\d{5}$' or (trim(value) ~ '^\d{4}$' and trim(value)::int > 2100)
      then to_char(date '1899-12-30' + trim(value)::int, 'FMDD. FMMM. YYYY')
    when trim(value) ~ '^\d{1,2}\.\s*\d{1,2}\.\s*\d{4}$'
      then to_char(to_date(regexp_replace(trim(value), '\s', '', 'g'), 'DD.MM.YYYY'), 'FMDD. FMMM. YYYY')
    else nullif(trim(value), '')
  end
$$;

update people
set birth_text = pg_temp.normalize_date_text(birth_text)
where birth_text is distinct from pg_temp.normalize_date_text(birth_text);

update people
set death_text = pg_temp.normalize_date_text(death_text)
where death_text is distinct from pg_temp.normalize_date_text(death_text);

update partnerships
set wedding_text = pg_temp.normalize_date_text(wedding_text)
where wedding_text is distinct from pg_temp.normalize_date_text(wedding_text);

commit;
