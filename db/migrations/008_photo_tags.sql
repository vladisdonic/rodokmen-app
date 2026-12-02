-- Označenie osôb priamo na fotke: rámček okolo tváre (podiel šírky/výšky obrázka, 0–1)
-- a ľudia mimo rodokmeňa s poznámkou. Poloha je celá alebo žiadna (num_nonnulls – pri
-- čiastočnej polohe by porovnania s null dali null a check by prešiel).
begin;

alter table media_people
  add column if not exists x real,
  add column if not exists y real,
  add column if not exists w real,
  add column if not exists h real;

alter table media_people drop constraint if exists media_people_box_check;
alter table media_people add constraint media_people_box_check check (
  num_nonnulls(x, y, w, h) = 0
  or (num_nonnulls(x, y, w, h) = 4 and x >= 0 and y >= 0 and w > 0 and h > 0 and x + w <= 1.0001 and y + h <= 1.0001)
);

create table if not exists media_guests (
  id uuid primary key default gen_random_uuid(),
  media_id uuid not null references media (id) on delete cascade,
  label text not null check (length(label) between 1 and 120),
  x real,
  y real,
  w real,
  h real,
  created_by uuid references people (id) on delete set null,
  created_at timestamptz not null default now()
);

alter table media_guests drop constraint if exists media_guests_box_check;
alter table media_guests add constraint media_guests_box_check check (
  num_nonnulls(x, y, w, h) = 0
  or (num_nonnulls(x, y, w, h) = 4 and x >= 0 and y >= 0 and w > 0 and h > 0 and x + w <= 1.0001 and y + h <= 1.0001)
);

create index if not exists media_guests_media_id_idx on media_guests (media_id);

alter table changes drop constraint if exists changes_entity_check;
alter table changes
  add constraint changes_entity_check check (entity in ('person', 'partnership', 'media', 'media_people', 'media_guest', 'page'));

commit;
