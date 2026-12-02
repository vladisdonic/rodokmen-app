# Migrácie

`db/schema.sql` je východisková schéma, migrácie sa púšťajú po nej v poradí čísiel.
Spúšťajú sa cez priame (unpooled) pripojenie, napr.:

```bash
neon psql <vetva> -- -v ON_ERROR_STOP=1 -f db/migrations/001_normalize_dates.sql
```

Hotové migrácie sa spätne neupravujú – zmena = nový súbor.

## `live_people`

Aplikácia číta osoby cez pohľad `live_people` (bez zmazaných, `deleted_at is null`), priamo do `people`
len zapisuje. Pohľad je `select *`, ktorý sa rozvinie pri vytvorení – migrácia, ktorá pridá stĺpec do
`people`, musí na konci zopakovať `create or replace view live_people as select * from people where deleted_at is null;`.
Výnimky na priame čítanie `people` stráži `src/lib/live-people.test.ts`.
