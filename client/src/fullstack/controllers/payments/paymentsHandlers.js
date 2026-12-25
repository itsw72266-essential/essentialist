import mongoose from "mongoose";
import { getPayunitClient, payunitCollections } from "../../config/payunit.js";
import AddressModel from "../../models/address.model.js";
import OrderModel from "../../models/order.model.js";
import CartProductModel from "../../models/cartproduct.model.js";
import UserModel from "../../models/user.model.js";
import {
  ensureIntegrityProof,
  formatOrderForClient,
  sanitizeGuestAddress,
  sanitizeGuestContact,
  resolveGuestOrderProducts,
  resolveAuthoritativeOrderProducts,
  buildInitialDeliveryTimeline,
  getTimelineActor,
  ORDER_DEFAULT_CURRENCY,
} from "../order/handlers.js";
import {
  sendPayunitPaymentNotification,
  sendOrderNotificationToAdmin,
  sendOrderNotificationToCustomer,
} from "../../lib/mail.js";

function runInBackground(label, task) {
  setImmediate(() => {
    Promise.resolve()
      .then(task)
      .catch((error) => console.error(`[bg:${label}]`, error?.stack || error?.message || String(error)));
  });
}

// Sends the "payment received" emails (admin + customer) exactly once per
// order, however the success is detected: the Payunit webhook, or the
// frontend polling the order-status endpoint after redirect. Polling is the
// path a Mobile Money (MTN/Orange) payment actually confirms through when
// the webhook can't reach this server (e.g. no public notify_url in dev),
// so without this guard a MoMo payment could complete with no email sent.
async function notifyPayunitSuccessIfNeeded(orderWithProof, overrides = {}) {
  if (!orderWithProof?._id) return orderWithProof;

  // Idempotency: the webhook and the order-status poll can both observe the
  // same success at nearly the same time, so a read-then-write guard (read
  // the flag, then set it) is a race — two concurrent callers can both read
  // "not yet notified" before either writes. Claim the notification
  // atomically with a single conditional update: only the request whose
  // update actually matches a document (i.e. the flag was still unset) goes
  // on to send email. Every other concurrent/duplicate call — including a
  // retried webhook delivery — gets `null` back and returns immediately.
  const claimed = await OrderModel.findOneAndUpdate(
    {
      _id: orderWithProof._id,
      "metadata.notifications.orderEmailSentAt": { $exists: false },
    },
    { $set: { "metadata.notifications.orderEmailSentAt": new Date() } }
  );
  if (!claimed) return orderWithProof;

  await sendOrderNotificationToAdmin([orderWithProof], overrides);
  await sendOrderNotificationToCustomer(orderWithProof);

  await sendPayunitPaymentNotification({
    orderId: orderWithProof.orderId,
    transactionId:
      overrides.transactionId ?? orderWithProof.metadata?.payunit?.transactionId,
    amount: overrides.amount ?? orderWithProof.totalAmt,
    currency: overrides.currency ?? orderWithProof.currency ?? "XAF",
    status: overrides.status ?? orderWithProof.payment_status,
    channel:
      overrides.channelLabel ??
      orderWithProof.metadata?.payunit?.channelLabel ??
      "Payunit",
    customerName: orderWithProof.contact_info?.name,
    customerEmail: orderWithProof.contact_info?.customer_email,
    customerPhone: orderWithProof.contact_info?.mobile,
  });

  return orderWithProof;
}

const stripTrailingSlash = (value = "") =>
  value.toString().trim().replace(/\/+$/, "");

const FRONTEND_URL = stripTrailingSlash(
  process.env.FRONTEND_URL ||
    process.env.NEXT_PUBLIC_SITE_URL ||
    "https://esmakeupstore.com"
);

const BACKEND_URL = stripTrailingSlash(
  process.env.BACKEND_URL || process.env.API_URL
);

const PAYUNIT_NOTIFY_URL =
  process.env.PAYUNIT_NOTIFY_URL?.trim() ||
  (BACKEND_URL
    ? `${BACKEND_URL}/api/next/payments/webhook`
    : `${FRONTEND_URL}/api/next/payments/webhook`);

const ORDER_CURRENCY =
  ORDER_DEFAULT_CURRENCY && ORDER_DEFAULT_CURRENCY.length
    ? ORDER_DEFAULT_CURRENCY
    : "XAF";

const PAYUNIT_CHANNEL_LABEL = {
  CM_MTNMOMO: "MTN Mobile Money",
  CM_ORANGE: "Orange Money",
};

const PAYUNIT_SUCCESS = new Set([
  "SUCCESS",
  "SUCCESSFUL",
  "COMPLETED",
  "PAID",
  "APPROVED",
]);

