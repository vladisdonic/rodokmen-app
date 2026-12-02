import { beforeEach, describe, expect, it, vi } from "vitest";

// Server action bez DB a úložiska: sledujeme, či sa niečo zapisuje alebo maže.
const db = vi.hoisted(() => ({ existing: new Set<string>(), failInsert: false }));
const storage = vi.hoisted(() => ({
  headObject: vi.fn(),
  putObject: vi.fn(),
  deleteObject: vi.fn(),
  copyObject: vi.fn(),
  presignPut: vi.fn<(key: string, type: string, size: number) => Promise<string>>(async () => "https://storage.example.invalid/upload"),
  isMissingObject: () => false,
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), updateTag: vi.fn(), unstable_cache: (fn: unknown) => fn }));
vi.mock("@/lib/viewer", () => ({ getViewerUuid: async () => null }));
vi.mock("@/lib/storage", () => storage);
vi.mock("@/lib/db", () => ({
  query: async (_sql: string, [id]: [string]) => (db.existing.has(id) ? [{ "?column?": 1 }] : []),
  transaction: async (work: (tx: unknown) => unknown) =>
    work({
      query: async (sql: string, values: unknown[]) => {
        if (sql.startsWith("insert into media ")) {
          // Súbežné dokončenie toho istého videa: záznam medzitým uložilo iné volanie.
          if (db.failInsert) {
            db.existing.add(String(values[0]));
            throw new Error('duplicate key value violates unique constraint "media_pkey"');
          }
          return [{ key: values[0] }];
        }
        if (sql.trimStart().startsWith("insert into changes")) return [{ id: "1" }];
        return [];
      },
    }),
}));

process.env.AWS_SECRET_ACCESS_KEY = "test-secret";
const { finishVideoUpload, requestVideoUpload } = await import("./edits");
const { signTicket } = await import("@/lib/upload-ticket");

const ID = "8f0c2b1e-4b5d-4e4f-9a7b-2c3d4e5f6a7b";
const later = () => Math.floor(Date.now() / 1000) + 600;

function form(ticket: string) {
  const data = new FormData();
  data.set("ticket", ticket);
  data.set("name", "film.mp4");
  return data;
}

beforeEach(() => {
  db.existing.clear();
  db.failInsert = false;
  for (const fn of [storage.headObject, storage.putObject, storage.deleteObject, storage.copyObject]) fn.mockReset();
  storage.headObject.mockResolvedValue({ ContentType: "video/mp4", ContentLength: 1000 });
  storage.deleteObject.mockResolvedValue(undefined);
  storage.copyObject.mockResolvedValue(undefined);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("finishVideoUpload", () => {
  it("holé id bez lístka od servera odmietne a ničoho sa nedotkne", async () => {
    const data = new FormData();
    data.set("id", ID);
    data.set("type", "video/mp4");
    const result = await finishVideoUpload(null, data);
    expect(result.ok).toBe(false);
    expect(storage.headObject).not.toHaveBeenCalled();
    expect(storage.deleteObject).not.toHaveBeenCalled();
  });

  it("lístok k existujúcemu videu nezmaže ani neprepíše jeho súbory", async () => {
    db.existing.add(ID);
    const result = await finishVideoUpload(null, form(signTicket({ id: ID, type: "video/mp4", size: 1000, exp: later() })));
    expect(result).toEqual({ ok: false, error: "Toto video je už uložené." });
    expect(storage.deleteObject).not.toHaveBeenCalled();
    expect(storage.putObject).not.toHaveBeenCalled();
    expect(storage.copyObject).not.toHaveBeenCalled();
  });

  it("chybný formulár po nahratí zmaže len dočasný súbor", async () => {
    const data = form(signTicket({ id: ID, type: "video/mp4", size: 1000, exp: later() }));
    data.set("year", "65");
    expect((await finishVideoUpload(null, data)).ok).toBe(false);
    expect(storage.deleteObject.mock.calls).toEqual([[`uploads/${ID}.mp4`]]);
  });

  it("pri súbežnom dokončení nezmaže súbory, ktoré patria uloženému záznamu", async () => {
    db.failInsert = true;
    const result = await finishVideoUpload(null, form(signTicket({ id: ID, type: "video/mp4", size: 1000, exp: later() })));
    expect(result.ok).toBe(false);
    expect(storage.deleteObject.mock.calls.flat().filter((key) => !String(key).startsWith("uploads/"))).toEqual([]);
  });

  it("video inej veľkosti, než bola v lístku, zahodí", async () => {
    storage.headObject.mockResolvedValue({ ContentType: "video/mp4", ContentLength: 999 });
    const result = await finishVideoUpload(null, form(signTicket({ id: ID, type: "video/mp4", size: 1000, exp: later() })));
    expect(result.ok).toBe(false);
    expect(storage.deleteObject).toHaveBeenCalledTimes(1);
  });

  it("platný lístok uloží video", async () => {
    const result = await finishVideoUpload(null, form(signTicket({ id: ID, type: "video/mp4", size: 1000, exp: later() })));
    expect(result).toEqual({ ok: true, message: "Nahrané." });
    expect(storage.deleteObject.mock.calls).toEqual([[`uploads/${ID}.mp4`]]);
  });
});

function request(size: number, extra: Record<string, string> = {}) {
  const data = new FormData();
  data.set("name", "film.mp4");
  data.set("type", "video/mp4");
  data.set("size", String(size));
  for (const [key, value] of Object.entries(extra)) data.set(key, value);
  return requestVideoUpload(data);
}

describe("requestVideoUpload", () => {
  it("vráti lístok, ktorý finishVideoUpload prijme", async () => {
    const ticket = await request(1000);
    expect(ticket.ok).toBe(true);
    if (!ticket.ok) return;
    expect(await finishVideoUpload(null, form(ticket.ticket))).toEqual({ ok: true, message: "Nahrané." });
  });

  it("príliš veľké video odmietne ešte pred podpisom", async () => {
    storage.presignPut.mockClear();
    const ticket = await request(600 * 1024 * 1024);
    expect(ticket.ok).toBe(false);
    expect(storage.presignPut).not.toHaveBeenCalled();
  });

  it("chybu vo formulári (rok) nahlási ešte pred nahratím videa", async () => {
    storage.presignPut.mockClear();
    expect(await request(1000, { year: "65" })).toEqual({ ok: false, error: "Rok nevyzerá správne." });
    expect(storage.presignPut).not.toHaveBeenCalled();
  });

  it("nahráva do dočasného kľúča, finálny vznikne až po overení", async () => {
    storage.presignPut.mockClear();
    const ticket = await request(1000);
    expect(storage.presignPut.mock.calls[0][0]).toMatch(/^uploads\//);
    if (!ticket.ok) return;
    await finishVideoUpload(null, form(ticket.ticket));
    const [from, to] = storage.copyObject.mock.calls[0] as unknown as [string, string];
    expect(from).toMatch(/^uploads\/.+\.mp4$/);
    expect(to).toBe(from.replace(/^uploads\//, "videos/"));
    expect(storage.deleteObject).toHaveBeenCalledWith(from);
  });
});
