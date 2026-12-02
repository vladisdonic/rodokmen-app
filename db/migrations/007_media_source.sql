-- Zdroj fotografie: voľný text (napr. „album babky Márie“, „archív obce“ alebo odkaz).
begin;

alter table media add column if not exists source text;

commit;
