// import nodemailer from "nodemailer";
// import twilio from "twilio";
// import sendEmail from "../config/sendEmail.js";
// import AddressModel from "../models/address.model.js";

// const ADMIN_EMAIL = process.env.ADMIN_EMAIL;
// const ADMIN_EMAIL_PASS = process.env.ADMIN_EMAIL_PASS;
// const ADMIN_RECEIVE_EMAIL = process.env.ADMIN_RECEIVE_EMAIL;
// const BRAND_NAME = process.env.BRAND_NAME ?? "Customer Service";
// const SUPPORT_EMAIL =
//   process.env.SUPPORT_EMAIL || ADMIN_EMAIL || ADMIN_RECEIVE_EMAIL;

// function extractEmailAddress(input) {
//   if (!input) return null;
//   const match = input.match(/<([^>]+)>/);
//   if (match) return match[1];
//   if (input.includes("@")) return input;
//   return null;
// }

// const RESEND_SENDER_EMAIL =
//   extractEmailAddress(process.env.RESEND_SENDER) ?? "onboarding@resend.dev";

// export const transporter = nodemailer.createTransport({
//   service: "Gmail",
//   auth: {
//     user: ADMIN_EMAIL,
//     pass: ADMIN_EMAIL_PASS,
//   },
// });

// const canUseTwilio =
//   Boolean(process.env.TWILIO_ACCOUNT_SID) &&
//   Boolean(process.env.TWILIO_AUTH_TOKEN) &&
//   Boolean(process.env.TWILIO_WHATSAPP_FROM);

// let twilioClient = null;
// if (canUseTwilio) {
//   twilioClient = twilio(
//     process.env.TWILIO_ACCOUNT_SID,
//     process.env.TWILIO_AUTH_TOKEN
//   );
// }

// function normaliseWhatsAppPhone(phone) {
//   if (!phone) return null;

//   const sanitized = phone.replace(/[^\d+]/g, "");
//   if (!sanitized) return null;

//   if (sanitized.startsWith("+")) {
//     return sanitized;
//   }

//   const defaultCode = process.env.DEFAULT_WHATSAPP_COUNTRY_CODE ?? "";
//   if (defaultCode.startsWith("+")) {
//     return `${defaultCode}${sanitized}`;
//   }
//   if (defaultCode) {
//     return `+${defaultCode}${sanitized}`;
//   }

//   return null;
// }

// async function sendWhatsAppMessage({ to, body }) {
//   if (!twilioClient) {
//     console.info(
//       "sendWhatsAppMessage: Twilio not configured, skipping WhatsApp notification."
//     );
//     return;
//   }

//   const recipient = normaliseWhatsAppPhone(to);
//   if (!recipient) {
//     console.warn(
//       "sendWhatsAppMessage: invalid phone number, skipping WhatsApp notification."
//     );
//     return;
//   }

//   try {
//     await twilioClient.messages.create({
//       from: `whatsapp:${process.env.TWILIO_WHATSAPP_FROM}`,
//       to: `whatsapp:${recipient}`,
//       body,
//     });
//   } catch (error) {
//     console.error("sendWhatsAppMessage: failed to send WhatsApp message", error?.stack || error?.message || String(error));
//   }
// }

// async function sendEmailWithFallback({
//   to,
//   subject,
//   text,
//   html,
//   replyTo,
//   fromName,
//   fromEmail,
// }) {
//   const recipients = Array.isArray(to)
//     ? to.filter(Boolean)
//     : [to].filter(Boolean);

//   if (!recipients.length) {
//     console.warn("sendEmailWithFallback: no recipients provided");
//     return false;
//   }

//   const resolvedFromName = fromName ?? BRAND_NAME;
//   const resolvedFromEmail = fromEmail ?? ADMIN_EMAIL;
//   const plainText = text && text.trim().length ? text : undefined;
//   const htmlBody =
//     html ??
//     (plainText
//       ? `<pre style="white-space:pre-wrap">${plainText}</pre>`
//       : undefined);

//   if (process.env.RESEND_API) {
//     const resendFrom = `${resolvedFromName} <${RESEND_SENDER_EMAIL}>`;
//     const resendResult = await sendEmail({
//       sendTo: recipients,
//       subject,
//       html: htmlBody,
//       text: plainText,
//       replyTo,
//       from: resendFrom,
//     });

//     if (resendResult?.success) {
//       return true;
//     }

//     console.warn(
//       "sendEmailWithFallback: Resend delivery failed, attempting Nodemailer fallback."
//     );
//   }

//   try {
//     await transporter.sendMail({
//       from: `"${resolvedFromName}" <${resolvedFromEmail}>`,
//       to: recipients,
//       subject,
//       text: plainText,
//       html: htmlBody,
//       replyTo,
//     });
//     return true;
//   } catch (error) {
//     console.error("sendEmailWithFallback: transporter send failed", error);
//     return false;
//   }
// }

// function formatProductsForEmail(products = []) {
//   if (!Array.isArray(products) || !products.length) {
//     return "No products listed.";
//   }

//   return products
//     .map((prod, idx) => {
//       const images = Array.isArray(prod.product_details?.image)
//         ? prod.product_details.image.join(", ")
//         : prod.product_details?.image ?? "N/A";

//       return `#${idx + 1}
//   Product: ${prod.product_details?.name ?? "N/A"}
//   Qty: ${prod.quantity ?? 0}
//   Price: ${prod.price ?? 0}
//   Images: ${images}`.trim();
//     })
//     .join("\n\n");
// }

// function formatAddress(addressObj) {
//   if (!addressObj || typeof addressObj !== "object") return "N/A";

