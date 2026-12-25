import { Schema, model } from "mongoose";

const transactionSchema = new Schema({
  type: { type: String, enum: ["sale", "purchase"], required: true, index: true },
  product: { type: Schema.Types.ObjectId, ref: "Product", required: true },
  productName: { type: String, required: true },
  party: { type: String, trim: true },
  phone: { type: String, trim: true },
  customer: { type: Schema.Types.ObjectId, ref: "Customer" },
  supplier: { type: Schema.Types.ObjectId, ref: "Supplier" },
  imeis: { type: [String], default: [] },
  quantity: { type: Number, required: true, min: 1 },
  unitPrice: { type: Number, required: true, min: 0 },
  unitCost: { type: Number, required: true, min: 0 },
  total: { type: Number, required: true, min: 0 },
  paid: { type: Number, required: true, min: 0 },
  date: { type: Date, default: Date.now }
}, { timestamps: true });

export const Transaction = model("Transaction", transactionSchema);
