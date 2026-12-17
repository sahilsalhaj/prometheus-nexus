import { NextResponse } from "next/server";
import { BodyError, privateHeaders, problem, readJson } from "@/lib/server/http";
import { cookieName, cookieOptions, createSession, matchesPassword, sameOrigin, sessionAge } from "@/lib/server/session";

export async function POST(request: Request) {
  if (!sameOrigin(request)) return problem(403, "invalid_origin");
  try {
    const body = await readJson(request) as { password?: unknown } | null;
    if (!process.env.DASHBOARD_PASSWORD) return problem(503, "dashboard_unconfigured", "Dashboard sign-in is not configured.");
    if (typeof body?.password !== "string" || !matchesPassword(body.password)) {
      await new Promise(resolve => setTimeout(resolve, 450));
      return problem(401, "invalid_password", "The dashboard password is incorrect.");
    }
    const session = createSession();
    if (!session) return problem(503, "dashboard_unconfigured", "Dashboard sign-in is not configured.");
    const response = NextResponse.json({ ok: true }, { headers: privateHeaders });
    response.cookies.set(cookieName, session, { ...cookieOptions, maxAge: sessionAge });
    return response;
  } catch (error) {
    return problem(error instanceof BodyError ? error.status : 500);
  }
}

