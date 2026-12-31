import { NextResponse, type NextRequest } from "next/server";

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // Block public /admin and /admin.html with 404
  if (pathname === "/admin" || pathname === "/admin.html") {
    return new NextResponse("Not Found", { status: 404 });
  }

  // Serve Admin Portal only behind configurable ADMIN_SECRET_PATH
  const secretPath =
    (process.env.ADMIN_SECRET_PATH || "shd-ops-portal")
      .trim()
      .replace(/^\/+|\/+$/g, "") || "shd-ops-portal";

  if (pathname === `/${secretPath}` || pathname === `/${secretPath}/`) {
    const url = req.nextUrl.clone();
    url.pathname = "/admin";
    return NextResponse.rewrite(url);
  }

  const host = req.headers.get("host") || "";
  const hostname = host.split(":")[0].toLowerCase();

  // Skip localhost, IP addresses, Vercel preview/default domains, and root/www domains
  const isLocal =
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname.endsWith(".vercel.app") ||
    /^\d+\.\d+\.\d+\.\d+$/.test(hostname);

  if (!isLocal) {
    const parts = hostname.split(".");
    if (parts.length >= 3 && parts[0] !== "www") {
      const slug = parts[0];
      const url = req.nextUrl.clone();
      if (!url.pathname.startsWith("/api") && !url.pathname.startsWith("/_next") && !url.pathname.startsWith("/shop/")) {
        url.pathname = `/shop/${slug}${url.pathname === "/" ? "" : url.pathname}`;
        return NextResponse.rewrite(url);
      }
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};