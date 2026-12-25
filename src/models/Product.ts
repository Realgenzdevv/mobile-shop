import { Schema, model } from "mongoose";

const productSchema = new Schema({
  name: { type: String, required: true, trim: true },
  brand: { type: String, trim: true },
  model: { type: String, trim: true },
  category: { type: String, enum: ["mobile", "accessory"], required: true },
  storage: String,
  color: String,
  purchasePrice: { type: Number, required: true, min: 0 },
  sellingPrice: { type: Number, required: true, min: 0 },
  quantity: { type: Number, required: true, min: 0, default: 0 },
  lowStockThreshold: { type: Number, default: 3, min: 0 },
  description: String
}, { timestamps: true });

export const Product = model("Product", productSchema);