//   return [
//     addressObj.address_line,
//     `${addressObj.city ?? ""}${addressObj.state ? `, ${addressObj.state}` : ""}`,
//     `${addressObj.country ?? ""} ${addressObj.pincode ?? ""}`.trim(),
//     addressObj.mobile ? `Mobile: ${addressObj.mobile}` : null,
//   ]
//     .filter(Boolean)
//     .join("\n");
// }

// async function resolveAddressObject(order) {
//   let addressObj = order?.delivery_address ?? null;
//   if (
//     addressObj &&
//     typeof addressObj === "string" &&
//     addressObj.length >= 12
//   ) {
//     try {
//       addressObj = await AddressModel.findById(addressObj).lean();
//     } catch (error) {
//       console.error(
//         "resolveAddressObject: failed to look up address by id",
//         error
//       );
//       addressObj = null;
//     }
//   }
//   return addressObj ?? order?.delivery_address ?? null;
// }

// function resolveCustomerContact(order, addressObj) {
//   const name =
//     addressObj?.name ??
//     order?.contact_info?.name ??
//     order?.customer?.name ??
//     "Customer";

//   const email =
//     order?.contact_info?.customer_email ??
//     order?.contact_info?.email ??
//     addressObj?.customer_email ??
//     order?.customer?.email ??
//     null;

//   const phone =
//     order?.contact_info?.mobile ??
//     order?.contact_info?.phone ??
//     addressObj?.mobile ??
//     order?.customer?.phone ??
//     null;

//   return { name, email, phone };
// }

// function formatOrderEmailForCustomer(order, addressObj) {
//   const addressText = formatAddress(addressObj ?? order?.delivery_address);
//   const paymentStatus =
//     order?.payment_status ?? order?.paymentStatus ?? "Processing";
//   const paymentMethod =
//     order?.paymentMethod ??
//     order?.payment_method ??
//     (paymentStatus === "CASH ON DELIVERY" ? "Cash on Delivery" : "Online");

//   return `
// Order ID: ${order?.orderId ?? order?._id ?? "N/A"}
// Payment Status: ${paymentStatus}
// Payment Method: ${paymentMethod}

// Products:
// ${formatProductsForEmail(order?.products)}

// Total: ${order?.totalAmt ?? order?.subTotalAmt ?? 0}

// Delivery Address:
// ${addressText}
// `.trim();
// }

// export async function sendOrderNotificationToAdmin(orderArray = []) {
//   if (!ADMIN_RECEIVE_EMAIL) {
//     console.warn(
//       "sendOrderNotificationToAdmin: ADMIN_RECEIVE_EMAIL is not set, skipping email notifications."
//     );
//     return;
//   }

//   for (const order of orderArray) {
//     let addressObj = order.delivery_address;
//     if (
//       addressObj &&
//       typeof addressObj === "string" &&
//       addressObj.length >= 12
//     ) {
//       try {
//         addressObj = await AddressModel.findById(addressObj).lean();
//       } catch (error) {
//         console.error(
//           "sendOrderNotificationToAdmin: failed to look up address by id",
//           error
//         );
//         addressObj = null;
//       }
//     }

//     const addressText = formatAddress(addressObj ?? order.delivery_address);
//     const customerName =
//       addressObj?.name ?? order.contact_info?.name ?? "Customer";
//     const customerEmail =
//       order.contact_info?.customer_email ??
//       addressObj?.customer_email ??
//       "N/A";
//     const customerPhone =
//       order.contact_info?.mobile ?? addressObj?.mobile ?? "N/A";

//     const subject = `${
//       order.is_guest ? "[GUEST] " : ""
//     }New Order: ${order.orderId}`;
//     const text = `
// Order ID: ${order.orderId}
// Products:
// ${formatProductsForEmail(order.products)}

// Total: ${order.totalAmt ?? order.subTotalAmt ?? 0}
// Customer Name: ${customerName}
// Customer Email: ${customerEmail}
// Customer Phone: ${customerPhone}
// Customer Address:
// ${addressText}
// ${order.is_guest ? "GUEST ORDER: Yes" : ""}
// `.trim();

//     await sendEmailWithFallback({
//       to: ADMIN_RECEIVE_EMAIL,
//       subject,
//       text,
//       fromName: customerName,
//       fromEmail: ADMIN_EMAIL,
//       replyTo: customerEmail !== "N/A" ? customerEmail : undefined,
//     });
//   }
// }

// export async function sendOrderNotificationToCustomer(order) {
//   if (!order) return;

//   const addressObj = await resolveAddressObject(order);
//   const { name, email, phone } = resolveCustomerContact(order, addressObj);

//   const subject = `Order Confirmation: ${order.orderId ?? order._id ?? ""}`;
//   const body = `
// Hi ${name},

// Thank you for your order! We have received it successfully.

// ${formatOrderEmailForCustomer(order, addressObj)}

// If you have any questions, please reply to this email.

// Thank you for shopping with us!
// `.trim();

//   if (email) {
//     await sendEmailWithFallback({
//       to: email,
//       subject,
//       text: body,
//       fromName: BRAND_NAME,
//       fromEmail: ADMIN_EMAIL,
//       replyTo: SUPPORT_EMAIL || undefined,
//     });
//   }

//   if (phone) {
//     const whatsappBody = `Hi ${name}, we received your order ${
//       order.orderId ?? order._id ?? ""
//     }. Total: ${order.totalAmt ?? order.subTotalAmt ?? 0}. Thank you for shopping with us!`;
//     await sendWhatsAppMessage({ to: phone, body: whatsappBody });
//   }
// }

