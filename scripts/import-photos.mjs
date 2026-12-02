// Import fotiek, videí a dokumentov z Drive k osobám podľa scripts/drive-folders.json (vzor: scripts/drive-folders.example.json).
// Priečinok je zdieľaný „ktokoľvek s odkazom“, takže skript ho prejde a stiahne sám, bez API kľúča.
//
//   npx neon-env run --branch main -- node scripts/import-photos.mjs           – suchý beh, len vypíše plán
//   npx neon-env run --branch main -- node scripts/import-photos.mjs --apply   – zapíše do bucketu a DB produkcie
//
// Opakované spustenie je bezpečné: existujúce záznamy (podľa drive_file_id) len zosúladí
// s mapovaním osôb a priečinkov a fotky nad limit znovu zmenší.
import fs from "node:fs";
import path from "node:path";
import pg from "pg";
import sharp from "sharp";
import { DeleteObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

const root = path.resolve(import.meta.dirname, "..");
const apply = process.argv.includes("--apply");

// Premenné z prostredia (napr. `npx neon-env run -- node scripts/import-photos.mjs`), inak z .env.local.
const env =
  process.env.DATABASE_URL_UNPOOLED && process.env.AWS_ACCESS_KEY_ID
    ? process.env
    : Object.fromEntries(
        fs
          .readFileSync(path.join(root, ".env.local"), "utf8")
          .split("\n")
          .filter((line) => line && !line.startsWith("#") && line.includes("="))
          .map((line) => {
            const index = line.indexOf("=");
            return [line.slice(0, index), line.slice(index + 1).replace(/^"|"$/g, "")];
          }),
      );

// Produkcia je Neon branch „main“; .env.local môže ukazovať na dev branch, preto cieľ vypíšeme vždy.
const endpoint = new URL(env.DATABASE_URL_UNPOOLED).hostname.split(".")[0];
console.log(
  `Cieľ: Neon branch ${env.NEON_BRANCH || "neznáma"} (${endpoint})${env.NEON_BRANCH === "main" ? " – produkcia" : ""}, ${apply ? "zápis" : "suchý beh"}`,
);

const config = JSON.parse(fs.readFileSync(path.join(root, "scripts/drive-folders.json (vzor: scripts/drive-folders.example.json)"), "utf8"));

// Rovnaké pravidlá ako src/lib/images.ts (limity v src/lib/media-limits.ts): fotka najviac 600 KB.
const PHOTO_MAX_BYTES = 600 * 1024;

async function fitJpeg(input) {
  for (const side of [2000, 1800, 1600, 1400, 1200, 1000, 800]) {
    for (const quality of [84, 78, 72]) {
      const output = await sharp(input)
        .rotate()
        .resize({ width: side, height: side, fit: "inside", withoutEnlargement: true })
        .jpeg({ quality, mozjpeg: true })
        .toBuffer();
      if (output.length <= PHOTO_MAX_BYTES) return output;
    }
  }
  throw new Error("Fotku sa nepodarilo zmenšiť pod 600 KB");
}

// --- Drive ---

const decode = (text) =>
  text.replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">");

async function fetchOk(url) {
  for (let attempt = 1; ; attempt += 1) {
    const response = await fetch(url, { redirect: "follow" });
    if (response.ok) return response;
    if (attempt >= 3) throw new Error(`${response.status} pre ${url}`);
    await new Promise((resolve) => setTimeout(resolve, 1000 * attempt));
  }
}

