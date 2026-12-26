import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { connectMongo } from "../db/mongoose.js";
import UserModel from "../models/user.model.js";
import { verifyAccessToken } from "./jwtTokens.js";

/**
 * Server-side gate for admin-only dashboard pages. Redirects before any
 * admin markup or data is sent to the client, unlike the old client-side
 * `AdminPermission` wrapper which still shipped the page shell (and, via
 * hooks that fired before it could render, sometimes a request or two) to
 * non-admins before showing a "no permission" message.
 */
export async function requireAdminPage() {
  const cookieStore = await cookies();
  const token = cookieStore.get("accessToken")?.value;

  if (!token) {
    redirect("/login");
  }

  let userId;
  try {
    userId = verifyAccessToken(token).id;
  } catch {
    redirect("/login");
  }

  await connectMongo();
  const user = await UserModel.findById(userId).select("role").lean();

  if (!user || user.role !== "ADMIN") {
    redirect("/dashboard/profile");
  }
}