const PAYUNIT_FAILED = new Set([
  "FAILED",
  "FAIL",
  "CANCELLED",
  "CANCELED",
  "EXPIRED",
  "TIMEOUT",
  "REJECTED",
  "DECLINED",
  "ERROR",
]);

const PAYUNIT_PENDING = new Set([
  "PENDING",
  "PROCESSING",
  "INITIATED",
  "CREATED",
  "WAITING",
]);

const TERMINAL_PAYMENT_STATUSES = new Set([
  "PAID",
  "SUCCESS",
  "SUCCESSFUL",
  "COMPLETED",
  "APPROVED",
  "FAILED",
  "CANCELLED",
  "CANCELED",
  "DECLINED",
  "REJECTED",
  "EXPIRED",
  "ERROR",
  "CASH ON DELIVERY",
]);

function getChannelLabel(code) {
  return PAYUNIT_CHANNEL_LABEL[code] ?? "Payunit";
}

function generateOrderId(customerType) {
  const prefix = customerType === "guest" ? "GUEST" : "ORD";
  return `${prefix}-${new mongoose.Types.ObjectId()}`;
}

function buildReturnUrl(orderId, integrityToken, text = "Payment") {
  const params = new URLSearchParams({ orderId, text });
  if (integrityToken) {
    params.set("token", integrityToken);
  }
  return `${FRONTEND_URL}/success?${params.toString()}`;
}

function validationError(message) {
  const error = new Error(message);
  error.statusCode = 400;
  return error;
}

