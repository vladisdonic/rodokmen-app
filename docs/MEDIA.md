# Fotky, videá a dokumenty – úložisko

Súbory sú v Neon object storage (S3 API), súkromný bucket `media`. Každá Neon vetva má vlastné
úložisko (endpoint `<branch-id>.storage…neon.tech`), takže dev vetva nezapisuje do produkcie.
Formáty a limity sú v `src/lib/media-limits.ts` (jediné miesto, kontroluje ich prehliadač aj server).

## Kľúče v buckete

| Prefix | Čo tam je | Kto zapisuje |
|---|---|---|
| `photos/<id>.jpg` | fotka na web: JPEG ≤ 2000 px, ~600 KB, bez EXIF/GPS | server action `uploadMedia`, `scripts/import-photos.mjs` |
| `documents/<id>.pdf\|jpg` | dokument (PDF bez zmeny, sken ako fotka) | `uploadMedia` |
| `videos/<id>.mp4\|mov\|webm` | overené video | `finishVideoUpload` (kópia z `uploads/`) |
| `thumbs/<id>.webp` | náhľad fotky (640 px) alebo poster videa (960 px) | upload; staršie fotky `/api/media/<id>?v=thumb` pri prvom čítaní |
| `thumbs/<id>.jpg` | staršie náhľady (480 px JPEG) | pôvodná verzia route |
| `uploads/<id>.*` | **nedokončené** nahrávanie videa | prehliadač cez podpísanú URL |

Kľúče sa neprepisujú (nový súbor = nový kľúč). Zmazanie záznamu súbory v buckete nechá – zmena sa dá vrátiť
v histórii.

## Nahrávanie videa

Video (až 500 MB) sa cez Vercel funkciu nezmestí (limit 4,5 MB na požiadavku), ide priamo do úložiska:

1. `requestVideoUpload` overí formát, veľkosť a polia formulára a vráti podpísanú `PUT` URL na
   `uploads/<id>.<ext>` (platí 5 min, v podpise je `Content-Type` a presný `Content-Length`) a podpísaný
   lístok (id, typ, veľkosť, platnosť 6 h; kľúč je odvodený z `AWS_SECRET_ACCESS_KEY`).
2. Prehliadač nahrá súbor (`XMLHttpRequest` kvôli priebehu) a zo snímky urobí poster.
3. `finishVideoUpload` prijme len platný lístok, odmietne id, ku ktorému už záznam je, overí objekt
   (`HeadObject`: typ a presná veľkosť), skopíruje ho na `videos/<id>.<ext>`, dočasný zmaže, uloží poster
   a zapíše záznam.

Prehrávanie: `/api/media/<id>` pri videu presmeruje (302) na podpísanú `GET` URL (1 h), Range a sťahovanie
vybaví priamo úložisko.

`uploads/` obsahuje len nahrávania, ktoré prehliadač nedokončil (zatvorený dialóg po nahratí, výpadok).
Objekty staršie ako deň sa dajú bezpečne zmazať – nikto na ne neodkazuje.

## CORS bucketu (potrebné pre nahrávanie videa)

Prehliadač posiela `PUT` priamo na doménu úložiska, preto bucket musí povoliť:

- **metóda** `PUT`, **hlavička** `Content-Type`,
- **origin** všetkých adries aplikácie: produkčná doména, Vercel preview (`https://*.vercel.app`) a lokálny
  vývoj (`http://localhost:3000`, prípadne iný port).

Dnes Neon odpovedá `access-control-allow-origin: *` (overené 6. 11. 2026 na vetve `main`). Ak sa CORS zúži,
treba doplniť aj vlastnú doménu a preview. Kontrola (nič nezapisuje):

```bash
curl -s -o /dev/null -D - -X OPTIONS "$AWS_ENDPOINT_URL_S3/media/uploads/test.mp4" \
  -H "Origin: https://rodokmen.example" -H "Access-Control-Request-Method: PUT" \
  -H "Access-Control-Request-Headers: content-type" | grep -i access-control
```

Podpísaná URL nesmie obsahovať `x-amz-checksum-*` (S3 klient má `requestChecksumCalculation: "WHEN_REQUIRED"`),
inak by úložisko podľa S3 pravidiel odmietlo skutočné telo.

## Overovanie na dev vetve

`.env.local` ukazuje na **produkčnú** vetvu `main`. Na skúšanie nahrávania použi vlastnú vetvu:

```bash
npx neon branches create --name dev-<téma> --parent main --expires-at <dátum>
npx neon-env run --branch dev-<téma> -- npx next dev
```
