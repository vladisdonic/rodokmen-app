-- Zmazanie osoby = skrytie. Väzby (rodičia, deti, partnerstvá, označenia, príbeh) ostávajú v databáze,
-- aplikácia ich pri skrytej osobe ignoruje. Jedno „Vrátiť“ v histórii zmien osobu obnoví aj s nimi.
begin;

alter table people add column if not exists deleted_at timestamptz;
alter table people add column if not exists deleted_reason text;

commit;
