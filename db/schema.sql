-- Rodokmeň Novákovci.
-- Zdroj pravdy je hárok Osoby. Dopočítané stĺpce (dožil sa, mená rodičov,
-- vzťah k osobe) sa neukladajú. Dátumy ostávajú text.

create table if not exists people (
  id uuid primary key default gen_random_uuid(),
  legacy_id integer not null unique,
  title text,
  given_name text not null default '',
  surname text not null default '',
  birth_surname text,
  gender text check (gender in ('M', 'Ž')),
  birth_text text,
  birth_place text,
  residence text,
  occupation text,
  phone text,
  email text,
  death_text text,
  death_place text,
  burial_place text,
  notes text,
  father_id uuid references people (id) on delete set null,
  mother_id uuid references people (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (father_id is distinct from id),
  check (mother_id is distinct from id)
);

create index if not exists people_father_id_idx on people (father_id);
create index if not exists people_mother_id_idx on people (mother_id);

create table if not exists partnerships (
  id uuid primary key default gen_random_uuid(),
  person_a_id uuid not null references people (id) on delete cascade,
  person_b_id uuid not null references people (id) on delete cascade,
  wedding_text text,
  wedding_place text,
  created_at timestamptz not null default now(),
  check (person_a_id <> person_b_id)
);

create unique index if not exists partnerships_pair_uidx
  on partnerships (least(person_a_id, person_b_id), greatest(person_a_id, person_b_id));

create index if not exists partnerships_person_b_id_idx on partnerships (person_b_id);

create table if not exists media (
  id uuid primary key default gen_random_uuid(),
  person_id uuid references people (id) on delete set null,
  kind text not null check (kind in ('photo', 'document', 'video')),
  title text not null,
  storage_key text not null,
  drive_file_id text,
  year integer,
  created_at timestamptz not null default now()
);

create index if not exists media_person_id_idx on media (person_id);
create index if not exists media_kind_idx on media (kind);
create unique index if not exists media_drive_file_id_uidx
  on media (drive_file_id) where drive_file_id is not null;

-- Spoločná fotka môže patriť viacerým ľuďom. person_id ostáva hlavná osoba.
create table if not exists media_people (
  media_id uuid not null references media (id) on delete cascade,
  person_id uuid not null references people (id) on delete cascade,
  primary key (media_id, person_id)
);

create or replace function set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists people_set_updated_at on people;
create trigger people_set_updated_at
before update on people
for each row execute function set_updated_at();
