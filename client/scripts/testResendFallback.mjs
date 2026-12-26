// Forces the Resend path specifically (skips nodemailer) to confirm the
// sandbox sender now works, without waiting on a real Gmail SMTP failure.
import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, "..", ".env.local") });

const { default: sendEmail } = await import("../src/fullstack/config/sendEmail.js");

const result = await sendEmail({
  sendTo: process.env.ADMIN_RECEIVE_EMAIL,
  subject: "Resend sandbox sender test",
  text: "If this arrives, the onboarding@resend.dev sandbox sender works for this recipient.",
});

console.log(JSON.stringify(result, null, 2));
