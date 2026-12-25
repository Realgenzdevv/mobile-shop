import { ImeiRecord } from "../models/ImeiRecord.js";
import { Product } from "../models/Product.js";
import { Transaction } from "../models/Transaction.js";
import { HttpError } from "../middleware/http.js";
import type { Rules } from "./crud.js";

// Mobile stock is counted from IMEIs (purchases, sales, Inventory scan), never typed by hand.
export const productRules: Rules = {
  create: data => data.category === "mobile" ? { ...data, quantity: 0 } : data,
  update: async (id, data) => {
    const old = await Product.findById(id);
    if (old?.category === "mobile" && data.category !== "mobile" && await ImeiRecord.exists({ product: id }))
      throw new HttpError(400, "This product has IMEI numbers, so it must stay a mobile");
    if (data.category !== "mobile") return data;
    const { quantity: _ignored, ...rest } = data;
    // An accessory turned into a mobile keeps its count until IMEIs are scanned.
    return rest;
  },
  remove: async id => {
    if (await ImeiRecord.exists({ product: id }))
      throw new HttpError(400, "This product has IMEI history, so it cannot be deleted");
  }
};

const partyRules = (field: "customer" | "supplier"): Rules => ({
  remove: async id => {
    if (await Transaction.exists({ [field]: id }))
      throw new HttpError(400, `This ${field} has ${field === "customer" ? "sales" : "purchases"} on record, so it cannot be deleted`);
  }
});
export const customerRules = partyRules("customer");
export const supplierRules = partyRules("supplier");
