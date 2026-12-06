import { callControllerDirect } from "@/fullstack/lib/invokeController";
import { getProductDetails } from "@/fullstack/controllers/product/handlers";
import { listReviews } from "@/fullstack/controllers/review/handlers";
import { OBJECT_ID_REGEX } from "@/lib/catalogSlugs";

function buildProductDetailsBody(productKey) {
  if (!productKey) return null;
  const key = String(productKey);
  if (OBJECT_ID_REGEX.test(key) && key.length === 24) {
    return { productId: key };
  }
  return { slug: key };
}

/**
 * Server-only counterparts of ./queries.js's fetchProduct/fetchReviewStats.
 * These route through the Durable Object directly instead of self-fetching
 * the Worker's own HTTP API, which times out (522) when a server component
 * calls back into the same Worker handling the current request.
 */
export async function fetchProductDirect(productKey, locale = "en") {
  const body = buildProductDetailsBody(productKey);
  if (!body) {
    const error = new Error("Missing product identifier");
    error.status = 400;
    throw error;
  }

  const { body: response } = await callControllerDirect(getProductDetails, {
    body,
    headers: { "accept-language": locale },
  });

  if (!response?.data) {
    const error = new Error("Product not found");
    error.status = 404;
    throw error;
  }

  return response.data;
}

export async function fetchReviewStatsDirect(productId) {
  if (!productId) {
    return { average: 0, count: 0 };
  }

  const { body: response } = await callControllerDirect(listReviews, {
    params: { productId },
    query: { page: 1, limit: 1 },
  });

  const stats = response?.data?.stats ?? { average: 0, count: 0 };
  return {
    average: Number(stats.average) || 0,
    count: Number(stats.count) || 0,
  };
}
