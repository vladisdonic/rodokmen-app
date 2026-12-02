-- Príbeh osoby je textová stránka (slug „osoba-<uuid>“) naviazaná na osobu. Vzniká až pri prvom uložení.
begin;

alter table pages add column if not exists person_id uuid unique references people (id) on delete cascade;

commit;
