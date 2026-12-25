import { Schema, model } from "mongoose";

const customerSchema = new Schema({
  name: { type: String, required: true, trim: true },
  phone: { type: String, trim: true, index: true },
  address: String,
  openingBalance: { type: Number, default: 0 }
}, { timestamps: true });

export const Customer = model("Customer", customerSchema);
