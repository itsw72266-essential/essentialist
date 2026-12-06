import { NextResponse } from "next/server";

import { registerUserAction } from "@/fullstack/controllers/user/registerUser";
import { enforceRateLimit } from "@/fullstack/lib/rateLimiterMemory";

export async function POST(request) {
  const limited = await enforceRateLimit("auth", request);
  if (limited) {
    return NextResponse.json(limited.body, { status: limited.status });
  }

  let json;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json(
      { message: "Invalid JSON body", error: true, success: false },
      { status: 400 }
    );
  }

  try {
    const result = await registerUserAction(json);
    return NextResponse.json(result.body, { status: result.status });
  } catch (error) {
    console.error("POST /api/next/user/register", error?.stack || error?.message || String(error));
    return NextResponse.json(
      {
        message: error?.message || "Server error",
        error: true,
        success: false,
      },
      { status: 500 }
    );
  }
}
