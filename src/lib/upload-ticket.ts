import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Lístok na dokončenie nahrávania videa: server ho vydá spolu s podpísanou URL a pri
 * dokončení prijme len video, ku ktorému ho naozaj vydal (id, typ a presná veľkosť).
 */
export type VideoTicket = { id: string; type: string; size: number; exp: number };

/** Dokončenie môže prísť až po nahratí 500 MB na pomalom spojení. */
export const TICKET_SECONDS = 6 * 60 * 60;

/** Kľúč odvodený zo serverového tajomstva úložiska – bez ďalšej env premennej, mimo servera ho nikto nemá. */
function secretKey() {
  const secret = process.env.AWS_SECRET_ACCESS_KEY;
  if (!secret) throw new Error("AWS_SECRET_ACCESS_KEY chýba");
  return createHmac("sha256", secret).update("rodokmen:video-ticket:v1").digest();
}

const signature = (payload: string, key: Buffer) => createHmac("sha256", key).update(payload).digest();

export function signTicket(ticket: VideoTicket, key = secretKey()) {
  const payload = Buffer.from(JSON.stringify(ticket)).toString("base64url");
  return `${payload}.${signature(payload, key).toString("base64url")}`;
}

/** Overený lístok, alebo `null` (cudzí, upravený, poškodený alebo po platnosti). */
export function verifyTicket(token: string, now = Date.now(), key = secretKey()): VideoTicket | null {
  const [payload, sent, ...rest] = token.split(".");
  if (!payload || !sent || rest.length > 0) return null;
  const expected = signature(payload, key);
  const given = Buffer.from(sent, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const ticket = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as VideoTicket;
    if (typeof ticket.id !== "string" || typeof ticket.type !== "string" || typeof ticket.size !== "number") return null;
    return typeof ticket.exp === "number" && ticket.exp * 1000 > now ? ticket : null;
  } catch {
    return null;
  }
}
