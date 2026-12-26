import { NextRequest, NextResponse } from "next/server";

const TRACK_HOST = (process.env.NEXT_PUBLIC_TRACK_HOST || "track.uyol.app").toLowerCase();

export function middleware(req: NextRequest) {
  const rawHost = (req.headers.get("x-forwarded-host") || req.headers.get("host") || "").toLowerCase();
  const host = rawHost.split(":")[0];
  const { pathname } = req.nextUrl;

  const isTrackDomain = host === TRACK_HOST || host.startsWith("track.");
  if (!isTrackDomain) {
    return NextResponse.next();
  }

  // Never rewrite static assets, Next internals, API gateway paths, or already-prefixed /track routes
  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/svc/") ||
    pathname.startsWith("/api/") ||
    pathname.startsWith("/track") ||
    pathname.includes(".")
  ) {
    return NextResponse.next();
  }

  const url = req.nextUrl.clone();
  if (pathname === "/" || pathname === "") {
    url.pathname = "/track";
    return NextResponse.rewrite(url);
  }

  // Clean short link: https://track.uyol.app/UY-4829AB -> /track/UY-4829AB
  const cleanCode = pathname.replace(/^\/+/, "").split("/")[0];
  if (cleanCode) {
    url.pathname = `/track/${encodeURIComponent(cleanCode)}`;
    return NextResponse.rewrite(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|favicon.svg|icon.svg).*)"],
};