// export async function sendPayunitPaymentNotification({
//   orderId,
//   transactionId,
//   amount,
//   currency = "XAF",
//   status,
//   channel,
//   customerName,
//   customerEmail,
//   customerPhone,
// } = {}) {
//   const resolvedOrderId = orderId ?? transactionId ?? "N/A";
//   const resolvedStatus = status ?? "UNKNOWN";
//   const channelLabel = channel ?? "Payunit";

//   const adminSubject = `Payment ${resolvedStatus}: ${resolvedOrderId}`;
//   const adminBody = `
// Payment Update (Payunit)

// Order ID: ${resolvedOrderId}
// Transaction ID: ${transactionId ?? "N/A"}
// Status: ${resolvedStatus}
// Channel: ${channelLabel}
// Amount: ${amount ?? "N/A"} ${currency}

// Customer Name: ${customerName ?? "N/A"}
// Customer Email: ${customerEmail ?? "N/A"}
// Customer Phone: ${customerPhone ?? "N/A"}
// `.trim();

//   if (ADMIN_RECEIVE_EMAIL) {
//     await sendEmailWithFallback({
//       to: ADMIN_RECEIVE_EMAIL,
//       subject: adminSubject,
//       text: adminBody,
//       fromName: "Payments Robot",
//       fromEmail: ADMIN_EMAIL,
//     });
//   }

//   if (customerEmail) {
//     const customerSubject = `Payment ${resolvedStatus}: ${resolvedOrderId}`;
//     const customerBody = `
// Hi ${customerName ?? "Customer"},

// We have received your payment.

// Order ID: ${resolvedOrderId}
// Status: ${resolvedStatus}
// Channel: ${channelLabel}
// Amount: ${amount ?? "N/A"} ${currency}

// Thank you for shopping with us!
// `.trim();

//     await sendEmailWithFallback({
//       to: customerEmail,
//       subject: customerSubject,
//       text: customerBody,
//       fromName: BRAND_NAME,
//       fromEmail: ADMIN_EMAIL,
//       replyTo: SUPPORT_EMAIL || undefined,
//     });
//   }

//   if (customerPhone) {
//     const whatsappBody = `Hi ${customerName ?? "Customer"}, your payment (${resolvedStatus}) for order ${resolvedOrderId} was received. Amount: ${amount ?? "N/A"} ${currency}. Thank you!`;
//     await sendWhatsAppMessage({ to: customerPhone, body: whatsappBody });
//   }
// }

// export async function sendDeliveryConfirmationNotification(order) {
//   if (!order) return;

//   const customerEmail =
//     order.contact_info?.customer_email ??
//     order.delivery_address?.customer_email ??
//     null;
//   const customerPhone =
//     order.contact_info?.mobile ?? order.delivery_address?.mobile ?? null;
//   const customerName =
//     order.contact_info?.name ??
//     order.delivery_address?.name ??
//     "Valued Customer";
//   const orderId = order.orderId ?? order._id;

//   const emailSubject = `Delivery Confirmation: ${orderId}`;
//   const emailBody = `
// Hi ${customerName},

// Great news! Your order ${orderId} has been successfully delivered.

// If you have any questions or concerns, simply reply to this email or contact support.

// Thank you for shopping with us!
// `.trim();

//   if (customerEmail) {
//     await sendEmailWithFallback({
//       to: customerEmail,
//       subject: emailSubject,
//       text: emailBody,
//       fromName: BRAND_NAME,
//       fromEmail: ADMIN_EMAIL,
//       replyTo: SUPPORT_EMAIL || undefined,
//     });
//   }

//   if (customerPhone) {
//     const whatsappBody = `Hi ${customerName}, your order ${orderId} has just been delivered. Thank you for shopping with us!`;
//     await sendWhatsAppMessage({ to: customerPhone, body: whatsappBody });
//   }
// }



import nodemailer from "nodemailer";
import twilio from "twilio";
import sendEmail from "../config/sendEmail.js";
import AddressModel from "../models/address.model.js";
import UserModel from "../models/user.model.js";
import { code128ToRects } from "../../lib/code128.js";

const ADMIN_EMAIL = process.env.ADMIN_EMAIL;
const ADMIN_EMAIL_PASS = process.env.ADMIN_EMAIL_PASS;
const ADMIN_RECEIVE_EMAIL = process.env.ADMIN_RECEIVE_EMAIL;
const BRAND_NAME = process.env.BRAND_NAME ?? "Customer Service";
const SUPPORT_EMAIL =
  process.env.SUPPORT_EMAIL || ADMIN_EMAIL || ADMIN_RECEIVE_EMAIL;

function extractEmailAddress(input) {
  if (!input) return null;
  const match = input.match(/<([^>]+)>/);
  if (match) return match[1];
  if (input.includes("@")) return input;
  return null;
}

const RESEND_SENDER_EMAIL =
  extractEmailAddress(process.env.RESEND_SENDER) ?? "onboarding@resend.dev";

const MAIL_TIMEOUT_MS = Number(process.env.MAIL_TIMEOUT_MS ?? 12000);

export const transporter = nodemailer.createTransport({
  service: "Gmail",
  auth: {
    user: ADMIN_EMAIL,
    pass: ADMIN_EMAIL_PASS,
  },
  connectionTimeout: MAIL_TIMEOUT_MS,
  greetingTimeout: MAIL_TIMEOUT_MS,
  socketTimeout: MAIL_TIMEOUT_MS + 3000,
});

const canUseNodemailer = Boolean(ADMIN_EMAIL) && Boolean(ADMIN_EMAIL_PASS);
const canUseResend = Boolean(process.env.RESEND_API);

const canUseTwilio =
  Boolean(process.env.TWILIO_ACCOUNT_SID) &&
  Boolean(process.env.TWILIO_AUTH_TOKEN) &&
  Boolean(process.env.TWILIO_WHATSAPP_FROM);

