"use client";

import React, { useState, useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import "@/lib/i18n";
import { DisplayPriceInRupees } from "../../utils/DisplayPriceInRupees";
import { useSelector, useDispatch } from "react-redux";
import AxiosToastError from "@/lib/axiosToastError";
import Axios from "@/lib/apiClient";
import SummaryApi from "@/backend/contracts/summaryApi";
import toast from "react-hot-toast";
import { useRouter } from "next/navigation";
import { IoClose } from "react-icons/io5";
import { useForm } from "react-hook-form";
import { persistReceiptSnapshot } from "../../utils/persistReceiptSnapshot";
import { useGlobalContext } from "@/providers/ReactQueryProvider";
import { CAMEROON_REGIONS, getCitiesForRegion } from "@/lib/cameroonLocations";

const randomUUID = () => {
  if (typeof crypto !== "undefined" && crypto?.randomUUID) {
    return crypto.randomUUID();
  }
  if (typeof window !== "undefined" && window.crypto?.randomUUID) {
    return window.crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
};

const generateIdempotencyKey = (scope) => `${scope}-${randomUUID()}`;

const buildSuccessUrl = (orderId, token, text) => {
  let url = `/success?text=${encodeURIComponent(text)}`;
  if (orderId) {
    url += `&orderId=${encodeURIComponent(orderId)}`;
  }
  if (token) {
    url += `&token=${encodeURIComponent(token)}`;
  }
  return url;
};

// Store only ships within Cameroon, which has no postal/zip code system for
// most addresses — country is fixed below rather than asked for, and
// pincode is never collected as an input.
const DELIVERY_COUNTRY = "Cameroon";

const emptyFormValues = {
  name: "",
  email: "",
  addressline: "",
  city: "",
  state: "",
  mobile: "",
};

const mapAddressToForm = (address) => ({
  name: address?.name ?? "",
  email: address?.customer_email ?? address?.email ?? "",
  addressline:
    address?.address_line ?? address?.addressLine ?? address?.street ?? "",
  city: address?.city ?? "",
  state: address?.state ?? "",
  mobile: address?.mobile ?? address?.phone ?? "",
});

const CheckoutPage = () => {
  const { t } = useTranslation();
  const {
    notDiscountTotalPrice,
    totalPrice,
    totalQty,
    fetchCartItem,
    fetchOrder,
    fetchAddress,
  } = useGlobalContext();
  const addressList = useSelector((state) => state.addresses.addressList);
  const [selectAddress, setSelectAddress] = useState(0);
  const cartItemsList = useSelector((state) => state.cartItem.cart);
  const router = useRouter();
  const dispatch = useDispatch();
  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors },
  } = useForm({ defaultValues: emptyFormValues });
  const selectedRegion = watch("state");
  const cityOptions = getCitiesForRegion(selectedRegion);
  const [isAddressLoaded, setIsAddressLoaded] = useState(false);
  const user = useSelector((state) => state?.user);
  const isAuthenticated = !!user?.email;

  const [guestAddress, setGuestAddress] = useState(null);
  const [showAddressForm, setShowAddressForm] = useState(false);
  const [editingAddressId, setEditingAddressId] = useState(null);

  const [loadingBtn, setLoadingBtn] = useState({
    cod: false,
    online: false,
    mtn: false,
    orange: false,
  });

  const isAnyActionLoading = useMemo(
    () => Object.values(loadingBtn).some(Boolean),
    [loadingBtn]
  );

  const selectedAddress = isAuthenticated
    ? addressList[selectAddress] || {}
    : guestAddress;

  useEffect(() => {
    if (!isAuthenticated) {
      const savedGuestAddress =
        typeof window !== "undefined"
          ? localStorage.getItem("guestAddress")
          : null;
      if (savedGuestAddress) {
        try {
          setGuestAddress(JSON.parse(savedGuestAddress));
        } catch (error) {
          console.error("Error parsing guest address:", error);
        }
      }
      setIsAddressLoaded(true);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    const loadAddresses = async () => {
      if (!isAuthenticated) return;
      try {
        if (fetchAddress) {
          await fetchAddress();
        } else {
          const response = await Axios({
            ...SummaryApi.getAddress,
          });
          if (response.data.success) {
            dispatch({
              type: "SET_ADDRESS_LIST",
              payload: response.data.addresses,
            });
          }
        }
      } catch (error) {
        console.error("Failed to load addresses:", error);
        toast.error(t("checkout.failedLoadAddresses"));
      } finally {
        setIsAddressLoaded(true);
      }
    };

    loadAddresses();
  }, [dispatch, fetchAddress, isAuthenticated]);

  useEffect(() => {
    if (!isAddressLoaded) return;

    if (isAuthenticated) {
      setShowAddressForm(addressList.length === 0);
    } else {
      setShowAddressForm(!guestAddress);
    }
  }, [addressList, guestAddress, isAddressLoaded, isAuthenticated]);

  useEffect(() => {
    if (
      isAuthenticated &&
      addressList.length > 0 &&
      isAddressLoaded &&
      selectAddress === 0
    ) {
      const firstValidIndex = addressList.findIndex((addr) => addr.status);
      if (firstValidIndex >= 0) {
        setSelectAddress(firstValidIndex);
      }
    }
  }, [addressList, isAddressLoaded, isAuthenticated, selectAddress]);

  const openAddAddress = () => {
    setEditingAddressId(null);
    reset(emptyFormValues);
    setShowAddressForm(true);
  };

  const openEditAddress = (address) => {
    setEditingAddressId(address?._id ?? null);
    reset(mapAddressToForm(address));
    setShowAddressForm(true);
  };

  const requireAddress = () => {
    if (isAuthenticated) {
      if (!addressList.length) {
        toast.error(t("checkout.addAddressBeforeOrder"), {
          position: "top-center",
        });
        setShowAddressForm(true);
        return false;
      }
      if (!selectedAddress?._id) {
        toast.error(t("checkout.selectAddressBeforeOrder"), {
          position: "top-center",
        });
        return false;
      }
    } else if (!guestAddress) {
      toast.error(t("checkout.addDeliveryInfo"), {
        position: "top-center",
      });
      setShowAddressForm(true);
      return false;
    }
    return true;
  };

  const onSubmitAddress = async (formData) => {
    const payload = {
      name: formData.name?.trim(),
      customer_email: formData.email?.trim()?.toLowerCase(),
      address_line: formData.addressline?.trim(),
      city: formData.city?.trim(),
      state: formData.state?.trim(),
      country: DELIVERY_COUNTRY,
      mobile: formData.mobile?.trim(),
    };

    try {
      if (isAuthenticated) {
        const endpoint = editingAddressId
          ? SummaryApi.updateAddress
          : SummaryApi.createAddress;

        const response = await Axios({
          ...endpoint,
          data: editingAddressId
            ? { ...payload, addressId: editingAddressId, _id: editingAddressId }
            : payload,
        });

        if (response.data?.success) {
          toast.success(
            editingAddressId
              ? t("checkout.addressUpdated")
              : t("checkout.addressSaved")
          );

          setShowAddressForm(false);
          setEditingAddressId(null);

          if (fetchAddress) {
            await fetchAddress();
          } else {
            const addressResponse = await Axios({
              ...SummaryApi.getAddress,
            });
            if (addressResponse.data.success) {
              dispatch({
                type: "SET_ADDRESS_LIST",
                payload: addressResponse.data.addresses,
              });
            }
          }
        }
      } else {
        setGuestAddress(payload);
        if (typeof window !== "undefined") {
          localStorage.setItem("guestAddress", JSON.stringify(payload));
        }
        toast.success(t("checkout.deliveryInfoSaved"));
        setShowAddressForm(false);
      }
    } catch (error) {
      AxiosToastError(error);
    }
  };

  const handleCashOnDelivery = async () => {
    if (loadingBtn.cod || isAnyActionLoading) return;
    if (!requireAddress()) return;

    try {
      setLoadingBtn((prev) => ({ ...prev, cod: true }));

      const headers = {
        "X-Idempotency-Key": generateIdempotencyKey("cod"),
      };

      if (isAuthenticated) {
        const response = await Axios({
          ...SummaryApi.CashOnDeliveryOrder,
          data: {
            list_items: cartItemsList,
            quantity: totalQty,
            addressId: selectedAddress?._id,
            subTotalAmt: totalPrice,
            totalAmt: totalPrice,
            email: selectedAddress?.email || selectedAddress?.customer_email,
            phone: selectedAddress?.mobile,
          },
          headers,
        });

        const { data: responseData } = response;

        if (responseData.success && responseData.data) {
          const orderPayload = responseData.data;
          const orderId = orderPayload.orderId;
          const integrityToken = orderPayload.integrityToken ?? "";

          persistReceiptSnapshot(orderPayload, { orderId, integrityToken });

          toast.success(responseData.message || t("checkout.orderPlaced"));

          if (fetchCartItem) fetchCartItem();
          if (fetchOrder) fetchOrder();

          const successUrl = buildSuccessUrl(
            orderId,
            integrityToken,
            t("common.order")
          );
          router.push(successUrl);
        }
      } else {
        const response = await Axios({
          ...SummaryApi.GuestCashOnDeliveryOrder,
          data: {
            list_items: cartItemsList,
            quantity: totalQty,
            subTotalAmt: totalPrice,
            totalAmt: totalPrice,
            isGuestOrder: true,
            ...guestAddress,
          },
          headers,
        });

        const { data: responseData } = response;

        if (responseData.success && responseData.data) {
          const orderPayload = responseData.data;
          const orderId = responseData.orderId ?? orderPayload.orderId;
          const integrityToken =
            orderPayload.integrityToken ??
            responseData.integrityToken ??
            "";

          persistReceiptSnapshot(orderPayload, { orderId, integrityToken });

          if (typeof window !== "undefined") {
            localStorage.removeItem("guestCart");
            localStorage.removeItem("guest_cart");
          }

          toast.success(responseData.message || t("checkout.orderPlaced"));

          if (fetchCartItem) fetchCartItem();

          const successUrl = buildSuccessUrl(
            orderId,
            integrityToken,
            t("common.order")
          );
          router.push(successUrl);
        }
      }
    } catch (error) {
      AxiosToastError(error);
    } finally {
      setLoadingBtn((prev) => ({ ...prev, cod: false }));
    }
  };

  const handleOnlinePayment = async () => {
    if (loadingBtn.online || isAnyActionLoading) return;
    if (!requireAddress()) return;

    try {
      setLoadingBtn((prev) => ({ ...prev, online: true }));
      const loadingToast = toast.loading(t("checkout.loadingPayment"));

      const stripePublicKey = process.env.NEXT_PUBLIC_STRIPE_PUBLIC_KEY;
      const { loadStripe } = await import("@stripe/stripe-js");
      const stripe = await loadStripe(stripePublicKey);

      const endpoint = isAuthenticated
        ? SummaryApi.payment_url
        : SummaryApi.guestStripePayment;

      const paymentData = isAuthenticated
        ? {
            list_items: cartItemsList,
            addressId: selectedAddress?._id,
            subTotalAmt: totalPrice,
            totalAmt: totalPrice,
            email:
              selectedAddress?.email ||
              selectedAddress?.customer_email ||
              "",
            phone: selectedAddress?.mobile,
          }
        : {
            list_items: cartItemsList,
            subTotalAmt: totalPrice,
            totalAmt: totalPrice,
            isGuestOrder: true,
            ...guestAddress,
          };

      const response = await Axios({
        ...endpoint,
        data: paymentData,
        headers: {
          "X-Idempotency-Key": generateIdempotencyKey("stripe"),
        },
      });

      toast.dismiss(loadingToast);

      const { data: responseData } = response;
      const redirectResult = await stripe.redirectToCheckout({
        sessionId: responseData.id,
      });

      if (redirectResult.error) {
        toast.error(redirectResult.error.message || t("checkout.unableRedirect"));
      }

      if (fetchCartItem) fetchCartItem();
      if (fetchOrder) fetchOrder();
    } catch (error) {
      toast.dismiss();
      AxiosToastError(error);
    } finally {
      setLoadingBtn((prev) => ({ ...prev, online: false }));
    }
  };

  const buildPayunitPayload = () => {
    const phone =
      selectedAddress?.mobile ?? guestAddress?.mobile ?? user?.mobile ?? "";
    const email =
      selectedAddress?.email ??
      selectedAddress?.customer_email ??
      guestAddress?.customer_email ??
      user?.email ??
      "";
    const name =
      selectedAddress?.name ??
      guestAddress?.name ??
      user?.name ??
      t("common.customer");

    const basePayload = {
      amount: totalPrice,
      phone,
      email,
      name,
      list_items: cartItemsList,
      totalAmt: totalPrice,
      subTotalAmt: totalPrice,
      metadata: { source: "checkout-page" },
    };

    if (isAuthenticated) {
      return {
        ...basePayload,
        addressId: selectedAddress?._id,
      };
    }

    return {
      ...basePayload,
      isGuestOrder: true,
      ...guestAddress,
    };
  };

  const handlePayunitPayment = async ({ channel }) => {
    if (loadingBtn[channel] || isAnyActionLoading) return;
    if (!requireAddress()) return;

    const buttonKey = channel;
    const endpoint =
      channel === "mtn"
        ? isAuthenticated
          ? SummaryApi.payunitMtn
          : SummaryApi.payunitGuestMtn
        : isAuthenticated
        ? SummaryApi.payunitOrange
        : SummaryApi.payunitGuestOrange;

    try {
      setLoadingBtn((prev) => ({ ...prev, [buttonKey]: true }));
      const loadingToast = toast.loading(
        channel === "mtn"
          ? t("checkout.redirectMtn")
          : t("checkout.redirectOrange")
      );

      const response = await Axios({
        ...endpoint,
        data: buildPayunitPayload(),
        headers: {
          "X-Idempotency-Key": generateIdempotencyKey(`payunit-${channel}`),
        },
      });

      toast.dismiss(loadingToast);

      const responseData = response.data ?? {};
      const paymentUrl = responseData.payment_url;

      if (responseData.order && responseData.orderId && responseData.integrityToken) {
        persistReceiptSnapshot(responseData.order, {
          orderId: responseData.orderId,
          integrityToken: responseData.integrityToken,
        });
      }

      if (paymentUrl) {
        window.location.href = paymentUrl;
      } else {
        throw new Error(t("checkout.payunitFailed"));
      }
    } catch (error) {
      toast.dismiss();
      AxiosToastError(error);
    } finally {
      setLoadingBtn((prev) => ({ ...prev, [buttonKey]: false }));
    }
  };

  const handleMtnPayment = () =>
    handlePayunitPayment({ channel: "mtn" });

  const handleOrangePayment = () =>
    handlePayunitPayment({ channel: "orange" });

  const renderPaymentButtons = () => {
    const baseClass = (bgColor, hoverColor, disabled) =>
      [
        "py-2.5 px-4 rounded-md text-white font-semibold flex items-center justify-center transition-colors",
        disabled
          ? "opacity-60 cursor-not-allowed"
          : `${bgColor} ${hoverColor} cursor-pointer`,
      ].join(" ");

    return (
      <div className="w-full flex flex-col gap-3 mt-6">
        <button
          className={baseClass(
            "bg-yellow-500",
            "hover:bg-green-500",
            loadingBtn.mtn || isAnyActionLoading
          )}
          onClick={handleMtnPayment}
          type="button"
          disabled={loadingBtn.mtn || isAnyActionLoading}
        >
          {loadingBtn.mtn ? (
            <span className="flex items-center">
              <span className="loader mr-2"></span>
              {t("orders.statusProcessing")}
            </span>
          ) : (
            t("checkout.mtnMoMo")
          )}
        </button>

        {/* Orange Money is not in use right now — keeping the handler/markup
            in place so it can be re-enabled by uncommenting this block. */}
        {/* <button
          className={baseClass(
            "bg-orange-500",
            "hover:bg-orange-600",
            loadingBtn.orange || isAnyActionLoading
          )}
          onClick={handleOrangePayment}
          type="button"
          disabled={loadingBtn.orange || isAnyActionLoading}
        >
          {loadingBtn.orange ? (
            <span className="flex items-center">
              <span className="loader mr-2"></span>
              {t("orders.statusProcessing")}
            </span>
          ) : (
            t("checkout.orangeMoney")
          )}
        </button> */}

        <button
          className={`py-2.5 px-4 border-2 border-pink-400 font-semibold 
            text-pink-500 hover:bg-pink-400 hover:text-white rounded-md 
            flex items-center justify-center transition-colors ${
              loadingBtn.cod || isAnyActionLoading
                ? "opacity-60 cursor-not-allowed"
                : "cursor-pointer"
            }`}
          onClick={handleCashOnDelivery}
          type="button"
          disabled={loadingBtn.cod || isAnyActionLoading}
        >
          {loadingBtn.cod ? (
            <span className="flex items-center">
              <span className="loader mr-2"></span>
              {t("orders.statusProcessing")}
            </span>
          ) : (
            t("checkout.cashOnDelivery")
          )}
        </button>
      </div>
    );
  };

  const renderFormField = (id, label, type = "text", required = true) => (
    <div className="grid gap-1">
      <label htmlFor={id} className="font-medium text-sm">
        {label}
        {required && <span className="text-red-500">*</span>}
      </label>
      <input
        type={type}
        id={id}
        className={`border ${
          errors[id] ? "border-red-500 bg-red-50" : "bg-blue-50"
        } p-2 rounded border-gray-400 focus:outline-none focus:ring-2`}
        {...register(id, {
          required: required ? `${label}: ${t("common.required")}` : false,
        })}
      />
      {errors[id] && (
        <p className="text-red-500 text-xs mt-1">{errors[id].message}</p>
      )}
    </div>
  );

  const renderRegionField = () => (
    <div className="grid gap-1">
      <label htmlFor="state" className="font-medium text-sm">
        {t("checkout.stateRegion")}
        <span className="text-red-500">*</span>
      </label>
      <select
        id="state"
        className={`border ${
          errors.state ? "border-red-500 bg-red-50" : "bg-blue-50"
        } p-2 rounded border-gray-400 focus:outline-none focus:ring-2`}
        {...register("state", {
          required: `${t("checkout.stateRegion")}: ${t("common.required")}`,
        })}
      >
        <option value="">{t("checkout.selectRegion")}</option>
        {CAMEROON_REGIONS.map((region) => (
          <option key={region.isoCode} value={region.name}>
            {region.name}
          </option>
        ))}
      </select>
      {errors.state && (
        <p className="text-red-500 text-xs mt-1">{errors.state.message}</p>
      )}
    </div>
  );

  const renderCityField = () => (
    <div className="grid gap-1">
      <label htmlFor="city" className="font-medium text-sm">
        {t("checkout.city")}
        <span className="text-red-500">*</span>
      </label>
      <input
        type="text"
        id="city"
        list="checkout-city-options"
        placeholder="e.g. Douala"
        className={`border ${
          errors.city ? "border-red-500 bg-red-50" : "bg-blue-50"
        } p-2 rounded border-gray-400 focus:outline-none focus:ring-2`}
        {...register("city", {
          required: `${t("checkout.city")}: ${t("common.required")}`,
        })}
      />
      <datalist id="checkout-city-options">
        {cityOptions.map((city) => (
          <option key={city} value={city} />
        ))}
      </datalist>
      {errors.city && (
        <p className="text-red-500 text-xs mt-1">{errors.city.message}</p>
      )}
    </div>
  );

  const renderGuestLoginButton = () => {
    if (isAuthenticated) return null;
    return (
      <div className="bg-white p-4 rounded-lg shadow-md mb-4 border-l-4 border-blue-500">
        <div className="flex items-start">
          <div className="flex-shrink-0 text-blue-500">
            <svg
              className="h-5 w-5"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
              />
            </svg>
          </div>
          <div className="ml-3">
            <h3 className="text-sm font-medium text-blue-800">
              {t("checkout.title")}
            </h3>
            <div className="mt-2 text-sm text-blue-700">
              <p>{t("checkout.guestCheckoutHint")}</p>
            </div>
            <div className="mt-3 flex gap-2">
              <button
                onClick={() => router.push("/login?from=/checkout")}
                className="px-3 py-1.5 bg-blue-100 text-blue-800 text-xs font-medium rounded hover:bg-blue-200"
              >
                {t("auth.signIn")}
              </button>
              <button
                onClick={() => router.push("/register?from=/checkout")}
                className="px-3 py-1.5 bg-blue-500 text-white text-xs font-medium rounded hover:bg-blue-600"
              >
                {t("auth.createAccount")}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <section className="bg-blue-50 min-h-screen py-4">
      <div className="container mx-auto px-4 flex flex-col lg:flex-row w-full gap-6 justify-between">
        <div className="w-full lg:w-3/5">
          {renderGuestLoginButton()}
          <div className="mb-6">
            <div className="flex justify-between items-center mb-4 flex-wrap gap-2">
              <h3 className="text-xl font-semibold text-gray-800">
                {isAuthenticated
                  ? t("checkout.yourDeliveryAddress")
                  : t("checkout.deliveryInformation")}
              </h3>
              <div className="flex items-center gap-2 flex-wrap">
                {isAuthenticated &&
                  addressList.length > 0 &&
                  selectedAddress?._id &&
                  !showAddressForm && (
                    <button
                      onClick={() => openEditAddress(selectedAddress)}
                      className="text-blue-600 hover:text-blue-800 text-sm font-medium flex items-center gap-1 bg-white py-1 px-3 rounded-full shadow-sm"
                    >
                      {t("checkout.editAddress")}
                    </button>
                  )}
                {isAddressLoaded &&
                  ((isAuthenticated && addressList.length > 0) ||
                    (!isAuthenticated && guestAddress)) &&
                  !showAddressForm && (
                    <button
                      onClick={openAddAddress}
                      className="text-pink-500 hover:text-pink-700 text-sm font-medium flex items-center gap-1 bg-white py-1 px-3 rounded-full shadow-sm"
                    >
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        className="h-4 w-4"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M12 4v16m8-8H4"
                        />
                      </svg>
                      {isAuthenticated
                        ? t("checkout.addNewAddress")
                        : t("checkout.updateInformation")}
                    </button>
                  )}
                {showAddressForm &&
                  ((isAuthenticated && addressList.length > 0) ||
                    (!isAuthenticated && guestAddress)) && (
                    <button
                      onClick={() => setShowAddressForm(false)}
                      className="text-pink-500 hover:text-pink-700 text-sm font-medium flex items-center gap-1 bg-white py-1 px-3 rounded-full shadow-sm"
                    >
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        className="h-4 w-4"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M6 18L18 6M6 6l12 12"
                        />
                      </svg>
                      {t("common.close")}
                    </button>
                  )}
              </div>
            </div>

            {!isAddressLoaded && (
              <div className="bg-white p-8 rounded-lg shadow-md flex justify-center items-center">
                <div className="loader-lg mr-3"></div>
                <p className="text-gray-600">{t("common.loading")}</p>
              </div>
            )}

            {showAddressForm && (
              <div className="bg-white p-5 rounded-lg shadow-md mb-5 transition-all duration-300">
                <div className="flex justify-between items-center gap-4 border-b pb-3 mb-4">
                  <h2 className="font-bold text-lg text-gray-800">
                    {isAuthenticated
                      ? addressList.length === 0
                        ? t("checkout.addFirstAddress")
                        : editingAddressId
                        ? t("checkout.editAddress")
                        : t("checkout.addNewAddress")
                      : guestAddress
                      ? t("checkout.updateDeliveryInfo")
                      : t("checkout.enterDeliveryInfo")}
                  </h2>
                  {((isAuthenticated && addressList.length > 0) ||
                    (!isAuthenticated && guestAddress)) && (
                    <button
                      onClick={() => setShowAddressForm(false)}
                      className="hover:text-red-500 transition-colors"
                    >
                      <IoClose size={20} />
                    </button>
                  )}
                </div>
                <form className="grid gap-4" onSubmit={handleSubmit(onSubmitAddress)}>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {renderFormField("name", t("checkout.fullName"))}
                    {renderFormField("email", t("auth.emailAddress"), "email")}
                  </div>
                  {renderFormField("addressline", t("checkout.addressLine"))}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {renderRegionField()}
                    {renderCityField()}
                  </div>
                  {renderFormField("mobile", t("checkout.mobileNumber"))}
                  <button
                    type="submit"
                    className="bg-pink-500 w-full py-3 rounded-md font-bold text-white mt-2 hover:bg-pink-600 transition-colors shadow-md focus:outline-none focus:ring-2 focus:ring-pink-300"
                  >
                    {isAuthenticated
                      ? t("checkout.saveAddressBtn")
                      : t("checkout.saveInformationBtn")}
                  </button>
                </form>
              </div>
            )}

            {isAddressLoaded &&
              ((isAuthenticated && !addressList.length) ||
                (!isAuthenticated && !guestAddress)) &&
              !showAddressForm && (
                <div className="mb-4 p-4 bg-yellow-100 border-l-4 border-yellow-500 text-yellow-800 font-semibold flex items-center rounded-lg">
                  <svg
                    className="w-6 h-6 mr-3 text-yellow-600"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2}
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M12 8v4m0 4h.01M21 12A9 9 0 1 1 3 12a9 9 0 0 1 18 0Z"
                    />
                  </svg>
                  <div>
                    <p>{t("checkout.noActiveAddresses")}</p>
                    <button
                      onClick={openAddAddress}
                      className="text-blue-600 underline text-sm mt-1 font-normal"
                    >
                      {isAuthenticated
                        ? t("checkout.addFirstAddress")
                        : t("checkout.enterDeliveryInfo")}
                    </button>
                  </div>
                </div>
              )}

            {isAuthenticated && isAddressLoaded && addressList.length > 0 && (
              <div className="bg-white p-5 rounded-lg shadow-md">
                <h4 className="font-medium text-sm text-gray-500 mb-3">
                  {addressList.filter((addr) => addr.status).length > 0
                    ? t("checkout.selectDeliveryAddress")
                    : t("checkout.noActiveAddresses")}
                </h4>
                <div className="grid gap-3">
                  {addressList.filter((addr) => addr.status).length === 0 && (
                    <div className="p-3 bg-blue-50 text-blue-700 rounded-md">
                      <p>{t("checkout.noActiveAddresses")}</p>
                      <button
                        onClick={openAddAddress}
                        className="text-blue-600 underline text-sm mt-1"
                      >
                        {t("checkout.addNewAddress")}
                      </button>
                    </div>
                  )}
                  {addressList.map((address, index) => {
                    if (!address.status) return null;
                    return (
                      <label
                        key={address._id || index}
                        htmlFor={`address${index}`}
                        className="cursor-pointer"
                      >
                        <div
                          className={`border rounded-lg p-4 flex gap-3 transition-all duration-200 hover:bg-blue-50 ${
                            selectAddress === index
                              ? "ring-2 ring-pink-400 bg-pink-50"
                              : ""
                          }`}
                        >
                          <div>
                            <input
                              id={`address${index}`}
                              type="radio"
                              value={index}
                              checked={selectAddress === index}
                              onChange={(e) => setSelectAddress(Number(e.target.value))}
                              name="address"
                              disabled={
                                isAnyActionLoading ||
                                loadingBtn.cod ||
                                loadingBtn.online ||
                                loadingBtn.mtn ||
                                loadingBtn.orange
                              }
                              className="mt-1"
                            />
                          </div>
                          <div className="flex-1">
                            <p className="font-bold text-gray-800">{address.name}</p>
                            <p className="text-sm text-gray-600">
                              {address.customer_email}
                            </p>
                            <p className="text-sm text-gray-700">
                              {address.address_line}
                            </p>
                            <p className="text-sm text-gray-700">
                              {address.city}, {address.state}
                            </p>
                            <p className="text-sm font-medium mt-1 text-gray-800">
                              {address.mobile}
                            </p>
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            {!isAuthenticated &&
              isAddressLoaded &&
              guestAddress &&
              !showAddressForm && (
                <div className="bg-white p-5 rounded-lg shadow-md">
                  <h4 className="font-medium text-sm text-gray-500 mb-3">
                    {t("checkout.deliveryInformation")}
                  </h4>
                  <div className="border rounded-lg p-4 bg-blue-50">
                    <p className="font-bold text-gray-800">{guestAddress.name}</p>
                    <p className="text-sm text-gray-600">
                      {guestAddress.customer_email}
                    </p>
                    <p className="text-sm text-gray-700">
                      {guestAddress.address_line}
                    </p>
                    <p className="text-sm text-gray-700">
                      {guestAddress.city}, {guestAddress.state}
                    </p>
                    <p className="text-sm font-medium mt-1 text-gray-800">
                      {guestAddress.mobile}
                    </p>
                    <button
                      onClick={() => openEditAddress(guestAddress)}
                      className="mt-3 text-blue-600 text-sm hover:underline"
                    >
                      {t("checkout.updateInformation")}
                    </button>
                  </div>
                </div>
              )}
          </div>
        </div>

        <div className="w-full lg:w-2/5">
          <div className="bg-white rounded-lg shadow-md p-5 sticky top-4">
            <h3 className="text-xl font-semibold mb-4 text-gray-800">
              {t("checkout.orderSummary")}
            </h3>
            <div className="border-t border-gray-200 pt-4">
              <h3 className="font-semibold mb-3 text-gray-700">
                {t("cartDrawer.billDetails")}
              </h3>
              <div className="flex gap-4 justify-between py-2 border-b border-gray-100">
                <p className="text-gray-600">
                  {t("cartDrawer.itemsTotal")} (
                  {t("cartDrawer.item", { count: totalQty })})
                </p>
                <p className="flex items-center gap-2">
                  {notDiscountTotalPrice !== totalPrice && (
                    <span className="line-through text-neutral-400 text-sm">
                      {DisplayPriceInRupees(notDiscountTotalPrice)}
                    </span>
                  )}
                  <span className="font-medium">
                    {DisplayPriceInRupees(totalPrice)}
                  </span>
                </p>
              </div>
              <div className="flex gap-4 justify-between py-2 border-b border-gray-100">
                <p className="text-gray-600">{t("cartDrawer.deliveryCharge")}</p>
                <p className="flex items-center gap-2 text-green-600 font-medium">
                  {t("cartDrawer.free")}
                </p>
              </div>
              <div className="font-semibold flex items-center justify-between gap-4 mt-3 pt-3">
                <p className="text-lg text-gray-800">{t("cartDrawer.grandTotal")}</p>
                <p className="text-lg text-pink-600">
                  {DisplayPriceInRupees(totalPrice)}
                </p>
              </div>
            </div>
            {renderPaymentButtons()}
            {(isAuthenticated
              ? !addressList.length || !selectedAddress?._id
              : !guestAddress) && (
              <div className="mt-4 p-3 bg-yellow-50 border border-yellow-200 rounded-md">
                <p className="text-sm text-yellow-700 flex items-start">
                  <svg
                    className="w-5 h-5 mr-2 text-yellow-500 flex-shrink-0 mt-0.5"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                    />
                  </svg>
                  <span>
                    {isAuthenticated
                      ? addressList.length
                        ? t("checkout.selectAddressBeforeOrder")
                        : t("checkout.addAddressBeforeOrder")
                      : t("checkout.addDeliveryInfo")}
                  </span>
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
      <style>{`
        .loader {
          border: 2px solid #f3f3f3;
          border-top: 2px solid #e11d48;
          border-radius: 50%;
          width: 1em;
          height: 1em;
          animation: spin 0.8s linear infinite;
          display: inline-block;
        }
        .loader-lg {
          border: 3px solid #f3f3f3;
          border-top: 3px solid #e11d48;
          border-radius: 50%;
          width: 2em;
          height: 2em;
          animation: spin 0.8s linear infinite;
          display: inline-block;
        }
        @keyframes spin {
          0% { transform: rotate(0deg); }
          100% { transform: rotate(360deg); }
        }
      `}</style>
    </section>
  );
};

export default CheckoutPage;