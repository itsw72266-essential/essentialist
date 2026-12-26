// frontend/app/success/page.jsx
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useDispatch } from "react-redux";

import { handleClearCart } from "../store/cartProduct";
import { useGlobalContext } from "@/providers/ReactQueryProvider";
import ReceiptPrinter from "@/components/ui/ReceiptPrinter";

export default function SuccessPageClient({ searchParams: initialParams }) {
  const searchParamsHook = useSearchParams();
  const dispatch = useDispatch();
  const { fetchCartItem, fetchOrder } = useGlobalContext();

  const [receipt, setReceipt] = useState(null);
  const hasClearedRef = useRef(false);

  const searchParams = searchParamsHook ?? initialParams ?? {};
  const orderIdParam =
    typeof searchParams.get === "function"
      ? searchParams.get("orderId")
      : searchParams.orderId;

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const storedReceipt = window.localStorage.getItem("lastOrderReceipt");
      if (storedReceipt) {
        setReceipt(JSON.parse(storedReceipt));
        window.localStorage.removeItem("lastOrderReceipt");
      }
    } catch (error) {
      console.error("SuccessPage: failed to load receipt data", error);
    }
  }, []);

  useEffect(() => {
    if (hasClearedRef.current) return;
    hasClearedRef.current = true;

    dispatch(handleClearCart());

    const refreshData = async () => {
      const tasks = [];
      if (typeof fetchCartItem === "function") tasks.push(fetchCartItem());
      if (typeof fetchOrder === "function") tasks.push(fetchOrder());
      if (tasks.length) {
        await Promise.allSettled(tasks);
      }
    };

    refreshData().catch((error) =>
      console.error("SuccessPage: unable to refresh data", error)
    );

    if (typeof window !== "undefined") {
      try {
        window.localStorage.removeItem("guest_cart");
        window.localStorage.removeItem("guestCart");
        window.localStorage.removeItem("guestOrderId");
      } catch (error) {
        console.warn("SuccessPage: unable to clear guest cart storage", error);
      }
    }
  }, [dispatch, fetchCartItem, fetchOrder]);

  const items = useMemo(() => {
    const rawItems = Array.isArray(receipt?.products)
      ? receipt.products
      : Array.isArray(receipt?.items)
      ? receipt.items
      : [];
    return rawItems.map((item) => ({
      name: item.product_details?.name ?? item.name ?? "Item",
      quantity: Number(item.quantity ?? item.qty ?? 1) || 1,
      price:
        Number(
          item.unitPrice ?? item.price ?? item.product_details?.price ?? 0
        ) || 0,
    }));
  }, [receipt]);

  const orderId = orderIdParam || receipt?.orderId || receipt?._id || "";
  const issuedOn = receipt?.generatedAt ?? receipt?.createdAt;
  const date = issuedOn ? new Date(issuedOn).toLocaleString() : undefined;

  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-rose-50 via-white to-emerald-50 px-4 py-14">
      <ReceiptPrinter
        store="Essentialist Makeup Store"
        address="Bonamoussadi, Carrefour Maçon, Douala"
        date={date}
        orderNumber={orderId || undefined}
        table={receipt?.paymentMethod}
        message="Thank you for shopping with us"
        currency={receipt?.currency || "XAF"}
        taxRate={0}
        tips={[]}
        items={items.length ? items : undefined}
      />
    </main>
  );
}