let twilioClient = null;
if (canUseTwilio) {
  twilioClient = twilio(
    process.env.TWILIO_ACCOUNT_SID,
    process.env.TWILIO_AUTH_TOKEN
  );
}

const isLikelyObjectId = (value) =>
  typeof value === "string" && /^[a-f\d]{24}$/i.test(value);

const pickOrderAddressCandidate = (order) => {
  if (!order) return null;

  if (order.delivery_address) {
    return order.delivery_address;
  }

  if (order.metadata?.guest_delivery_address) {
    return order.metadata.guest_delivery_address;
  }

  if (order.contact_info?.address_snapshot) {
    return order.contact_info.address_snapshot;
  }

  return null;
};

function normaliseWhatsAppPhone(phone) {
  if (!phone) return null;

  const sanitized = phone.replace(/[^\d+]/g, "");
  if (!sanitized) return null;

  if (sanitized.startsWith("+")) {
    return sanitized;
  }

  const defaultCode = process.env.DEFAULT_WHATSAPP_COUNTRY_CODE ?? "";
  if (defaultCode.startsWith("+")) {
    return `${defaultCode}${sanitized}`;
  }
  if (defaultCode) {
    return `+${defaultCode}${sanitized}`;
  }

  return null;
}

async function sendWhatsAppMessage({ to, body }) {
  if (!twilioClient) {
    console.info(
      "sendWhatsAppMessage: Twilio not configured, skipping WhatsApp notification."
    );
    return;
  }

  const recipient = normaliseWhatsAppPhone(to);
  if (!recipient) {
    console.warn(
      "sendWhatsAppMessage: invalid phone number, skipping WhatsApp notification."
    );
    return;
  }

  try {
    await twilioClient.messages.create({
      from: `whatsapp:${process.env.TWILIO_WHATSAPP_FROM}`,
      to: `whatsapp:${recipient}`,
      body,
    });
  } catch (error) {
    console.error("sendWhatsAppMessage: failed to send WhatsApp message", error?.stack || error?.message || String(error));
  }
}

function withTimeout(promise, ms, label = "timeout") {
  let timer = null;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(label)), ms);
  });

  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

async function sendWithNodemailer({
  recipients,
  subject,
  text,
  html,
  replyTo,
  fromName,
  fromEmail,
}) {
  if (!canUseNodemailer) {
    return { ok: false, skipped: true, reason: "Nodemailer not configured" };
  }

  try {
    await withTimeout(
      transporter.sendMail({
        from: `"${fromName}" <${fromEmail}>`,
        to: recipients,
        subject,
        text,
        html,
        replyTo,
      }),
      MAIL_TIMEOUT_MS,
      "Nodemailer timeout"
    );
    return { ok: true };
  } catch (error) {
    return { ok: false, error };
  }
}

async function sendWithResend({
  recipients,
  subject,
  text,
  html,
  replyTo,
  fromName,
}) {
  if (!canUseResend) {
    return { ok: false, skipped: true, reason: "Resend not configured" };
  }

  const resendFrom = `${fromName} <${RESEND_SENDER_EMAIL}>`;

  try {
    const resendResult = await sendEmail({
      sendTo: recipients,
      subject,
      html,
      text,
      replyTo,
      from: resendFrom,
    });

    if (resendResult?.success) {
      return { ok: true };
    }

    return { ok: false, error: resendResult?.error || "Resend failed" };
  } catch (error) {
    return { ok: false, error };
  }
}

async function sendEmailWithFallback({
  to,
  subject,
  text,
  html,
  replyTo,
  fromName,
  fromEmail,
}) {
  const recipients = Array.isArray(to)
    ? to.filter(Boolean)
    : [to].filter(Boolean);

  if (!recipients.length) {
    console.warn("sendEmailWithFallback: no recipients provided");
    return false;
  }

  const resolvedFromName = fromName ?? BRAND_NAME;
  const resolvedFromEmail = fromEmail ?? ADMIN_EMAIL;
  const plainText = text && text.trim().length ? text : undefined;
  const htmlBody =
    html ??
    (plainText
      ? `<pre style="white-space:pre-wrap">${plainText}</pre>`
      : undefined);

  const nodemailerResult = await sendWithNodemailer({
    recipients,
    subject,
    text: plainText,
    html: htmlBody,
    replyTo,
    fromName: resolvedFromName,
    fromEmail: resolvedFromEmail,
  });

  if (nodemailerResult.ok) {
    return true;
  }

  if (!nodemailerResult.skipped) {
    console.warn(
      "sendEmailWithFallback: Nodemailer failed, attempting Resend fallback."
    );
  }

  const resendResult = await sendWithResend({
    recipients,
    subject,
    text: plainText,
    html: htmlBody,
    replyTo,
    fromName: resolvedFromName,
  });

  if (resendResult.ok) {
    return true;
  }

  if (!resendResult.skipped) {
    console.error("sendEmailWithFallback: Resend failed", resendResult.error);
  }

  return false;
}

function formatProductsForEmail(products = []) {
  if (!Array.isArray(products) || !products.length) {
    return "No products listed.";
  }

  return products
    .map((prod, idx) => {
      const images = Array.isArray(prod.product_details?.image)
        ? prod.product_details.image.join(", ")
        : prod.product_details?.image ?? "N/A";

      return `#${idx + 1}
  Product: ${prod.product_details?.name ?? "N/A"}
  Qty: ${prod.quantity ?? 0}
  Price: ${prod.price ?? 0}
  Images: ${images}`.trim();
    })
    .join("\n\n");
}

