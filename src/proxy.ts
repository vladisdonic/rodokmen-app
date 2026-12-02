import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { VIEWER_COOKIE } from "./lib/cookies";

const REALM = 'Basic realm="Rodokmen Romanikovci", charset="UTF-8"';

function safeEqual(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

function isAuthorized(request: NextRequest, user: string, password: string) {
  const header = request.headers.get("authorization");
  if (!header?.startsWith("Basic ")) return false;
  const decoded = Buffer.from(header.slice(6), "base64").toString("utf8");
  const separator = decoded.indexOf(":");
  if (separator === -1) return false;
  return (
    safeEqual(decoded.slice(0, separator), user) &&
    safeEqual(decoded.slice(separator + 1), password)
  );
}

export function proxy(request: NextRequest) {
  const user = process.env.BASIC_AUTH_USER;
  const password = process.env.BASIC_AUTH_PASSWORD;

  if (!user || !password) {
    // Lokálne bez nastavených údajov pustíme, v produkcii radšej zavrieť.
    if (process.env.NODE_ENV === "production") {
      return new NextResponse("Prístup nie je nastavený.", { status: 503 });
    }
  } else if (!isAuthorized(request, user, password)) {
    return new NextResponse("Na zobrazenie rodokmeňa treba meno a heslo.", {
      status: 401,
      headers: { "WWW-Authenticate": REALM },
    });
  }

  // Bez zvoleného pohľadu najprv „Kto ste?“ (len pre stránky, nie pre API a server actions).
  const { pathname, search } = request.nextUrl;
  const isPage =
    request.method === "GET" &&
    pathname !== "/kto-ste" &&
    !pathname.startsWith("/api/") &&
    !/\.[a-z0-9]+$/i.test(pathname);
  if (isPage && !request.cookies.has(VIEWER_COOKIE)) {
    const url = new URL("/kto-ste", request.url);
    if (pathname + search !== "/") url.searchParams.set("next", pathname + search);
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
