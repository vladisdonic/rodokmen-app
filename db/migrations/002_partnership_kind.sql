-- Rozlíšenie manželstva a partnerstva bez sobáša („partnerka syna“ v hárku Osoby).
begin;

alter table partnerships
  add column if not exists kind text not null default 'marriage'
  check (kind in ('marriage', 'partner'));

-- V hárku je partnerstvo bez sobáša zapísané v poznámke („Partnerka Martina (ID 64)“).
update partnerships pa
set kind = 'partner'
from people p
where p.id in (pa.person_a_id, pa.person_b_id)
  and p.notes ~* '^partner(ka)?\M'
  and pa.wedding_text is null;

commit;