function formatAddress(addressInput) {
  if (!addressInput) return "N/A";

  if (typeof addressInput === "string") {
    return addressInput;
  }

  const addressLine =
    addressInput.address_line ??
    addressInput.addressLine ??
    addressInput.street ??
    "";

  const cityState = [addressInput.city, addressInput.state]
    .filter(Boolean)
    .join(", ");

  const countryZip = [addressInput.country, addressInput.pincode]
    .filter(Boolean)
    .join(" ");

  const lines = [
    addressLine,
    cityState,
    countryZip,
    addressInput.landmark ? `Landmark: ${addressInput.landmark}` : null,
    addressInput.mobile ? `Mobile: ${addressInput.mobile}` : null,
  ].filter(Boolean);

  return lines.length ? lines.join("\n") : "N/A";
}

async function resolveAddressObject(order) {
  let addressObj = pickOrderAddressCandidate(order);

  if (
    addressObj &&
    typeof addressObj === "string" &&
    isLikelyObjectId(addressObj)
  ) {
    try {
      addressObj = await AddressModel.findById(addressObj).lean();
    } catch (error) {
      console.error("resolveAddressObject: failed to look up address by id", error?.stack || error?.message || String(error));
      addressObj = null;
    }
  }

  return addressObj;
}

async function resolveCustomerContact(order, addressObj) {
  const addressFallback =
    addressObj ??
    order?.metadata?.guest_delivery_address ??
    order?.contact_info?.address_snapshot ??
    null;

  let name =
    addressFallback?.name ??
    order?.contact_info?.name ??
    order?.customer?.name ??
    "Customer";

  let email =
    order?.contact_info?.customer_email ??
    order?.contact_info?.email ??
    addressFallback?.customer_email ??
    order?.customer?.email ??
    null;

  let phone =
    order?.contact_info?.mobile ??
    order?.contact_info?.phone ??
    addressFallback?.mobile ??
    order?.customer?.phone ??
    null;

  if (!email && order?.userId) {
    try {
      const user = await UserModel.findById(order.userId)
        .select("email name mobile phone")
        .lean();

      if (user) {
        email = user.email ?? email;
        name = name ?? user.name ?? "Customer";
        phone = phone ?? user.mobile ?? user.phone ?? null;
      }
    } catch (error) {
      console.error("resolveCustomerContact: user lookup failed", error?.stack || error?.message || String(error));
    }
  }

  return { name, email, phone };
}

function formatOrderEmailForCustomer(order, addressObj) {
  const addressText = formatAddress(
    addressObj ??
      order?.metadata?.guest_delivery_address ??
      order?.contact_info?.address_snapshot
  );
  const paymentStatus =
    order?.payment_status ?? order?.paymentStatus ?? "Processing";
  const paymentMethod =
    order?.paymentMethod ??
    order?.payment_method ??
    (paymentStatus === "CASH ON DELIVERY" ? "Cash on Delivery" : "Online");

  return `
Order ID: ${order?.orderId ?? order?._id ?? "N/A"}
Payment Status: ${paymentStatus}
Payment Method: ${paymentMethod}

Products:
${formatProductsForEmail(order?.products)}

Total: ${order?.totalAmt ?? order?.subTotalAmt ?? 0}

Delivery Address:
${addressText}
`.trim();
}

const STORE_NAME = process.env.BRAND_NAME || "Essentialist Makeup Store";
const STORE_URL = stripTrailingSlashLocal(
  process.env.FRONTEND_URL || process.env.NEXT_PUBLIC_SITE_URL || "https://esmakeupstore.com"
);
const ADMIN_DASHBOARD_URL = `${STORE_URL}/dashboard`;
const STORE_LOGO_URL = `${STORE_URL}/assets/logo-mark.png`;

