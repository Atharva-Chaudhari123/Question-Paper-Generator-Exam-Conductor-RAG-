import { NextRequest, NextResponse } from "next/server";
import { buildSessionCookieOptions } from "@/lib/auth";

export async function POST(req: NextRequest) {
  const res = NextResponse.json({ success: true });
  res.cookies.set({
    ...buildSessionCookieOptions(req, 0),
    value: "",
  });
  return res;
}