async function listFolder(folderId) {
  const html = await (await fetchOk(`https://drive.google.com/embeddedfolderview?id=${folderId}`)).text();
  return html
    .split('<div class="flip-entry"')
    .slice(1)
    .map((chunk) => ({
      id: chunk.match(/id="entry-([^"]+)"/)[1],
      name: decode(chunk.match(/flip-entry-title">([^<]+)/)[1]),
      isFolder: chunk.includes("/drive/folders/"),
      isGoogleDoc: chunk.includes("docs.google.com/document"),
    }));
}

async function crawl(folderId, parents = []) {
  const files = [];
  for (const entry of await listFolder(folderId)) {
    if (entry.isFolder) files.push(...(await crawl(entry.id, [...parents, entry.name])));
    else files.push({ ...entry, parents });
  }
  return files;
}

async function download(id) {
  const response = await fetchOk(`https://drive.usercontent.google.com/download?id=${id}&export=download&confirm=t`);
  const expected = Number(response.headers.get("content-length"));
  const body = Buffer.from(await response.arrayBuffer());
  if (expected && body.length !== expected) throw new Error(`Neúplné stiahnutie ${id}: ${body.length}/${expected}`);
  if ((response.headers.get("content-type") ?? "").startsWith("text/html")) throw new Error(`Drive vrátil HTML namiesto súboru ${id}`);
  return body;
}

async function exportDoc(id, format) {
  const response = await fetchOk(`https://docs.google.com/document/d/${id}/export?format=${format}`);
  return Buffer.from(await response.arrayBuffer());
}

function classify(file) {
  if (file.isGoogleDoc) return "document";
  const extension = path.extname(file.name).toLowerCase();
  if ([".jpg", ".jpeg", ".png", ".heic", ".webp"].includes(extension)) return "photo";
  if (extension === ".mp4") return "video";
  // DVD zo svadby je v DB už prevedené na mp4 (drive_file_id = VOB), nové VOB sa neimportujú.
  if (extension === ".vob") return "dvd";
  return null;
}

// --- Plán ---

const files = await crawl(config.rootFolderId);
const plan = [];
const unmapped = [];
const unsupported = [];

for (const file of files) {
  const folder = file.parents[0];
  if (!folder) continue; // samotný hárok v koreni
  if (config.ignoreFolders.includes(folder)) continue;
  const legacyIds = config.files[file.id]?.legacyIds ?? config.folders[folder];
  if (!legacyIds) {
    unmapped.push(`${folder}/${file.name}`);
    continue;
  }
  const kind = classify(file);
  if (!kind) {
    unsupported.push(`${file.parents.join("/")}/${file.name}`);
    continue;
  }
  plan.push({ ...file, folder, legacyIds, kind });
}

const s3 = new S3Client({
  region: env.AWS_REGION,
  endpoint: env.AWS_ENDPOINT_URL_S3,
  forcePathStyle: true,
  credentials: { accessKeyId: env.AWS_ACCESS_KEY_ID, secretAccessKey: env.AWS_SECRET_ACCESS_KEY },
});

async function put(key, body, contentType) {
  await s3.send(
    new PutObjectCommand({ Bucket: "media", Key: key, Body: body, ContentType: contentType, CacheControl: "private, max-age=31536000" }),
  );
}

async function storedSize(key) {
  try {
    return (await s3.send(new HeadObjectCommand({ Bucket: "media", Key: key }))).ContentLength ?? null;
  } catch {
    return null;
  }
}

const client = new pg.Client({ connectionString: env.DATABASE_URL_UNPOOLED });
await client.connect();

const people = await client.query("select id, legacy_id from people");
const personByLegacy = new Map(people.rows.map((row) => [row.legacy_id, row.id]));
for (const item of plan) {
  for (const legacyId of item.legacyIds) {
    if (!personByLegacy.has(legacyId)) throw new Error(`Chýba osoba ${legacyId} pre ${item.folder}/${item.name}`);
  }
}

const existingRows = await client.query(
  `select m.id, m.drive_file_id, m.kind, m.storage_key, m.thumb_key, m.folder, p.legacy_id as primary_legacy,
          coalesce((select array_agg(pp.legacy_id order by pp.legacy_id) from media_people mp
                    join people pp on pp.id = mp.person_id where mp.media_id = m.id), '{}') as people
   from media m left join people p on p.id = m.person_id
   where m.drive_file_id is not null`,
);
const existing = new Map(existingRows.rows.map((row) => [row.drive_file_id, row]));

const stats = { created: 0, relinked: 0, reencoded: 0, unchanged: 0 };
const failed = [];

async function setPeople(mediaId, legacyIds) {
  const ids = legacyIds.map((legacyId) => personByLegacy.get(legacyId));
  await client.query("update media set person_id = $2 where id = $1", [mediaId, ids[0]]);
  await client.query("delete from media_people where media_id = $1 and person_id <> all($2::uuid[])", [mediaId, ids]);
  for (const personId of ids) {
    await client.query("insert into media_people (media_id, person_id) values ($1, $2) on conflict do nothing", [mediaId, personId]);
  }
}

for (const item of plan) {
  const label = `${item.folder}/${item.name}`;
  const row = existing.get(item.id);
  try {
    if (row) {
      const wanted = [...item.legacyIds].sort((a, b) => a - b);
      const peopleOk =
        row.primary_legacy === item.legacyIds[0] && JSON.stringify(row.people) === JSON.stringify(wanted);
      const folderOk = row.folder === item.folder;
      const size = row.kind === "photo" ? await storedSize(row.storage_key) : null;
      const tooBig = size !== null && size > PHOTO_MAX_BYTES;

      if (peopleOk && folderOk && !tooBig) {
        stats.unchanged += 1;
        continue;
      }
      console.log(
        JSON.stringify({
          action: "update",
          file: label,
          ...(peopleOk ? {} : { people: `${row.people.join(",")} → ${item.legacyIds.join(",")}` }),
          ...(folderOk ? {} : { folder: `${row.folder} → ${item.folder}` }),
          ...(tooBig ? { size: `${Math.round(size / 1024)} KB → ≤600 KB` } : {}),
        }),
      );
      if (!apply) continue;

      if (tooBig) {
        const image = await fitJpeg(await download(item.id));
        await put(row.storage_key, image, "image/jpeg");
        // Náhľad sa pri ďalšom čítaní vytvorí znovu z novej verzie; starý by v buckete len zavadzal.
        await client.query("update media set thumb_key = null where id = $1", [row.id]);
        if (row.thumb_key) await s3.send(new DeleteObjectCommand({ Bucket: "media", Key: row.thumb_key }));
        stats.reencoded += 1;
      }
      await client.query("begin");
      await client.query("update media set folder = $2 where id = $1", [row.id, item.folder]);
      await setPeople(row.id, item.legacyIds);
      await client.query("commit");
      if (!peopleOk || !folderOk) stats.relinked += 1;
      continue;
    }

    if (item.kind === "dvd") {
      unsupported.push(`${label} (DVD, najprv previesť na mp4)`);
      continue;
    }
    console.log(JSON.stringify({ action: "create", kind: item.kind, file: label, people: item.legacyIds }));
    if (!apply) continue;

    let storageKey;
    let contentType;
    let title = item.name;
    let transcript = null;
    let bytes;
    if (item.kind === "photo") {
      bytes = await fitJpeg(await download(item.id));
      storageKey = `photos/${item.id}.jpg`;
      contentType = "image/jpeg";
    } else if (item.kind === "video") {
      bytes = await download(item.id);
      storageKey = `videos/${item.id}.mp4`;
      contentType = "video/mp4";
    } else {
      bytes = await exportDoc(item.id, "pdf");
      transcript = (await exportDoc(item.id, "txt")).toString("utf8").replace(/^﻿/, "").trim() || null;
      storageKey = `documents/${item.id}.pdf`;
      contentType = "application/pdf";
      title = `Info – ${item.folder.replace(/_/g, " ")}`;
    }
    await put(storageKey, bytes, contentType);

    await client.query("begin");
    const inserted = await client.query(
      `insert into media (person_id, kind, title, storage_key, drive_file_id, folder, content_type, doc_type, transcript)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       returning id`,
      [
        personByLegacy.get(item.legacyIds[0]),
        item.kind,
        title,
        storageKey,
        item.id,
        item.folder,
        contentType,
        item.kind === "document" ? "other" : null,
        transcript,
      ],
    );
    await setPeople(inserted.rows[0].id, item.legacyIds);
    await client.query("commit");
    stats.created += 1;
    console.log(JSON.stringify({ stored: label, bytes: bytes.length }));
  } catch (error) {
    await client.query("rollback").catch(() => {});
    failed.push(`${label}: ${error.message}`);
  }
}

const counts = await client.query("select kind, count(*)::int as count from media group by kind order by kind");
console.log(
  JSON.stringify(
    { mode: apply ? "apply" : "dry-run", drive: plan.length, ...stats, failed, unmapped, unsupported, db: counts.rows },
    null,
    2,
  ),
);
await client.end();
if (failed.length || unmapped.length) process.exitCode = 1;
