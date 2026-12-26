import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, "..", ".env.local") });

const { sendOrderNotificationToAdmin } = await import(
  "../src/fullstack/lib/mail.js"
);

const fakeOrder = {
  _id: "6710testorder0001",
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
    customer_email: "preview-customer@example.com",
    mobile: "+237 6 90 00 00 00",
  },
  delivery_address: {
    name: "Aline Mballa",
    address_line: "18 Rue des Manguiers",
    city: "Douala",
    state: "Littoral",
    country: "Cameroon",
    pincode: "00237",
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

console.log("Sending test receipt email to ADMIN_RECEIVE_EMAIL...");
await sendOrderNotificationToAdmin([fakeOrder], { channelLabel: "MTN Mobile Money" });
console.log("Done.");
