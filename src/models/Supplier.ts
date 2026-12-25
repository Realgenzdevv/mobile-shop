import { Schema, model } from "mongoose";

const supplierSchema = new Schema({
  name: { type: String, required: true, trim: true },
  phone: { type: String, trim: true },
  address: String,
  openingBalance: { type: Number, default: 0 }
}, { timestamps: true });

export const Supplier = model("Supplier", supplierSchema);
