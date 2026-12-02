-- Osoby, ktoré nie sú zmazané (skryté). Všetky čítania v aplikácii idú cez tento pohľad, aby
-- nový dotaz nemohol zabudnúť na `deleted_at is null`. Zápisy, história a zámky idú do `people`.
--
-- Pozor: `select *` sa rozvinie pri vytvorení pohľadu. Nový stĺpec v `people` sa sem dostane až po
-- `create or replace view live_people as …` v tej istej migrácii.
begin;

create or replace view live_people as
  select * from people where deleted_at is null;

commit;
