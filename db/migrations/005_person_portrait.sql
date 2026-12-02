-- Ilustračný obrázok osoby: jedna z fotiek, na ktorých je označená. Bez výberu sa berie prvá fotka.
begin;

alter table people
  add column if not exists portrait_media_id uuid references media (id) on delete set null;

commit;
