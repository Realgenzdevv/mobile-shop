import { Schema, model } from "mongoose";

const imeiSchema = new Schema({
  imei: { type: String, required: true, trim: true },
  serialNumber: { type: String, trim: true },
  product: { type: Schema.Types.ObjectId, ref: "Product", required: true },
  status: { type: String, enum: ["in_stock", "sold", "returned", "damaged"], default: "in_stock" },
  purchasePrice: { type: Number, required: true, min: 0 },
  soldAt: Date,
  sale: { type: Schema.Types.ObjectId, ref: "Transaction" },
  purchase: { type: Schema.Types.ObjectId, ref: "Transaction" }
}, { timestamps: true });

imeiSchema.index({ imei: 1 }, { unique: true });
export const ImeiRecord = model("ImeiRecord", imeiSchema);
