-- Úpravy od rodiny: história zmien s možnosťou vrátiť a údaje pre galériu a dokumenty.
begin;

alter table media
  add column if not exists folder text,
  add column if not exists place text,
  add column if not exists doc_type text check (doc_type in ('birth', 'marriage', 'death', 'letter', 'other')),
  add column if not exists transcript text,
  add column if not exists content_type text,
  add column if not exists thumb_key text,
  add column if not exists created_by uuid references people (id) on delete set null;

update media set content_type = 'video/mp4' where kind = 'video' and content_type is null;
update media set content_type = 'image/jpeg' where kind = 'photo' and content_type is null;

create table if not exists changes (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  -- Kto sa pozeral (cookie rodokmen_ja) – podpis na dôveru, nie overenie.
  author_person_id uuid references people (id) on delete set null,
  entity text not null check (entity in ('person', 'partnership', 'media', 'media_people')),
  entity_id text not null,
  action text not null check (action in ('create', 'update', 'delete')),
  before jsonb,
  after jsonb,
  reverts_id bigint references changes (id),
  reverted_at timestamptz
);

create index if not exists changes_at_idx on changes (at desc);
create index if not exists changes_entity_idx on changes (entity, entity_id, at desc);

commit;
