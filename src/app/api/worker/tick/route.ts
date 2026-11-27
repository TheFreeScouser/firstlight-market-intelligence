import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { runWorkerTick } from "@/lib/jobs/worker";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

function authorised(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) return false;
  const header = request.headers.get("authorization") ?? "";
  const given = Buffer.from(header.replace(/^Bearer\s+/i, ""));
  const expected = Buffer.from(secret);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Scheduled worker entry point (Vercel Cron sends GET with the CRON_SECRET bearer token). */
async function handle(request: NextRequest) {
  if (!authorised(request)) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  const maxMs = Math.min(Number(request.nextUrl.searchParams.get("maxMs") ?? 250_000), 280_000);
  const result = await runWorkerTick({ maxMs });
  return NextResponse.json(result);
}

export const GET = handle;
export const POST = handle;
