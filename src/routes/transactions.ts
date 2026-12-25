import { Router } from "express";
import { Types } from "mongoose";
import { z } from "zod";
import { ImeiRecord } from "../models/ImeiRecord.js";
import { imeiList } from "./imeis.js";
import { Product } from "../models/Product.js";
import { Customer } from "../models/Customer.js";
import { Supplier } from "../models/Supplier.js";
import { Transaction } from "../models/Transaction.js";
import { HttpError, wrap } from "../middleware/http.js";

const schema = z.object({
  type: z.enum(["sale", "purchase"]),
  product: z.string().regex(/^[a-f\d]{24}$/i, "Choose a product"),
  party: z.string().trim().max(200).optional(),
  phone: z.string().trim().max(30).optional(),
  imeis: imeiList.default([]),
  quantity: z.coerce.number().int().min(1, "Quantity must be at least 1"),
  unitPrice: z.coerce.number().min(0),
  paid: z.coerce.number().min(0),
  date: z.coerce.date()
});

/** Finds the customer or supplier with this name, or saves a new one, so every record is linked to a person. */
async function findOrCreateParty(sale: boolean, name: string, phone?: string) {
  const Party: any = sale ? Customer : Supplier;
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const sameName: any[] = await Party.find({ name: { $regex: `^${escaped}$`, $options: "i" } });
  const match = sameName.find(p => !phone || !p.phone || p.phone === phone);
  if (!match) return Party.create({ name, phone });
  if (phone && !match.phone) await Party.updateOne({ _id: match._id }, { $set: { phone } });
  return match;
}

export const transactionRouter = Router();

transactionRouter.get("/", wrap(async (_req, res) => {
  res.json(await Transaction.find().sort({ date: -1, createdAt: -1 }));
}));

transactionRouter.post("/", wrap(async (req, res) => {
  const data = schema.parse(req.body);
  const sale = data.type === "sale";
  const total = data.quantity * data.unitPrice;
  if (data.paid > total) throw new HttpError(400, "Paid amount cannot be more than the total");

  const current = await Product.findById(data.product);
  if (!current) throw new HttpError(404, "Product not found");
  const mobile = current.category === "mobile";
  if (mobile) {
    if (data.imeis.length !== data.quantity) throw new HttpError(400, "Scan one IMEI for each phone");
    if (!data.party) throw new HttpError(400, sale ? "Enter the customer name" : "Enter who you bought the phone from");
  } else if (data.imeis.length) throw new HttpError(400, "IMEI numbers are only for mobiles");

  const before: any[] = await ImeiRecord.find({ imei: { $in: data.imeis } });
  for (const imei of data.imeis) {
    const record = before.find(r => r.imei === imei);
    if (!sale && record?.status === "in_stock") throw new HttpError(400, `IMEI ${imei} is already in stock`);
    if (sale && !record) throw new HttpError(400, `IMEI ${imei} is not in your stock. Add it through Purchases or Inventory first`);
    if (sale && record.status !== "in_stock") throw new HttpError(400, `IMEI ${imei} is already sold`);
    if (sale && String(record.product) !== data.product) throw new HttpError(400, `IMEI ${imei} belongs to a different product`);
  }
  const change = sale ? -data.quantity : data.quantity;

  // Checking and changing stock in one step stops two sales taking the same unit.
  const product = await Product.findOneAndUpdate(
    { _id: data.product, ...(sale ? { quantity: { $gte: data.quantity } } : {}) },
    { $inc: { quantity: change }, ...(sale ? {} : { $set: { purchasePrice: data.unitPrice } }) }
  ); // returns the product as it was before the update
  if (!product) throw new HttpError(400, sale ? "Not enough stock for this sale" : "Product not found");

  const id = new Types.ObjectId();
  const changed: string[] = [];
  try {
    for (const imei of data.imeis) {
      if (sale) {
        // Only succeeds while the phone is still in stock, so one IMEI cannot be sold twice.
        const claimed = await ImeiRecord.updateOne({ imei, status: "in_stock", product: data.product },
          { $set: { status: "sold", sale: id, soldAt: data.date } });
        if (!claimed.modifiedCount) throw new HttpError(400, `IMEI ${imei} is already sold`);
      } else {
        // If the phone is already in stock, the unique IMEI index rejects this.
        await ImeiRecord.updateOne({ imei, status: { $ne: "in_stock" } },
          { $set: { status: "in_stock", product: data.product, purchasePrice: data.unitPrice, purchase: id, sale: null, soldAt: null } },
          { upsert: true }).catch((e: any) => { throw e?.code === 11000 ? new HttpError(400, `IMEI ${imei} is already in stock`) : e; });
      }
      changed.push(imei);
    }
    const party = data.party ? await findOrCreateParty(sale, data.party, data.phone) : null;
    // A sold phone costs what was paid for that exact IMEI.
    const unitCost = !sale ? data.unitPrice : mobile
      ? before.reduce((sum, r) => sum + r.purchasePrice, 0) / before.length : product.purchasePrice;
    const item = await Transaction.create({ _id: id, ...data, total, unitCost, productName: product.name,
      phone: data.phone || party?.phone, ...(party ? { [sale ? "customer" : "supplier"]: party._id } : {}) });
    res.status(201).json(item);
  } catch (error) {
    for (const imei of changed) {
      const old = before.find(r => r.imei === imei);
      if (!old) await ImeiRecord.deleteMany({ imei });
      else await ImeiRecord.updateOne({ imei }, { $set: { status: old.status, product: old.product, purchasePrice: old.purchasePrice,
        purchase: old.purchase ?? null, sale: old.sale ?? null, soldAt: old.soldAt ?? null } });
    }
    await Product.updateOne({ _id: data.product }, { $inc: { quantity: -change }, $set: { purchasePrice: product.purchasePrice } });
    await Transaction.deleteOne({ _id: id });
    throw error;
  }
}));