function stripTrailingSlashLocal(value = "") {
  return value.toString().trim().replace(/\/+$/, "");
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatMoneyHtml(value, currency = "XAF") {
  const amount = Number(value ?? 0) || 0;
  try {
    return new Intl.NumberFormat("fr-CM", {
      style: "currency",
      currency,
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return `${amount.toLocaleString("fr-CM")} ${currency}`;
  }
}

// A real, scannable Code128 barcode of the order number — same encoder the
// on-site ReceiptPrinter component uses, so it's not just a decorative
// pattern in either place.
function renderReceiptBarcodeSvg(orderNumber) {
  const { rects, totalWidth } = code128ToRects(orderNumber, 2);
  const bars = rects
    .map((r) => `<rect x="${r.x}" width="${r.width}" height="34" fill="#2a2926"/>`)
    .join("");
  return `<svg viewBox="0 0 ${totalWidth} 34" preserveAspectRatio="none" role="presentation" style="display:block;width:100%;height:34px;margin-top:16px;">${bars}</svg>`;
}

// The component's dashed `my-3 border-t border-dashed border-[#2a2926]/35`
// rule, reproduced as a div since email clients don't apply Tailwind.
function renderReceiptRule() {
  return `<div style="margin:12px 0;border-top:1px dashed rgba(42,41,38,0.35);font-size:0;line-height:0;">&nbsp;</div>`;
}

// The component's `flex justify-between` line — label left, value right,
// tabular numerals — as a two-cell table row (email HTML has no flexbox).
function renderReceiptLine(left, right, { bold = false, size } = {}) {
  const weight = bold ? "font-weight:700;" : "";
  const fontSize = size ? `font-size:${size}px;` : "";
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="${weight}${fontSize}">${left}</td><td align="right" style="${weight}${fontSize}font-variant-numeric:tabular-nums;white-space:nowrap;padding-left:12px;">${right}</td></tr></table>`;
}

// Raw, unformatted number (the component's `plain()` = toFixed(2)); used
// for line items, as opposed to the Intl-formatted currency on the total.
function plainNumber(value) {
  return Math.round(Number(value) || 0).toLocaleString("fr-CM");
}

function renderReceiptItemLines(items = []) {
  if (!items.length) {
    return `<p style="margin:0;">No products recorded.</p>`;
  }
  return items
    .map((item) => {
      const qty = Number(item.quantity ?? 1) || 1;
      const lineTotal = qty * (Number(item.price) || 0);
      const label = item.image
        ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
            <td style="padding-right:8px;vertical-align:middle;">
              <img src="${escapeHtml(item.image)}" width="28" height="28" alt="" style="display:block;border-radius:4px;object-fit:cover;border:1px solid rgba(42,41,38,0.2);" />
            </td>
            <td style="vertical-align:middle;">${qty} ${escapeHtml(item.name)}</td>
          </tr></table>`
        : `${qty} ${escapeHtml(item.name)}`;
      return renderReceiptLine(label, plainNumber(lineTotal));
    })
    .join("");
}

// Renders the receipt exactly as the ReceiptPrinter component's paper does:
// same gradient, same dashed rule color/opacity, same sans-serif store-name
// styling, same monospace body, same tabular item rows, same bold 17px
// total, same inline-SVG barcode math. No logo, no extra letterhead — the
// component itself has neither, so this doesn't invent any.
function renderPaperReceiptHtml({
  store,
  address,
  date,
  orderNumber,
  table,
  message,
  items = [],
  taxRate = 0,
  currency = "XAF",
  ctaLabel,
  ctaUrl,
  logoUrl,
  letterhead,
  detailsRows,
  footerNote,
}) {
  const subtotal = items.reduce(
    (sum, item) => sum + (Number(item.price) || 0) * (item.quantity ?? 1),
    0
  );
  const tax = Math.round(subtotal * taxRate * 100) / 100;
  const total = subtotal + tax;

  // The component's paper background, literally: bg-[linear-gradient(180deg,
  // #f3eee2,#fffdf8_40%,#f7f3e8)]. No substitute image, no alternate
  // fallback color invented — just that gradient, same as the component.
  const PAPER_GRADIENT = "linear-gradient(180deg,#f3eee2,#fffdf8 40%,#f7f3e8)";

  const body = `
<div class="receipt-bg" style="background:#f2ede4;padding:32px 12px;" bgcolor="#f2ede4">
  <table role="presentation" width="320" cellpadding="0" cellspacing="0" border="0" align="center" bgcolor="#f3eee2" class="receipt-card" style="max-width:320px;margin:0 auto;background:${PAPER_GRADIENT};border-radius:2px;box-shadow:0 1px 1px rgba(40,30,10,0.2),0 16px 16px rgba(40,30,10,0.2);">
    <tr>
      <td class="receipt-paper" bgcolor="#f3eee2" style="padding:28px 20px 32px;font-family:'Courier New',Courier,monospace;font-size:12px;line-height:19px;color:#2a2926;background:${PAPER_GRADIENT};">
        ${
          logoUrl
            ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:0 0 8px;"><tr><td align="center">
          <img src="${escapeHtml(logoUrl)}" width="40" height="40" alt="" style="display:block;border-radius:10px;" />
        </td></tr></table>`
            : ""
        }
        <p style="margin:0;text-align:center;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:19px;font-weight:700;line-height:24px;letter-spacing:-0.03em;">${escapeHtml(store)}</p>
        <p style="margin:2px 0 0;text-align:center;">${escapeHtml(address)}</p>
        ${
          letterhead
            ? `<p style="margin:10px 0 0;text-align:center;font-size:10px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#c3176a;">${escapeHtml(letterhead)}</p>`
            : ""
        }
        ${renderReceiptRule()}
        ${renderReceiptLine(`Order ${escapeHtml(orderNumber)}`, escapeHtml(table))}
        <p style="margin:0;">${escapeHtml(date)}</p>
        ${renderReceiptRule()}
        ${renderReceiptItemLines(items)}
        ${renderReceiptRule()}
        ${renderReceiptLine("Subtotal", plainNumber(subtotal))}
        ${renderReceiptLine(`Tax ${+(taxRate * 100).toFixed(2)}%`, plainNumber(tax))}
        <div style="margin-top:6px;">
          ${renderReceiptLine("Total", `<span style="letter-spacing:-0.03em;">${formatMoneyHtml(total, currency)}</span>`, { bold: true, size: 17 })}
        </div>
        ${
          Array.isArray(detailsRows) && detailsRows.length
            ? `${renderReceiptRule()}${detailsRows
                .map((row) => renderReceiptLine(escapeHtml(row.label), escapeHtml(row.value)))
                .join("")}`
            : ""
        }
        ${renderReceiptBarcodeSvg(orderNumber)}
        <p style="margin:4px 0 0;text-align:center;font-size:10px;letter-spacing:0.08em;color:rgba(42,41,38,0.6);">${escapeHtml(orderNumber)}</p>
        <p style="margin:8px 0 0;text-align:center;">${escapeHtml(message)}</p>
        ${
          ctaLabel && ctaUrl
            ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:14px auto 0;">
          <tr><td style="border:1px dashed rgba(42,41,38,0.5);border-radius:8px;padding:7px 14px;">
            <a href="${escapeHtml(ctaUrl)}" style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#2a2926;text-decoration:none;font-weight:700;font-size:12px;">${escapeHtml(ctaLabel)}</a>
          </td></tr>
        </table>`
            : ""
        }
        ${
          footerNote
            ? `<p style="margin:10px 0 0;text-align:center;font-size:9px;letter-spacing:0.1em;color:rgba(42,41,38,0.45);">${escapeHtml(footerNote)}</p>`
            : ""
        }
      </td>
    </tr>
  </table>
</div>`;

  // Gmail's mobile apps auto-"dark mode" an email by inverting a light
  // background + dark text pattern like this receipt's. The standard
  // `color-scheme`/`supported-color-schemes` meta tags are NOT honored by
  // the Gmail Android/iOS apps (only by Apple Mail / Outlook.com), so they're
  // kept here only as a no-cost fallback for clients that do respect them.
  // The technique that actually works in Gmail's apps exploits its own
  // rendering markup: Gmail wraps every message body in `<u></u><div
  // class="body">`, so a `u + .body ...` selector in a <style> block only
  // ever matches *inside Gmail*, letting us force the real styling back
  // without touching any other client (see Litmus/Email on Acid's Gmail
  // dark mode guidance). The color forced back here is the component's own
  // gradient, not a substitute flat color.
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<meta name="color-scheme" content="light only" />
<meta name="supported-color-schemes" content="light only" />
<style>
  :root { color-scheme: light only; supported-color-schemes: light only; }
  body, .receipt-bg { background: #f2ede4 !important; }
  .receipt-card, .receipt-paper { background: ${PAPER_GRADIENT} !important; }
  .receipt-paper, .receipt-paper * { color: #2a2926 !important; }
  table, td { border-collapse: collapse; }
  /* Gmail app-specific override — see comment above. */
  u + .body .receipt-bg { background: #f2ede4 !important; }
  u + .body .receipt-card, u + .body .receipt-paper { background: ${PAPER_GRADIENT} !important; }
  u + .body .receipt-paper, u + .body .receipt-paper * { color: #2a2926 !important; }
</style>
</head>
<body class="body" style="margin:0;padding:0;background:#f2ede4;">
${body.trim()}
</body>
</html>`;
}

// Pulls the fields the paper receipt needs out of the authoritative order
// record. Built only from DB-confirmed order data passed in by the caller —
// never from client-submitted values.
function buildOrderReceiptEmailHtml(
  order,
  { table, message, ctaLabel, ctaUrl, logoUrl, letterhead, detailsRows, footerNote } = {}
) {
  const currency = order.currency ?? "XAF";
  const orderNumber = order.orderId ?? String(order._id ?? "");
  const items =
    Array.isArray(order.products) && order.products.length
      ? order.products.map((p) => {
          const image = Array.isArray(p?.product_details?.image)
            ? p.product_details.image[0]
            : p?.product_details?.image;
          return {
            name: p?.product_details?.name ?? "Item",
            quantity: Number(p?.quantity ?? 1) || 1,
            price: Number(p?.price ?? p?.product_details?.price ?? 0) || 0,
            image: image || null,
          };
        })
      : [];
  const date = new Date(order.createdAt ?? Date.now()).toLocaleString("en-GB", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  return renderPaperReceiptHtml({
    store: STORE_NAME,
    address: "Bonamoussadi, Carrefour Maçon, Douala",
    date,
    orderNumber,
    table,
    message,
    items,
    taxRate: 0,
    currency,
    ctaLabel,
    ctaUrl,
    logoUrl,
    letterhead,
    detailsRows,
    footerNote,
  });
}

export async function sendOrderNotificationToAdmin(orderArray = [], overrides = {}) {
  if (!ADMIN_RECEIVE_EMAIL) {
    console.warn(
      "sendOrderNotificationToAdmin: ADMIN_RECEIVE_EMAIL is not set, skipping email notifications."
    );
    return;
  }

  for (const order of orderArray) {
    const addressObj = await resolveAddressObject(order);
    const addressText = formatAddress(addressObj);

    const customerName =
      addressObj?.name ??
      order.contact_info?.name ??
      order.metadata?.guest_delivery_address?.name ??
      "Customer";

    const customerEmail =
      order.contact_info?.customer_email ??
      addressObj?.customer_email ??
      order.metadata?.guest_delivery_address?.customer_email ??
      "N/A";

    const customerPhone =
      order.contact_info?.mobile ??
      addressObj?.mobile ??
      order.metadata?.guest_delivery_address?.mobile ??
      "N/A";

    const subject = `${
      order.is_guest ? "[GUEST] " : ""
    }New Order: ${order.orderId}`;
    const text = `
Order ID: ${order.orderId}
Products:
${formatProductsForEmail(order.products)}

Total: ${order.totalAmt ?? order.subTotalAmt ?? 0}
Customer Name: ${customerName}
Customer Email: ${customerEmail}
Customer Phone: ${customerPhone}
Customer Address:
${addressText}
${order.is_guest ? "GUEST ORDER: Yes" : ""}
`.trim();

    const channelLabel =
      overrides.channelLabel ??
      order.metadata?.payunit?.channelLabel ??
      order.paymentMethod ??
      "Payunit";

    const html = buildOrderReceiptEmailHtml(order, {
      table: channelLabel,
      message: order.is_guest ? "Guest order" : "New sale",
      ctaLabel: `Open in ${STORE_NAME} Admin \u2192`,
      ctaUrl: ADMIN_DASHBOARD_URL,
      logoUrl: STORE_LOGO_URL,
      letterhead: `Internal notification \u2022 ${order.is_guest ? "Guest order" : "New sale"}`,
      detailsRows: [
        { label: "Customer", value: customerName },
        { label: "Email", value: customerEmail },
        { label: "Order ID", value: order.orderId ?? String(order._id ?? "") },
      ],
      footerNote: "* AUTOMATED ORDER DISPATCH *",
    });

    await sendEmailWithFallback({
      to: ADMIN_RECEIVE_EMAIL,
      subject,
      text,
      html,
      fromName: customerName,
      fromEmail: ADMIN_EMAIL,
      replyTo: customerEmail !== "N/A" ? customerEmail : undefined,
    });
  }
}

export async function sendOrderNotificationToCustomer(order) {
  if (!order) return;

  const addressObj = await resolveAddressObject(order);
  const { name, email, phone } = await resolveCustomerContact(order, addressObj);

  const subject = `Order Confirmation: ${order.orderId ?? order._id ?? ""}`;
  const body = `
Hi ${name},

Thank you for your order! We have received it successfully.

${formatOrderEmailForCustomer(order, addressObj)}

If you have any questions, please reply to this email.

Thank you for shopping with us!
`.trim();

  if (email) {
    const orderViewUrl =
      order.is_guest && order.integrityToken
        ? `${STORE_URL}/success?orderId=${encodeURIComponent(order.orderId ?? "")}&token=${encodeURIComponent(order.integrityToken)}`
        : `${STORE_URL}/orders`;

    const html = buildOrderReceiptEmailHtml(order, {
      table:
        order.paymentMethod ??
        (order.payment_status === "CASH ON DELIVERY" ? "Cash on Delivery" : "Online"),
      message: "Thank you for shopping with us",
      ctaLabel: "View my order \u2192",
      ctaUrl: orderViewUrl,
      logoUrl: STORE_LOGO_URL,
    });

    await sendEmailWithFallback({
      to: email,
      subject,
      text: body,
      html,
      fromName: BRAND_NAME,
      fromEmail: ADMIN_EMAIL,
      replyTo: SUPPORT_EMAIL || undefined,
    });
  }

  if (phone) {
    const whatsappBody = `Hi ${name}, we received your order ${
      order.orderId ?? order._id ?? ""
    }. Total: ${order.totalAmt ?? order.subTotalAmt ?? 0}. Thank you for shopping with us!`;
    await sendWhatsAppMessage({ to: phone, body: whatsappBody });
  }
}

export async function sendPayunitPaymentNotification({
  orderId,
  transactionId,
  amount,
  currency = "XAF",
  status,
  channel,
  customerName,
  customerEmail,
  customerPhone,
} = {}) {
  const resolvedOrderId = orderId ?? transactionId ?? "N/A";
  const resolvedStatus = status ?? "UNKNOWN";
  const channelLabel = channel ?? "Payunit";

  const adminSubject = `Payment ${resolvedStatus}: ${resolvedOrderId}`;
  const adminBody = `
Payment Update (Payunit)

Order ID: ${resolvedOrderId}
Transaction ID: ${transactionId ?? "N/A"}
Status: ${resolvedStatus}
Channel: ${channelLabel}
Amount: ${amount ?? "N/A"} ${currency}

Customer Name: ${customerName ?? "N/A"}
Customer Email: ${customerEmail ?? "N/A"}
Customer Phone: ${customerPhone ?? "N/A"}
`.trim();

  if (ADMIN_RECEIVE_EMAIL) {
    await sendEmailWithFallback({
      to: ADMIN_RECEIVE_EMAIL,
      subject: adminSubject,
      text: adminBody,
      fromName: "Payments Robot",
      fromEmail: ADMIN_EMAIL,
    });
  }

  if (customerEmail) {
    const customerSubject = `Payment ${resolvedStatus}: ${resolvedOrderId}`;
    const customerBody = `
Hi ${customerName ?? "Customer"},

We have received your payment.

Order ID: ${resolvedOrderId}
Status: ${resolvedStatus}
Channel: ${channelLabel}
Amount: ${amount ?? "N/A"} ${currency}

Thank you for shopping with us!
`.trim();

    await sendEmailWithFallback({
      to: customerEmail,
      subject: customerSubject,
      text: customerBody,
      fromName: BRAND_NAME,
      fromEmail: ADMIN_EMAIL,
      replyTo: SUPPORT_EMAIL || undefined,
    });
  }

  if (customerPhone) {
    const whatsappBody = `Hi ${customerName ?? "Customer"}, your payment (${resolvedStatus}) for order ${resolvedOrderId} was received. Amount: ${amount ?? "N/A"} ${currency}. Thank you!`;
    await sendWhatsAppMessage({ to: customerPhone, body: whatsappBody });
  }
}

export async function sendDeliveryConfirmationNotification(order) {
  if (!order) return;

  const addressObj = await resolveAddressObject(order);
  const customerEmail =
    order.contact_info?.customer_email ??
    addressObj?.customer_email ??
    null;
  const customerPhone =
    order.contact_info?.mobile ??
    addressObj?.mobile ??
    null;
  const customerName =
    order.contact_info?.name ??
    addressObj?.name ??
    "Valued Customer";
  const orderId = order.orderId ?? order._id;

  const emailSubject = `Delivery Confirmation: ${orderId}`;
  const emailBody = `
Hi ${customerName},

Great news! Your order ${orderId} has been successfully delivered.

If you have any questions or concerns, simply reply to this email or contact support.

Thank you for shopping with us!
`.trim();

  if (customerEmail) {
    await sendEmailWithFallback({
      to: customerEmail,
      subject: emailSubject,
      text: emailBody,
      fromName: BRAND_NAME,
      fromEmail: ADMIN_EMAIL,
      replyTo: SUPPORT_EMAIL || undefined,
    });
  }

  if (customerPhone) {
    const whatsappBody = `Hi ${customerName}, your order ${orderId} has just been delivered. Thank you for shopping with us!`;
    await sendWhatsAppMessage({ to: customerPhone, body: whatsappBody });
  }
}