// PayUnit's gateway occasionally bounces requests off its own CDN/edge
// (Cloudflare "error code: 1016", CloudFront 504s, etc.) and returns an
// HTML error page where JSON was expected. The SDK can't parse that and
// throws a generic "Unable to parse response body" error. Recognize that
// shape here so we can retry once and, failing that, surface a clean
// "try again" message instead of the raw parser error.
function isPayunitGatewayFailure(error) {
  const message = String(error?.message ?? "");
  if (/unable to parse response body/i.test(message)) return true;
  const status = error?.response?.status ?? error?.status;
  if (status === 502 || status === 503 || status === 504) return true;
  return false;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function validatePaymentBody(body = {}) {
  const { amount, list_items } = body;
  return (
    Number(amount) > 0 &&
    Array.isArray(list_items) &&
    list_items.length > 0
  );
}

function normalizePayunitStatus(rawStatus) {
  const rawUpper = String(rawStatus ?? "").trim().toUpperCase();
  if (PAYUNIT_SUCCESS.has(rawUpper))
    return { normalized: "SUCCESS", category: "success", rawUpper };
  if (PAYUNIT_FAILED.has(rawUpper))
    return { normalized: "FAILED", category: "failed", rawUpper };
  if (PAYUNIT_PENDING.has(rawUpper))
    return { normalized: "PENDING", category: "pending", rawUpper };
  return { normalized: rawUpper || "UNKNOWN", category: "unknown", rawUpper };
}

function mapPayunitPaymentStatusForDb({ category, rawUpper }) {
  if (category === "success") {
    if (rawUpper === "COMPLETED") return "COMPLETED";
    if (rawUpper === "SUCCESSFUL") return "SUCCESSFUL";
    if (rawUpper === "PAID") return "PAID";
    if (rawUpper === "APPROVED") return "APPROVED";
    return "SUCCESSFUL";
  }

  if (category === "failed") {
    if (rawUpper === "CANCELLED" || rawUpper === "CANCELED") return "CANCELLED";
    if (rawUpper === "DECLINED") return "DECLINED";
    if (rawUpper === "REJECTED") return "REJECTED";
    if (rawUpper === "EXPIRED") return "EXPIRED";
    if (rawUpper === "ERROR") return "ERROR";
    return "FAILED";
  }

  if (category === "pending") {
    if (
      rawUpper === "PROCESSING" ||
      rawUpper === "INITIATED" ||
      rawUpper === "CREATED" ||
      rawUpper === "WAITING"
    ) {
      return rawUpper;
    }
    return "PENDING";
  }

  return rawUpper || "UNKNOWN";
}

async function applyPayunitStatusUpdate({
  orderRecord,
  statusPayload,
  amount,
  currency,
  channel,
  channelLabel,
  transactionId,
  source = "webhook",
  rawPayload,
}) {
  if (!orderRecord) return { updated: false };

  const { normalized, category, rawUpper } = normalizePayunitStatus(statusPayload);
  const previousPayunitStatus = String(
    orderRecord?.metadata?.payunit?.status ?? ""
  ).toUpperCase();

  const currentPaymentStatus = String(orderRecord.payment_status ?? "").toUpperCase();
  const isAlreadyPaid =
    currentPaymentStatus === "PAID" ||
    currentPaymentStatus === "SUCCESSFUL" ||
    currentPaymentStatus === "COMPLETED" ||
    currentPaymentStatus === "APPROVED";

  if (isAlreadyPaid && category !== "success") {
    return { updated: false, isSuccess: true, isFailed: false };
  }

  const statusChanged = normalized !== previousPayunitStatus;

  const updatedMetadata = {
    ...(orderRecord.metadata ?? {}),
    payunit: {
      ...(orderRecord.metadata?.payunit ?? {}),
      status: normalized,
      rawStatus: rawUpper || orderRecord.metadata?.payunit?.rawStatus,
      transactionId: transactionId ?? orderRecord.metadata?.payunit?.transactionId,
      lastWebhookAt: new Date(),
      lastStatusSource: source,
      amount: amount ?? orderRecord.metadata?.payunit?.amount,
      currency: currency ?? orderRecord.metadata?.payunit?.currency ?? "XAF",
      channel,
      channelLabel,
      rawWebhook: rawPayload ?? orderRecord.metadata?.payunit?.rawWebhook,
    },
  };

  const updatePayload = { $set: { metadata: updatedMetadata } };
  let timelineEntry = null;

  if (category === "success") {
    const mappedStatus = mapPayunitPaymentStatusForDb({ category, rawUpper });
    updatePayload.$set.payment_status = mappedStatus;
    updatePayload.$set.paymentMethod = channelLabel ?? orderRecord.paymentMethod;
    updatePayload.$set.paymentId = transactionId ?? orderRecord.paymentId;
    if (
      orderRecord.totalAmt == null ||
      Number(orderRecord.totalAmt) === 0
    ) {
      updatePayload.$set.totalAmt = Number(amount ?? 0) || orderRecord.totalAmt;
    }
    timelineEntry = {
      status: "Payment Confirmed",
      note: `${channelLabel ?? "Payunit"} payment confirmed${
        transactionId ? ` (Txn ${transactionId})` : ""
      }`,
      timestamp: new Date(),
      updatedBy: getTimelineActor(orderRecord.userId),
    };
  } else if (category === "failed") {
    updatePayload.$set.payment_status = mapPayunitPaymentStatusForDb({
      category,
      rawUpper,
    });
    if (
      String(orderRecord.fulfillment_status ?? "").toUpperCase() !== "DELIVERED"
    ) {
      updatePayload.$set.fulfillment_status = "Canceled";
    }
    timelineEntry = {
      status: "Payment Failed",
      note: `${channelLabel ?? "Payunit"} payment failed (${
        rawUpper || "FAILED"
      })`,
      timestamp: new Date(),
      updatedBy: getTimelineActor(orderRecord.userId),
    };
  } else if (category === "pending") {
    if (!currentPaymentStatus || currentPaymentStatus === "PENDING") {
      updatePayload.$set.payment_status = mapPayunitPaymentStatusForDb({
        category,
        rawUpper,
      });
    }
  }

  if (timelineEntry && statusChanged) {
    updatePayload.$push = { deliveryTimeline: timelineEntry };
  }

  if (!statusChanged && !updatePayload.$set.payment_status) {
    await OrderModel.updateOne(
      { _id: orderRecord._id },
      { $set: { metadata: updatedMetadata } }
    );
    return { updated: false, isSuccess: category === "success", isFailed: category === "failed" };
  }

  await OrderModel.updateOne({ _id: orderRecord._id }, updatePayload);

  const refreshed = await OrderModel.findById(orderRecord._id)
    .populate("delivery_address")
    .lean();

  const orderWithProof = await ensureIntegrityProof(refreshed);

  return {
    updated: true,
    isSuccess: category === "success",
    isFailed: category === "failed",
    statusChanged,
    order: orderWithProof,
    normalizedStatus: normalized,
  };
}

async function initiatePayunitPayment({
  paymentChannel,
  body,
  customerType,
  notifyUrlOverride,
  returnUrlOverride,
  customFields = {},
}) {
  const client = getPayunitClient();
  if (!client) {
    const err = new Error("Payunit is not configured.");
    err.statusCode = 503;
    throw err;
  }

  const {
    amount,
    phone,
    order_id,
    email,
    name,
    notify_url = PAYUNIT_NOTIFY_URL,
    return_url = `${FRONTEND_URL}/success`,
  } = body;

  if (!phone || !String(phone).trim().length) {
    throw validationError("A valid mobile number is required for Payunit payments.");
  }

  const initiatePaymentPayload = {
    total_amount: amount,
    currency: "XAF",
    transaction_id: order_id,
    return_url: returnUrlOverride ?? return_url,
    notify_url: notifyUrlOverride ?? notify_url,
    payment_country: "CM",
    pay_with: paymentChannel,
    custom_fields: {
      order_id,
      customer_type: customerType,
      phone,
      email,
      name,
      ...customFields,
    },
  };

  try {
    return await payunitCollections.initiatePayment(initiatePaymentPayload);
  } catch (error) {
    if (!isPayunitGatewayFailure(error)) throw error;

    console.warn(
      "[Payunit] Gateway failure on initiatePayment, retrying once:",
      error?.message || String(error)
    );
    await sleep(1500);

    try {
      return await payunitCollections.initiatePayment(initiatePaymentPayload);
    } catch (retryError) {
      if (!isPayunitGatewayFailure(retryError)) throw retryError;

      console.error(
        "[Payunit] Gateway still unavailable after retry:",
        retryError?.message || String(retryError)
      );
      const err = new Error(
        "MTN Mobile Money is temporarily unavailable, please try again shortly."
      );
      err.statusCode = 503;
      throw err;
    }
  }
}

async function createPendingPayunitOrder({
  req,
  channelCode,
  customerType,
}) {
  const body = req.body ?? {};
  const isGuest = customerType === "guest";
  const listItems = Array.isArray(body.list_items) ? body.list_items : [];
  if (!listItems.length) {
    throw validationError("Provide at least one cart item.");
  }

  const requestedOrderId =
    typeof body.order_id === "string" && body.order_id.trim().length >= 6
      ? body.order_id.trim()
      : null;
  const orderId = requestedOrderId ?? generateOrderId(isGuest ? "GUEST" : "ORD");
  const channelLabel = getChannelLabel(channelCode);
  const baseMetadata =
    body.metadata && typeof body.metadata === "object" ? body.metadata : {};

  let orderPayload = null;

  if (isGuest) {
    const contactInfoBase = sanitizeGuestContact(body);
    if (!contactInfoBase.customer_email) {
      throw validationError("Guest email address is required.");
    }

    const sanitizedAddress = sanitizeGuestAddress(body);
    const contactInfo = {
      ...contactInfoBase,
      address_snapshot: sanitizedAddress,
    };

    const products = await resolveGuestOrderProducts(listItems);
    const totalQuantity = products.reduce(
      (sum, item) => sum + (item.quantity || 0),
      0,
    );
    const computedTotal = products.reduce(
      (sum, item) => sum + (Number(item.total) || 0),
      0,
    );

    orderPayload = {
      orderId,
      products,
      paymentId: "",
      payment_status: "PENDING",
      paymentMethod: channelLabel,
      delivery_address: null,
      contact_info: contactInfo,
      // Totals are always the server-computed value from authoritative
      // product prices — never trust body.subTotalAmt/body.totalAmt.
      subTotalAmt: computedTotal,
      totalAmt: computedTotal,
      totalQuantity,
      currency: ORDER_CURRENCY,
      is_guest: true,
      metadata: {
        ...baseMetadata,
        guest_delivery_address: sanitizedAddress,
        payload_autoTaggedGuest: true,
        payunit: {
          provider: "Payunit",
          channel: channelCode,
          channelLabel,
          transactionId: null,
          status: "PENDING",
          initiatedAt: new Date(),
          customerType,
          amount: computedTotal,
          currency: ORDER_CURRENCY,
        },
      },
      fulfillment_status: "Processing",
      deliveryTimeline: buildInitialDeliveryTimeline({
        note: `Order initiated via ${channelLabel}`,
      }),
    };
  } else {
    const addressId = body.addressId ?? body.delivery_address ?? null;
    if (!addressId) {
      throw validationError("Delivery address is required for authenticated payments.");
    }

    // Address must belong to the authenticated user.
    const addressDoc = await AddressModel.findOne({
      _id: addressId,
      userId: req.userId,
    }).lean();
    if (!addressDoc) {
      throw validationError(
        "Delivery address not found. Please refresh your addresses and try again."
      );
    }

    // Price/discount always come from the database, never from the
    // client-submitted line item.
    let products;
    try {
      products = await resolveAuthoritativeOrderProducts(listItems);
    } catch (resolveError) {
      throw validationError(
        resolveError.message || "Unable to resolve order products."
      );
    }

    const totalQuantity = products.reduce(
      (sum, item) => sum + (item.quantity || 0),
      0,
    );
    const computedTotal = products.reduce(
      (sum, item) => sum + (item.total || 0),
      0,
    );

    orderPayload = {
      userId: req.userId,
      orderId,
      products,
      paymentId: "",
      payment_status: "PENDING",
      paymentMethod: channelLabel,
      delivery_address: addressDoc._id,
      contact_info: {
        name: addressDoc?.name ?? "",
        customer_email: addressDoc?.customer_email ?? "",
        mobile: addressDoc?.mobile ?? "",
      },
      // Totals are always the server-computed value — never trust
      // body.subTotalAmt/body.totalAmt.
      subTotalAmt: computedTotal,
      totalAmt: computedTotal,
      totalQuantity,
      currency: ORDER_CURRENCY,
      is_guest: false,
      metadata: {
        ...baseMetadata,
        payunit: {
          provider: "Payunit",
          channel: channelCode,
          channelLabel,
          transactionId: null,
          status: "PENDING",
          initiatedAt: new Date(),
          customerType,
          amount: computedTotal,
          currency: ORDER_CURRENCY,
        },
      },
      fulfillment_status: "Processing",
      deliveryTimeline: buildInitialDeliveryTimeline({
        note: `Order initiated via ${channelLabel}`,
        updatedBy: getTimelineActor(req.userId),
      }),
    };
  }

  const createdOrder = await OrderModel.create(orderPayload);
  const hydratedOrder = await OrderModel.findById(createdOrder._id)
    .populate("delivery_address")
    .lean();

  const orderWithProof = await ensureIntegrityProof(hydratedOrder);

  return { orderWithProof, channelLabel, orderId };
}

async function handlePaymentRequest(req, res, channel, customerType) {
  if (!validatePaymentBody(req.body ?? {})) {
    return res.status(400).json({
      error: "amount and list_items are required.",
    });
  }

  let pendingOrder = null;
  let paymentInitialized = false;

  try {
    const { orderWithProof, channelLabel, orderId } =
      await createPendingPayunitOrder({
        req,
        channelCode: channel,
        customerType,
      });

    pendingOrder = orderWithProof;

    const notifyUrl = PAYUNIT_NOTIFY_URL;
    const returnUrl = buildReturnUrl(orderId, orderWithProof.integrityToken);

    const paymentPayload = {
      ...req.body,
      amount:
        Number(req.body.amount ?? orderWithProof.totalAmt ?? 0) ||
        orderWithProof.totalAmt ||
        orderWithProof.subTotalAmt,
      order_id: orderId,
      phone:
        req.body.phone ??
        orderWithProof.contact_info?.mobile ??
        orderWithProof.contact_info?.phone,
      email:
        req.body.email ??
        orderWithProof.contact_info?.customer_email ??
        orderWithProof.contact_info?.email,
      name:
        req.body.name ??
        orderWithProof.contact_info?.name ??
        (customerType === "guest" ? "Guest Customer" : "Customer"),
    };

    if (!paymentPayload.phone) {
      throw validationError(
        "A valid mobile number is required for Payunit payments."
      );
    }

    const payment = await initiatePayunitPayment({
      paymentChannel: channel,
      body: paymentPayload,
      customerType,
      notifyUrlOverride: notifyUrl,
      returnUrlOverride: returnUrl,
      customFields: {
        order_db_id: orderWithProof._id?.toString?.(),
        order_id: orderId,
        integrity_token: orderWithProof.integrityToken,
        channel_label: channelLabel,
        customer_type: customerType,
        email: paymentPayload.email,
        phone: paymentPayload.phone,
      },
    });

    paymentInitialized = true;

    await OrderModel.updateOne(
      { _id: orderWithProof._id },
      {
        $set: {
          paymentId: payment.transaction_id,
          "metadata.payunit.transactionId": payment.transaction_id,
          "metadata.payunit.payment_url": payment.transaction_url,
          "metadata.payunit.return_url": returnUrl,
          "metadata.payunit.notify_url": notifyUrl,
        },
      }
    );

    const updatedOrder = await OrderModel.findById(orderWithProof._id)
      .populate("delivery_address")
      .lean();
    const updatedOrderWithProof = await ensureIntegrityProof(updatedOrder);

    const alreadyNotified =
      Boolean(updatedOrderWithProof.metadata?.notifications?.orderEmailSentAt);

    if (!alreadyNotified) {
      await OrderModel.updateOne(
        { _id: updatedOrderWithProof._id },
        { $set: { "metadata.notifications.orderEmailSentAt": new Date() } }
      );

      runInBackground("payunit-init-notify", async () => {
        await sendOrderNotificationToAdmin([updatedOrderWithProof]);
        await sendOrderNotificationToCustomer(updatedOrderWithProof);
      });
    }

    return res.json({
      payment_url: payment.transaction_url,
      transaction_id: payment.transaction_id,
      orderId,
      integrityToken: updatedOrderWithProof.integrityToken,
      order: formatOrderForClient(updatedOrderWithProof),
    });
  } catch (err) {
    console.error(`[Payunit:${channel}]`, err?.stack || err?.message || String(err));
    if (pendingOrder?._id && !paymentInitialized) {
      await OrderModel.deleteOne({ _id: pendingOrder._id }).catch((error) =>
        console.error("Failed to cleanup pending Payunit order:", error?.stack || error?.message || String(error))
      );
    }
    const statusCode = err.statusCode ?? 500;
    return res.status(statusCode).json({
      error: err.message ?? "Payment initiation failed",
    });
  }
}

// --------------------
// Customer payments
// --------------------
export async function paymentsPostMtn(req, res) {
  return handlePaymentRequest(req, res, "CM_MTNMOMO", "web");
}

export async function paymentsPostOrange(req, res) {
  return handlePaymentRequest(req, res, "CM_ORANGE", "web");
}

// --------------------
// Guest payments
// --------------------
export async function paymentsPostGuestMtn(req, res) {
  return handlePaymentRequest(req, res, "CM_MTNMOMO", "guest");
}

export async function paymentsPostGuestOrange(req, res) {
  return handlePaymentRequest(req, res, "CM_ORANGE", "guest");
}

// --------------------
// Payunit webhook
// --------------------
export async function paymentsWebhook(req, res) {
  // SECURITY: the Payunit SDK exposes no webhook signature/secret to verify,
  // so the raw POST body (`payload`) is untrusted and MUST NOT be used to
  // decide payment outcome. `transactionId` is only used as a lookup key;
  // the authoritative status/amount/currency/channel always come from a
  // server-to-server `getTransactionStatus` call below. If that lookup is
  // missing, fails, or disagrees with the order on file, the webhook is
  // ignored rather than trusted.
  const payload = req.body ?? {};
  const customFields =
    payload.custom_fields ??
    payload.customFields ??
    payload.data?.custom_fields ??
    payload.data?.customFields ??
    {};

  const transactionId =
    payload.transaction_id ??
    payload.transactionId ??
    payload.txn_id ??
    payload.data?.transaction_id ??
    payload.data?.transactionId ??
    payload.data?.txn_id ??
    null;

  const claimedOrderId =
    payload.order_id ??
    payload.orderId ??
    payload.data?.order_id ??
    payload.data?.orderId ??
    customFields.order_id ??
    null;

  const customerName =
    payload.name ??
    payload.customer_name ??
    payload.data?.name ??
    payload.data?.customer_name ??
    customFields.name ??
    null;

  const customerEmail =
    payload.email ??
    payload.customer_email ??
    payload.data?.email ??
    payload.data?.customer_email ??
    customFields.email ??
    null;

  const customerPhone =
    payload.phone ??
    payload.mobile ??
    payload.data?.phone ??
    payload.data?.mobile ??
    customFields.phone ??
    null;

  if (!transactionId) {
    console.warn("[Payunit:webhook] Missing transactionId; ignoring unverifiable webhook.");
    return res.json({ received: true });
  }

  let statusPayload = null;
  let statusCustomFields = {};
  try {
    const payunit = getPayunitClient();
    if (!payunit) {
      console.warn("[Payunit:webhook] Payunit client not configured; ignoring webhook.");
      return res.json({ received: true });
    }
    const statusResponse = await payunitCollections.getTransactionStatus(
      transactionId
    );
    statusPayload = statusResponse?.data ?? statusResponse ?? null;
    statusCustomFields =
      statusPayload?.custom_fields ?? statusPayload?.customFields ?? {};
  } catch (error) {
    console.error("[Payunit:webhook status check]", error?.stack || error?.message || String(error));
    statusPayload = null;
  }

  if (!statusPayload) {
    console.warn(
      `[Payunit:webhook] Could not verify transaction ${transactionId} via Payunit API; ignoring.`
    );
    return res.json({ received: true });
  }

  // The order id is only ever trusted from Payunit's own authoritative
  // status response, never from the raw webhook body.
  const orderId =
    statusCustomFields.order_id ??
    statusPayload.transaction_id ??
    statusPayload.transactionId ??
    transactionId;

  if (
    claimedOrderId &&
    statusCustomFields.order_id &&
    String(claimedOrderId) !== String(statusCustomFields.order_id)
  ) {
    console.warn(
      `[Payunit:webhook] orderId mismatch between webhook body (${claimedOrderId}) and verified transaction (${statusCustomFields.order_id}); ignoring.`
    );
    return res.json({ received: true });
  }

  const status =
    statusPayload.status ?? statusPayload.transaction_status ?? null;
  const amount =
    statusPayload.amount ?? statusPayload.total_amount ?? null;
  const currency = statusPayload.currency ?? "XAF";
  const channel =
    statusPayload.pay_with ??
    statusPayload.channel ??
    statusCustomFields.channel_label ??
    null;

  if (!orderId) {
    console.warn("[Payunit:webhook] Missing orderId in verified transaction.");
    return res.json({ received: true });
  }

  const orderRecord = await OrderModel.findOne({ orderId })
    .populate("delivery_address")
    .lean();

  if (!orderRecord) {
    console.warn(`[Payunit:webhook] Order ${orderId} not found.`);
    return res.json({ received: true });
  }

  // Bind the verified transaction to the order it claims to pay for.
  const expectedTransactionId = orderRecord?.metadata?.payunit?.transactionId;
  if (expectedTransactionId && expectedTransactionId !== transactionId) {
    console.warn(
      `[Payunit:webhook] transactionId mismatch for order ${orderId}: expected ${expectedTransactionId}, got ${transactionId}; ignoring.`
    );
    return res.json({ received: true });
  }

  const channelLabel =
    getChannelLabel(channel) ??
    orderRecord.metadata?.payunit?.channelLabel ??
    "Payunit";

  const updateResult = await applyPayunitStatusUpdate({
    orderRecord,
    statusPayload: status,
    amount,
    currency,
    channel,
    channelLabel,
    transactionId,
    source: "webhook",
    rawPayload: payload,
  });

  if (!updateResult?.order) {
    return res.json({ received: true });
  }

  const orderWithProof = updateResult.order;

  // Respond quickly to Payunit, then process notifications/cleanup in background
  res.json({ received: true });

  runInBackground("payunit-webhook-post", async () => {
    if (updateResult.isSuccess && updateResult.statusChanged) {
      await notifyPayunitSuccessIfNeeded(orderWithProof, {
        transactionId,
        amount,
        currency,
        status: updateResult.normalizedStatus ?? status,
        channelLabel,
      });

      if (orderWithProof.userId) {
        await CartProductModel.deleteMany({ userId: orderWithProof.userId });
        await UserModel.updateOne(
          { _id: orderWithProof.userId },
          { shopping_cart: [] }
        );
      }
    }

    if (updateResult.isFailed && updateResult.statusChanged) {
      await sendPayunitPaymentNotification({
        orderId: orderWithProof.orderId,
        transactionId,
        amount: amount ?? orderWithProof.totalAmt,
        currency: currency ?? orderWithProof.currency ?? "XAF",
        status: updateResult.normalizedStatus ?? status,
        channel: channelLabel,
        customerName: orderWithProof.contact_info?.name ?? customerName,
        customerEmail:
          orderWithProof.contact_info?.customer_email ?? customerEmail,
        customerPhone: orderWithProof.contact_info?.mobile ?? customerPhone,
      });
    }
  });

  return;
}

// --------------------
// Transaction status
// --------------------
export async function paymentsGetTransactionStatus(req, res) {
  try {
    const client = getPayunitClient();
    if (!client) {
      return res.status(503).json({ error: "Payunit is not configured." });
    }
    const status = await payunitCollections.getTransactionStatus(
      req.params.transactionId
    );
    res.json(status);
  } catch (err) {
    console.error("[Payunit:status]", err?.stack || err?.message || String(err));
    res.status(500).json({ error: "Failed to fetch status" });
  }
}

// --------------------
// Order status (auth + guest)
// --------------------
export async function paymentsGetOrderStatus(req, res) {
  try {
      const { orderId } = req.params;
      const orderRecord = await OrderModel.findOne({ orderId })
        .populate("delivery_address")
        .lean();

      if (!orderRecord) {
        return res.status(404).json({ error: "Order not found" });
      }

      if (
        orderRecord.userId &&
        orderRecord.userId.toString() !== req.userId?.toString()
      ) {
        return res.status(403).json({ error: "Not authorized" });
      }

      const orderWithProof = await ensureIntegrityProof(orderRecord);

      const transactionId =
        orderWithProof?.metadata?.payunit?.transactionId ?? null;

      let updatedOrder = orderWithProof;

      if (
        transactionId &&
        !TERMINAL_PAYMENT_STATUSES.has(
          String(orderWithProof.payment_status ?? "").toUpperCase()
        )
      ) {
        try {
          const payunit = getPayunitClient();
          if (payunit) {
            const statusResponse = await payunitCollections.getTransactionStatus(
              transactionId
            );
            const statusPayload = statusResponse?.data ?? statusResponse ?? {};
            const status = statusPayload.status ?? statusPayload.transaction_status;
            const amount = statusPayload.amount ?? statusPayload.total_amount;
            const currency = statusPayload.currency ?? orderWithProof.currency;
            const channel =
              statusPayload.pay_with ??
              statusPayload.channel ??
              orderWithProof.metadata?.payunit?.channel;

            const channelLabel =
              getChannelLabel(channel) ??
              orderWithProof.metadata?.payunit?.channelLabel ??
              "Payunit";

            const updateResult = await applyPayunitStatusUpdate({
              orderRecord: orderWithProof,
              statusPayload: status,
              amount,
              currency,
              channel,
              channelLabel,
              transactionId,
              source: "poll",
              rawPayload: statusPayload,
            });

            updatedOrder = updateResult?.order ?? orderWithProof;

            if (updateResult?.isSuccess && updateResult?.statusChanged) {
              await notifyPayunitSuccessIfNeeded(updatedOrder, {
                transactionId,
                amount,
                currency,
                status,
                channelLabel,
              });
            }
          }
        } catch (error) {
          console.error("[Payunit:order-status poll]", error?.stack || error?.message || String(error));
        }
      }

      return res.json({
        success: true,
        order: formatOrderForClient(updatedOrder),
      });
  } catch (error) {
    return res.status(500).json({ error: error.message || error });
  }
}

export async function paymentsGetGuestOrderStatus(req, res) {
  try {
      const { orderId } = req.params;
      const token =
        req.query.token ?? req.headers["x-receipt-token"] ?? "";

      const orderRecord = await OrderModel.findOne({ orderId })
        .populate("delivery_address")
        .lean();

      if (!orderRecord) {
        return res.status(404).json({ error: "Order not found" });
      }

      const orderWithProof = await ensureIntegrityProof(orderRecord);

      if (orderWithProof.is_guest) {
        if (!token || token !== orderWithProof.integrityToken) {
          return res.status(403).json({ error: "Invalid token" });
        }
      }

      const transactionId =
        orderWithProof?.metadata?.payunit?.transactionId ?? null;

      let updatedOrder = orderWithProof;

      if (
        transactionId &&
        !TERMINAL_PAYMENT_STATUSES.has(
          String(orderWithProof.payment_status ?? "").toUpperCase()
        )
      ) {
        try {
          const payunit = getPayunitClient();
          if (payunit) {
            const statusResponse = await payunitCollections.getTransactionStatus(
              transactionId
            );
            const statusPayload = statusResponse?.data ?? statusResponse ?? {};
            const status = statusPayload.status ?? statusPayload.transaction_status;
            const amount = statusPayload.amount ?? statusPayload.total_amount;
            const currency = statusPayload.currency ?? orderWithProof.currency;
            const channel =
              statusPayload.pay_with ??
              statusPayload.channel ??
              orderWithProof.metadata?.payunit?.channel;

            const channelLabel =
              getChannelLabel(channel) ??
              orderWithProof.metadata?.payunit?.channelLabel ??
              "Payunit";

            const updateResult = await applyPayunitStatusUpdate({
              orderRecord: orderWithProof,
              statusPayload: status,
              amount,
              currency,
              channel,
              channelLabel,
              transactionId,
              source: "poll",
              rawPayload: statusPayload,
            });

            updatedOrder = updateResult?.order ?? orderWithProof;

            if (updateResult?.isSuccess && updateResult?.statusChanged) {
              await notifyPayunitSuccessIfNeeded(updatedOrder, {
                transactionId,
                amount,
                currency,
                status,
                channelLabel,
              });
            }
          }
        } catch (error) {
          console.error("[Payunit:guest-order-status poll]", error?.stack || error?.message || String(error));
        }
      }

    return res.json({
      success: true,
      order: formatOrderForClient(updatedOrder),
    });
  } catch (error) {
    return res.status(500).json({ error: error.message || error });
  }
}

// --------------------
// Invoices
// --------------------
export async function paymentsPostInvoice(req, res) {
  try {
    const client = getPayunitClient();
    if (!client) {
      return res.status(503).json({ error: "Payunit is not configured." });
    }
    const invoice = await client.invoice.createInvoice({
      ...req.body,
      partial_payment: false,
      type: "NORMAL",
      currency: "XAF",
      callback_url: "https://esmakeupstore.com/callback",
    });
    res.json(invoice);
  } catch (err) {
    console.error("[Payunit:invoice]", err?.stack || err?.message || String(err));
    res.status(500).json({ error: "Invoice creation failed" });
  }
}

export async function paymentsGetInvoice(req, res) {
  try {
    const client = getPayunitClient();
    if (!client) {
      return res.status(503).json({ error: "Payunit is not configured." });
    }
    const invoice = await client.invoice.getInvoice(req.params.invoiceId);
    res.json(invoice);
  } catch (err) {
    console.error("[Payunit:get invoice]", err?.stack || err?.message || String(err));
    res.status(500).json({ error: "Failed to fetch invoice" });
  }
}

// --------------------
// Disbursement (payout)
// --------------------
export async function paymentsPostDisburse(req, res) {
  try {
    const client = getPayunitClient();
    if (!client) {
      return res.status(503).json({ error: "Payunit is not configured." });
    }
    const { account_number, amount, beneficiary_name, account_bank } = req.body;

    const disbursement = await client.disbursement.createDisbursement({
      destination_currency: "XAF",
      debit_currency: "XAF",
      account_number,
      amount,
      beneficiary_name,
      deposit_type: "MOBILE_MONEY",
      transaction_id: `DISB_${Date.now()}`,
      country: "CM",
      account_bank,
    });

    res.json(disbursement);
  } catch (err) {
    console.error("[Payunit:disburse]", err?.stack || err?.message || String(err));
    res.status(500).json({ error: "Disbursement failed" });
  }
}
