import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, "..", ".env.local") });

const { sendOrderNotificationToCustomer } = await import(
  "../src/fullstack/lib/mail.js"
);

const customerEmail =
  process.argv[2] || process.env.ADMIN_RECEIVE_EMAIL || "preview-customer@example.com";

const fakeOrder = {
  _id: "6710testorder0002",
  orderId: "ORD-20261226-0417",
  is_guest: false,
  currency: "XAF",
  totalAmt: 42500,
  subTotalAmt: 42500,
  paymentMethod: "MTN Mobile Money",
  payment_status: "PAID",
  createdAt: new Date().toISOString(),
  contact_info: {
    name: "Aline Mballa",
    customer_email: customerEmail,
    mobile: "+237 6 90 00 00 00",
  },
  products: [
    {
      productId: "p1",
      quantity: 2,
      price: 9000,
      product_details: { name: "Matte Lipstick - Rouge", price: 4500, image: [] },
    },
    {
      productId: "p2",
      quantity: 1,
      price: 15000,
      product_details: { name: "Foundation - Ivory 02", price: 15000, image: [] },
    },
    {
      productId: "p3",
      quantity: 1,
      price: 9500,
      product_details: { name: "Setting Powder", price: 9500, image: [] },
    },
  ],
};

console.log(`Sending test customer receipt email to ${customerEmail}...`);
await sendOrderNotificationToCustomer(fakeOrder);
console.log("Done.");
