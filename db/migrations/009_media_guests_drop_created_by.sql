-- Autora označenia človeka mimo rodokmeňa nesie história zmien (changes.author_person_id).
-- Stĺpec created_by bol sledovaný v histórii, takže vrátenie odobratia by ho vkladalo späť a
-- zlyhalo by na cudzom kľúči, ak autor medzitým z rodokmeňa zmizol.
begin;

alter table media_guests drop column if exists created_by;

commit;
