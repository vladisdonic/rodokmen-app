import "server-only";
import { CopyObjectCommand, DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

/** Neon object storage, súkromný bucket. Prístup cez /api/media alebo krátko platné podpísané URL. */
export const BUCKET = "media";

const globalForS3 = globalThis as unknown as { rodokmenS3?: S3Client };

// Prihlasovacie údaje, endpoint a región berie SDK z AWS_* premenných; Neon vyžaduje path-style.
// Checksum len keď ho operácia vyžaduje: inak presigner pridá do URL CRC32 prázdneho tela
// (pri podpise telo nepozná) a úložisko podľa S3 pravidiel odmietne skutočný súbor (BadDigest).
export const s3 = (globalForS3.rodokmenS3 ??= new S3Client({ forcePathStyle: true, requestChecksumCalculation: "WHEN_REQUIRED" }));

export async function getObject(key: string, range?: string) {
  return s3.send(new GetObjectCommand({ Bucket: BUCKET, Key: key, Range: range }));
}

export async function headObject(key: string) {
  return s3.send(new HeadObjectCommand({ Bucket: BUCKET, Key: key }));
}

export async function putObject(key: string, body: Buffer, contentType: string) {
  await s3.send(new PutObjectCommand({ Bucket: BUCKET, Key: key, Body: body, ContentType: contentType }));
}

/** Kópia v rámci bucketu (bez sťahovania), napr. overené video z dočasného kľúča na finálny. */
export async function copyObject(from: string, to: string) {
  await s3.send(new CopyObjectCommand({ Bucket: BUCKET, Key: to, CopySource: `${BUCKET}/${from}` }));
}

export async function deleteObject(key: string) {
  await s3.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: key }));
}

/**
 * Podpísaná URL na priame nahratie z prehliadača (video je väčšie ako limit funkcie).
 * Typ aj presná dĺžka sú v podpise – iný alebo väčší súbor úložisko odmietne (403).
 * Platnosť sa kontroluje pri začatí prenosu (dlhý upload ju môže prekročiť), prehliadač
 * začína hneď po podpise – 5 minút stačí a skracuje čas, kedy sa dá URL zneužiť.
 */
export async function presignPut(key: string, contentType: string, contentLength: number) {
  return getSignedUrl(s3, new PutObjectCommand({ Bucket: BUCKET, Key: key, ContentType: contentType, ContentLength: contentLength }), {
    expiresIn: 5 * 60,
    signableHeaders: new Set(["content-type", "content-length"]),
  });
}

export const PRESIGNED_GET_SECONDS = 60 * 60;

/** Krátko platná URL na čítanie (video sa prehráva priamo z úložiska vrátane Range). */
export async function presignGet(key: string, disposition?: string) {
  return getSignedUrl(s3, new GetObjectCommand({ Bucket: BUCKET, Key: key, ResponseContentDisposition: disposition }), {
    expiresIn: PRESIGNED_GET_SECONDS,
  });
}

/** Objekt v buckete chýba (záznam v DB bez súboru). */
export function isMissingObject(error: unknown) {
  const name = (error as { name?: string })?.name;
  const status = (error as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode;
  return name === "NoSuchKey" || name === "NotFound" || status === 404;
}
