import { NextResponse, type NextRequest } from "next/server";
import { query } from "@/lib/db";
import { THUMB_TYPE, makeThumbnail, thumbKey } from "@/lib/images";
import { PRESIGNED_GET_SECONDS, getObject, isMissingObject, presignGet, putObject } from "@/lib/storage";

type MediaRow = {
  id: string;
  kind: "photo" | "document" | "video";
  title: string;
  storage_key: string;
  thumb_key: string | null;
  content_type: string | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Kľúče v buckete sa neprepisujú (nový súbor = nový kľúč), takže prehliadač môže držať dlho.
const CACHE = "private, max-age=31536000, immutable";

async function bytes(key: string) {
  const object = await getObject(key);
  return Buffer.from(await object.Body!.transformToByteArray());
}

/** Staršie náhľady sú JPEG, nové WebP. */
const thumbType = (key: string) => (key.endsWith(".webp") ? THUMB_TYPE : "image/jpeg");

/**
 * Súkromné fotky, dokumenty a videá z bucketu (za Basic Auth v proxy).
 * `?v=thumb` vráti náhľad (fotke ho pri prvom čítaní vytvorí, video má poster z nahrávania),
 * `?download=1` ako prílohu. Video presmeruje na krátko platnú podpísanú URL úložiska, aby
 * stovky MB nešli cez funkciu; Range potom vybaví priamo úložisko.
 */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/media/[id]">) {
  try {
    return await serve(request, ctx);
  } catch (error) {
    // Záznam v DB bez súboru v buckete (napr. neúplný import) je „nenájdené“, nie chyba servera.
    if (isMissingObject(error)) return new NextResponse("Súbor v úložisku chýba", { status: 404 });
    throw error;
  }
}

async function serve(request: NextRequest, ctx: RouteContext<"/api/media/[id]">) {
  const { id } = await ctx.params;
  if (!UUID.test(id)) return new NextResponse("Neplatné id", { status: 400 });

  const [media] = await query<MediaRow>(
    "select id, kind, title, storage_key, thumb_key, content_type from media where id = $1",
    [id],
  );
  if (!media) return new NextResponse("Súbor neexistuje", { status: 404 });

  const variant = request.nextUrl.searchParams.get("v");
  const isImage = (media.content_type ?? "").startsWith("image/");

  if (variant === "thumb") {
    let key = media.thumb_key;
    let thumb: Buffer;
    if (key) {
      thumb = await bytes(key);
    } else {
      if (!isImage) return new NextResponse("Bez náhľadu", { status: 404 });
      thumb = await makeThumbnail(await bytes(media.storage_key));
      key = thumbKey(media.id);
      await putObject(key, thumb, THUMB_TYPE);
      await query("update media set thumb_key = $2 where id = $1", [media.id, key]);
    }
    return new NextResponse(new Uint8Array(thumb), {
      headers: { "Content-Type": thumbType(key), "Cache-Control": CACHE },
    });
  }

  const disposition = `${request.nextUrl.searchParams.has("download") ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(media.title)}`;

  if (media.kind === "video") {
    const url = await presignGet(media.storage_key, disposition);
    // Presmerovanie môže prehliadač držať, kým podpis platí (s rezervou).
    return NextResponse.redirect(url, {
      status: 302,
      headers: { "Cache-Control": `private, max-age=${PRESIGNED_GET_SECONDS - 300}` },
    });
  }

  const range = request.headers.get("range") ?? undefined;
  const object = await getObject(media.storage_key, range);
  const headers = new Headers({
    "Content-Type": media.content_type ?? object.ContentType ?? "application/octet-stream",
    "Cache-Control": CACHE,
    "Accept-Ranges": "bytes",
  });
  if (object.ContentLength !== undefined) headers.set("Content-Length", String(object.ContentLength));
  if (object.ContentRange) headers.set("Content-Range", object.ContentRange);
  headers.set("Content-Disposition", disposition);

  return new NextResponse(object.Body!.transformToWebStream(), {
    status: object.ContentRange ? 206 : 200,
    headers,
  });
}
