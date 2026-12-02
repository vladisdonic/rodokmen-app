-- Upraviteľné textové stránky (návod pre rodinu). Obsah je Tiptap JSON, úpravy idú do histórie zmien.
begin;

create table if not exists pages (
  -- Slug z URL, napr. „navod“.
  id text primary key check (id ~ '^[a-z0-9-]{1,60}$'),
  title text not null,
  body jsonb not null
);

alter table changes drop constraint if exists changes_entity_check;
alter table changes
  add constraint changes_entity_check check (entity in ('person', 'partnership', 'media', 'media_people', 'page'));

insert into pages (id, title, body) values (
  'navod',
  'Návod',
  '{"type": "doc", "content": [
    {"type": "paragraph", "content": [{"type": "text", "text": "Rodokmeň dopĺňame spolu. Tu je pár rád, ako na to."}]},
    {"type": "heading", "attrs": {"level": 2}, "content": [{"type": "text", "text": "Ako doplniť údaje"}]},
    {"type": "bulletList", "content": [
      {"type": "listItem", "content": [{"type": "paragraph", "content": [{"type": "text", "text": "Otvorte profil osoby a kliknite na „Doplniť údaje“."}]}]},
      {"type": "listItem", "content": [{"type": "paragraph", "content": [{"type": "text", "text": "Dátumy píšte ako 16. 6. 1936, alebo len rok, ak presný dátum nepoznáme."}]}]},
      {"type": "listItem", "content": [{"type": "paragraph", "content": [{"type": "text", "text": "Každá zmena sa zapíše do histórie zmien a dá sa vrátiť."}]}]}
    ]},
    {"type": "heading", "attrs": {"level": 2}, "content": [{"type": "text", "text": "Ako upraviť tento návod"}]},
    {"type": "paragraph", "content": [{"type": "text", "text": "Kliknite na „Upraviť“ hore na stránke, zmeňte text a uložte."}]}
  ]}'
) on conflict (id) do nothing;

commit;
