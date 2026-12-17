import { NextResponse } from "next/server";
import { privateHeaders, problem } from "@/lib/server/http";
import { cookieName, cookieOptions, sameOrigin, sessionExpiry } from "@/lib/server/session";

export async function POST(request: Request) {
  if (!sameOrigin(request)) return problem(403, "invalid_origin");
  if (!await sessionExpiry()) return problem(401, "session_expired", "Your dashboard session has expired.");
  const response = NextResponse.json({ ok: true }, { headers: privateHeaders });
  response.cookies.set(cookieName, "", { ...cookieOptions, maxAge: 0 });
  return response;
}

