import { NextRequest, NextResponse } from "next/server";
import {
  createGitHub,
  envConfig,
  handleAction,
} from "@/lib/server/github-sync.cjs";
export const runtime = "nodejs";
export const maxDuration = 60;
const failures = new Map<string, { count: number; until: number }>();
function error(status: number, message: string) {
  return NextResponse.json(
    { ok: false, error: message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}
export async function POST(request: NextRequest) {
  // Browser origin check; password and GitHub token remain on the server.
  const origin = request.headers.get("origin"),
    host =
      request.headers.get("x-forwarded-host") || request.headers.get("host");
  if (origin) {
    try {
      if (new URL(origin).host !== host)
        return error(403, "Cross-origin request denied.");
    } catch {
      return error(403, "Invalid origin.");
    }
  }
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  const now = Date.now();
  for (const [key, val] of failures) if (val.until < now) failures.delete(key);
  if ((failures.get(ip)?.count || 0) >= 12)
    return error(429, "Too many attempts. Wait five minutes.");
  const length = Number(request.headers.get("content-length") || 0);
  if (length > 34 * 1024 * 1024) return error(413, "Request is too large.");
  try {
    const cfg = envConfig();
    const raw = await request.text();
    if (Buffer.byteLength(raw) > 34 * 1024 * 1024)
      return error(413, "Request is too large.");
    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      return error(400, "Invalid JSON request.");
    }
    const data = await handleAction(body, cfg, createGitHub(cfg));
    failures.delete(ip);
    return NextResponse.json(data, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (e) {
    const failure = e as Error & { status?: number };
    if (failure.status === 401) {
      const record = failures.get(ip) || { count: 0, until: now + 300000 };
      record.count++;
      failures.set(ip, record);
    }
    return error(
      failure.status || 500,
      failure.status
        ? failure.message
        : "Server error. No success was reported; verify the branch before retrying.",
    );
  }
}
