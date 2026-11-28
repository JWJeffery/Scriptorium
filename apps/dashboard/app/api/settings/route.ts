import { NextRequest, NextResponse } from "next/server";
import { readMailSettings, writeMailSettings } from "../../../lib/settings";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(await readMailSettings(), { headers: { "Cache-Control": "no-store" } });
}

// Saves the VIP sender and keyword lists. (Cross-site requests are already refused by the middleware.)
export async function PUT(request: NextRequest) {
  let body: { vipSenders?: unknown; keywords?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "A JSON body is required." }, { status: 400 });
  }
  if (!body || typeof body !== "object") return NextResponse.json({ error: "A JSON object is required." }, { status: 400 });
  return NextResponse.json(await writeMailSettings(body), { headers: { "Cache-Control": "no-store" } });
}
