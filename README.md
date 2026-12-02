# Rodokmeň

> **English:** A private family-history web app: family tree with kinship calculation (“who is this person to me”), migration map and timeline, person profiles with stories, and a photo/video/document gallery with face tagging (MediaPipe). Next.js + Neon Postgres + S3-compatible storage. No real family data is included. Docs below are in Slovak; MIT licensed.


Súkromná webová aplikácia pre rodinu: rodokmeň, súhvezdie rodov, časová os, galéria fotiek, videí a dokumentov s označovaním osôb na fotkách. Je postavená na Next.js (App Router), Postgrese od Neonu a S3 kompatibilnom úložisku médií.

Ukážkové mená v testoch sú vymyslené. Dáta rodiny do repozitára nepatria, drží ich databáza a úložisko.

## Funkcie

- Strom rodiny s pozíciou „ako vidíte rodinu vy“, vyhľadávanie a výpočet príbuzenstva (otec, teta, bratranec…)
- Súhvezdie rodov s mapou sťahovania a časovou osou udalostí
- Karta osoby: životopis, partnerstvá, príbehy, fotky, dokumenty, zmeny v histórii s možnosťou vrátenia
- Galéria fotiek a videí, nahrávanie cez podpísané URL, náhľady, označovanie tvárí na fotkách (MediaPipe)
- Základná ochrana celej aplikácie HTTP Basic Auth

## Požiadavky

- Node 20+ a npm
- Neon (alebo iný Postgres) a S3 kompatibilné úložisko s bucketom `media`

## Spustenie

```bash
cp .env.example .env.local     # doplň hodnoty
npm ci
# schéma a migrácie (unpooled pripojenie):
psql "$DATABASE_URL_UNPOOLED" -v ON_ERROR_STOP=1 -f db/schema.sql
for f in db/migrations/*.sql; do psql "$DATABASE_URL_UNPOOLED" -v ON_ERROR_STOP=1 -f "$f"; done
npm run dev                    # http://localhost:3000
```

Premenné prostredia sú popísané v `.env.example`.

## Import vlastných dát

Skripty v `scripts/` načítajú rodinu z exportu hárku Osoby (`data/osoby.csv`, mimo gitu) a fotky z priečinkov na Drive podľa mapovania (vzor: `scripts/drive-folders.example.json`). Osobné dáta ostávajú len u teba a `data/` je v `.gitignore`.

Niektoré testy (`tree-layout`, `kinship`, `constellation-layout`) bežia nad `data/osoby.csv` a bez neho sa preskočia.

## Kontroly

```bash
npm run lint
npm test
npx next typegen && npx tsc --noEmit
```

## Licencia

[MIT](LICENSE) © 2026 vladisdonic
