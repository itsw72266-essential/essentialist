import dotenv from "dotenv";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, "..", ".env.local") });

const mail = await import("../src/fullstack/lib/mail.js");

// buildOrderReceiptEmailHtml isn't exported; reach it the same way the real
// admin-notification path does, by calling sendOrderNotificationToAdmin with
// a stub transport swapped in, OR just re-derive the same HTML by importing
// the module's internals isn't possible (not exported) — so instead we
// temporarily monkeypatch sendEmailWithFallback is also not exported.
// Simplest: write a tiny duplicate call path isn't worth it — instead,
// capture the html by overriding console + requiring resend/nodemailer to
// no-op is unnecessary since we just want the HTML string. Patch fetch/log:
process.env.RESEND_API = ""; // force nodemailer path isn't needed; we just want the HTML.

let captured = null;

// sendOrderNotificationToAdmin sends via nodemailer first (ADMIN_EMAIL is
// configured), so capture there instead of at the Resend fallback.
const originalSendMail = mail.transporter.sendMail.bind(mail.transporter);
mail.transporter.sendMail = async (opts) => {
  captured = opts.html;
  return { messageId: "preview-stub" };
};

const fakeOrder = {
  orderId: "ORD-20261226-0417",
  currency: "XAF",
  totalAmt: 42500,
  subTotalAmt: 42500,
  paymentMethod: "MTN Mobile Money",
  payment_status: "PAID",
  createdAt: new Date().toISOString(),
  is_guest: false,
  contact_info: {
    name: "Aline Mballa",
    customer_email: "preview-customer@example.com",
    mobile: "+237 6 90 00 00 00",
  },
  products: [
    { quantity: 2, price: 9000, product_details: { name: "Matte Lipstick - Rouge", price: 4500 } },
    { quantity: 1, price: 15000, product_details: { name: "Foundation - Ivory 02", price: 15000 } },
    { quantity: 1, price: 9500, product_details: { name: "Setting Powder", price: 9500 } },
  ],
};

await mail.sendOrderNotificationToAdmin([fakeOrder], { channelLabel: "MTN Mobile Money" });

mail.transporter.sendMail = originalSendMail;

if (!captured) {
  console.error("Did not capture HTML (unexpected provider path). Aborting.");
  process.exit(1);
}

const outPath = path.join(__dirname, "..", "..", "receipt-preview.html");
fs.writeFileSync(outPath, captured, "utf8");
console.log("Wrote", outPath);
