import mongoose from "mongoose";

const addressSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      default: "",
    },
    customer_email: {
      type: String,
      default: "",
    },
    address_line: {
      type: String,
      default: "",
    },
    city: {
      type: String,
      default: "",
    },
    state: {
      type: String,
      default: "",
    },
    // Kept for backward compatibility with addresses saved before the store
    // narrowed to Cameroon-only delivery (no postal/zip code system there);
    // no longer collected from any form.
    pincode: {
      type: String,
    },
    country: {
      type: String,
      default: "Cameroon",
    },
    mobile: {
      type: Number,
      default: null,
    },
    status: {
      type: Boolean,
      default: true,
    },
    userId: {
      type: mongoose.Schema.ObjectId,
      default: "",
    },
  },
  {
    timestamps: true,
  }
);

const AddressModel =
  mongoose.models.address || mongoose.model("address", addressSchema);

export default AddressModel;