// Deleting a sale returns the stock; deleting a purchase removes it.
transactionRouter.delete("/:id", wrap(async (req, res) => {
  const item = await Transaction.findById(req.params.id);
  if (!item) throw new HttpError(404, "Transaction not found");
  if (item.imeis.length) {
    const unchanged = await ImeiRecord.countDocuments({ imei: { $in: item.imeis },
      ...(item.type === "sale" ? { sale: item._id, status: "sold" } : { purchase: item._id, status: "in_stock" }) });
    if (unchanged !== item.imeis.length)
      throw new HttpError(400, "A phone in this record has since been sold or bought again, so it cannot be deleted");
  }
  if (item.type === "sale") {
    await Product.updateOne({ _id: item.product }, { $inc: { quantity: item.quantity } });
  } else {
    const removed = await Product.updateOne({ _id: item.product, quantity: { $gte: item.quantity } }, { $inc: { quantity: -item.quantity } });
    if (!removed.matchedCount && (await Product.exists({ _id: item.product })))
      throw new HttpError(400, "Some of this stock is already sold, so the purchase cannot be deleted");
  }
  if (item.type === "sale") await ImeiRecord.updateMany({ sale: item._id }, { $set: { status: "in_stock", sale: null, soldAt: null } });
  else for (const imei of item.imeis) {
    // A phone that was bought back goes back to "sold"; otherwise it leaves the list.
    const lastSale: any = await Transaction.findOne({ type: "sale", imeis: imei }).sort({ createdAt: -1 });
    if (!lastSale) { await ImeiRecord.deleteMany({ imei }); continue; }
    const earlier: any = await Transaction.findOne({ type: "purchase", imeis: imei, _id: { $ne: item._id } }).sort({ createdAt: -1 });
    await ImeiRecord.updateOne({ imei }, { $set: { status: "sold", sale: lastSale._id, soldAt: lastSale.date,
      product: lastSale.product, purchasePrice: lastSale.unitCost, purchase: earlier?._id ?? null } });
  }
  await item.deleteOne();
  res.json({ ok: true });
}));
