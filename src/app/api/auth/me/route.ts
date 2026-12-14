import { NextResponse } from "next/server";
import { getOptionalTeacher } from "@/lib/auth-context";

export async function GET() {
  try {
    const teacher = await getOptionalTeacher();
    if (!teacher) {
      return NextResponse.json({ teacher: null }, { status: 401 });
    }
    return NextResponse.json({ teacher });
  } catch (error) {
    console.error("[GET /api/auth/me]", error);
    return NextResponse.json(
      { error: "Failed to check authentication session." },
      { status: 500 }
    );
  }
}
