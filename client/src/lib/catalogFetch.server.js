import { callControllerDirect } from "@/fullstack/lib/invokeController";
import { getCategoryController } from "@/fullstack/controllers/category/handlers";
import { getSubCategoryController } from "@/fullstack/controllers/subcategory/handlers";

function safeArray(v) {
  return Array.isArray(v) ? v : [];
}

/** @param {string} [locale] */
export async function fetchAllCategories(locale = "en") {
  try {
    const { body: response } = await callControllerDirect(getCategoryController, {
      headers: { "accept-language": locale },
    });
    return safeArray(response?.data || response);
  } catch (error) {
    console.error("fetchAllCategories error:", error?.stack || error?.message || String(error));
    return [];
  }
}

/**
 * @param {string} categoryId
 */
export async function fetchSubCategoriesOfCategory(categoryId) {
  try {
    const { body: response } = await callControllerDirect(getSubCategoryController, {
      body: { categoryId },
    });
    return safeArray(response?.data || response).filter((s) =>
      safeArray(s?.category).some((c) => String(c?._id) === String(categoryId)),
    );
  } catch (error) {
    console.error(
      "fetchSubCategoriesOfCategory error:",
      error?.stack || error?.message || String(error),
    );
    return [];
  }
}
