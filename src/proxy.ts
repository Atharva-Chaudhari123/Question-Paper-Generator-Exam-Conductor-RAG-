import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE_NAME, verifySessionToken } from "./lib/auth";

const AUTH_ROUTES = new Set(["/login", "/register", "/forgot-password"]);

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  // Student examination routes use their own attempt-scoped session cookie, never teacher login.
  if (pathname === "/exam" || pathname.startsWith("/exam/")) {
    return NextResponse.next();
  }

  const sessionCookie = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = verifySessionToken(sessionCookie);
  const isAuthPage = AUTH_ROUTES.has(pathname);

  if (isAuthPage && session) {
    return NextResponse.redirect(new URL("/", request.url));
  }

  if (!isAuthPage && !session) {
    const loginUrl = new URL("/login", request.url);
    const target = `${pathname}${search || ""}`;
    if (target && target !== "/") {
      loginUrl.searchParams.set("next", target);
    }
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|.*\\..*).*)"],
};
