import { NextResponse } from "next/server";
import fs from "fs/promises";
import { constants } from "fs";
import { db } from "@/lib/db";
import { STORAGE } from "@/lib/generation/media";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await db.$queryRaw`SELECT 1`;
    await fs.mkdir(STORAGE, { recursive: true });
    await fs.access(STORAGE, constants.W_OK);
    return NextResponse.json({ ok: true, storage: STORAGE, time: new Date().toISOString() });
  } catch (e) {
    return NextResponse.json(
      { ok: false, error: e instanceof Error ? e.message : "Health check failed" },
      { status: 500 }
    );
  }
}
