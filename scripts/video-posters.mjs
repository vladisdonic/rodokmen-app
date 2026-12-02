// Postery k videám bez náhľadu (importované z Drive pred nahrávaním s posterom).
// Bez posteru by galéria musela video načítať, aby ukázala záber – a to je prenos dát z Neonu.
//
//   npx neon-env run --branch main -- node scripts/video-posters.mjs [--out <priečinok>]   – suchý beh, postery len uloží lokálne
//   npx neon-env run --branch main -- node scripts/video-posters.mjs --apply               – zapíše do bucketu a DB produkcie
//
// Z úložiska číta len začiatok videa (index moov + ~2 s záznamu, pár MB), nie celý súbor – videá majú
// moov na začiatku (faststart). Drive nejde: priečinok už nie je zdieľaný verejne. Potrebuje ffmpeg v PATH.
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import pg from "pg";
import sharp from "sharp";
import { GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

const run = promisify(execFile);
const root = path.resolve(import.meta.dirname, "..");
const apply = process.argv.includes("--apply");
const outIndex = process.argv.indexOf("--out");
const outDir = outIndex > 0 ? process.argv[outIndex + 1] : null;

// Premenné z prostredia (napr. `npx neon-env run -- node scripts/video-posters.mjs`), inak z .env.local.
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

const endpoint = new URL(env.DATABASE_URL_UNPOOLED).hostname.split(".")[0];
console.log(
  `Cieľ: Neon branch ${env.NEON_BRANCH || "neznáma"} (${endpoint})${env.NEON_BRANCH === "main" ? " – produkcia" : ""}, ${apply ? "zápis" : "suchý beh"}`,
);

// Rovnaké ako src/lib: posterTime() pri videu dlhšom ako 10 s, POSTER_SIDE, makePoster() a thumbKey().
const POSTER_AT_SECONDS = 1;
const POSTER_SIDE = 960;
const thumbKey = (id) => `thumbs/${id}.webp`;

const s3 = new S3Client({
  region: env.AWS_REGION,
  endpoint: env.AWS_ENDPOINT_URL_S3,
  forcePathStyle: true,
  credentials: { accessKeyId: env.AWS_ACCESS_KEY_ID, secretAccessKey: env.AWS_SECRET_ACCESS_KEY },
});

const MB = 1024 * 1024;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "video-posters-"));

/** Prvých `bytes` bajtov objektu do dočasného súboru. */
async function head(key, bytes) {
  const object = await s3.send(new GetObjectCommand({ Bucket: "media", Key: key, Range: `bytes=0-${bytes - 1}` }));
  const file = path.join(tmp, path.basename(key));
  fs.writeFileSync(file, Buffer.from(await object.Body.transformToByteArray()));
  return { file, total: Number(object.ContentRange?.split("/")[1]) };
}

async function frame(key) {
  // Najprv 1 MB na index, z neho bitrate a koľko treba na snímku v POSTER_AT_SECONDS (+1 s rezerva).
  let { file, total } = await head(key, MB);
  const { stdout: probe } = await run("ffprobe", ["-v", "error", "-show_entries", "format=bit_rate", "-of", "csv=p=0", file]);
  const bitRate = Number(probe.trim());
  if (!bitRate) throw new Error("ffprobe nezistil bitrate (moov nie je na začiatku?)");
  const needed = Math.min(total, MB + Math.ceil((bitRate / 8) * (POSTER_AT_SECONDS + 1)));
  if (needed > MB) ({ file } = await head(key, needed));
  const { stdout } = await run(
    "ffmpeg",
    ["-v", "error", "-ss", String(POSTER_AT_SECONDS), "-i", file, "-frames:v", "1", "-f", "image2", "-c:v", "png", "pipe:1"],
    { encoding: "buffer", maxBuffer: 64 * MB },
  );
  if (!stdout.length) throw new Error("ffmpeg nevrátil snímku");
  return { png: stdout, readBytes: needed > MB ? MB + needed : MB };
}

const poster = (png) =>
  sharp(png).resize({ width: POSTER_SIDE, height: POSTER_SIDE, fit: "inside", withoutEnlargement: true }).webp({ quality: 76 }).toBuffer();

const client = new pg.Client({ connectionString: env.DATABASE_URL_UNPOOLED });
await client.connect();

const { rows } = await client.query(
  "select id, title, storage_key from media where kind = 'video' and thumb_key is null order by title",
);
console.log(`Videá bez posteru: ${rows.length}`);

if (outDir) fs.mkdirSync(outDir, { recursive: true });
let failed = 0;
let readTotal = 0;

for (const row of rows) {
  try {
    const { png, readBytes } = await frame(row.storage_key);
    const body = await poster(png);
    const key = thumbKey(row.id);
    readTotal += readBytes;
    console.log(JSON.stringify({ action: apply ? "write" : "plan", video: row.title, key, kb: Math.round(body.length / 1024), readMB: +(readBytes / MB).toFixed(1) }));
    if (outDir) fs.writeFileSync(path.join(outDir, `${row.id}.webp`), body);
    if (!apply) continue;

    await s3.send(
      new PutObjectCommand({ Bucket: "media", Key: key, Body: body, ContentType: "image/webp", CacheControl: "private, max-age=31536000" }),
    );
    // Len ak náhľad medzitým nikto nenastavil (napr. ručne v aplikácii).
    await client.query("update media set thumb_key = $2 where id = $1 and thumb_key is null", [row.id, key]);
  } catch (error) {
    failed += 1;
    console.error(`${row.title}: ${error.message}`);
  }
}

await client.end();
fs.rmSync(tmp, { recursive: true, force: true });
console.log(`Prečítané z úložiska: ${(readTotal / MB).toFixed(1)} MB`);
if (failed) process.exitCode = 1;
