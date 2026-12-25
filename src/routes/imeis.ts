import { Router } from "express";
import { z } from "zod";
import { ImeiRecord } from "../models/ImeiRecord.js";
import { Product } from "../models/Product.js";
import { HttpError, wrap } from "../middleware/http.js";

export const imeiList = z.array(z.string().regex(/^\d{15}$/, "IMEI must be 15 digits")).max(200)
  .refine(list => new Set(list).size === list.length, "The same IMEI was scanned twice");

export const imeiRouter = Router();

imeiRouter.get("/", wrap(async (_req, res) => { res.json(await ImeiRecord.find().sort({ createdAt: -1 })); }));

// Adds IMEIs for phones you already have (opening stock). Purchases add their own IMEIs.
imeiRouter.post("/", wrap(async (req, res) => {
  const data = z.object({ product: z.string().regex(/^[a-f\d]{24}$/i), imeis: imeiList.refine(l => l.length > 0, "Scan at least one IMEI") }).parse(req.body);
  const product = await Product.findById(data.product);
  if (!product) throw new HttpError(404, "Product not found");
  if (product.category !== "mobile") throw new HttpError(400, "IMEI numbers are only for mobiles");
  const taken = await ImeiRecord.findOne({ imei: { $in: data.imeis } });
  if (taken) throw new HttpError(400, `IMEI ${taken.imei} is already saved`);
  const registered = await ImeiRecord.countDocuments({ product: product._id, status: "in_stock" });
  await ImeiRecord.insertMany(data.imeis.map(imei => ({ imei, product: product._id, purchasePrice: product.purchasePrice })));
  // Phones already counted get their IMEI first; any extra ones are added to stock.
  const extra = Math.max(registered + data.imeis.length - product.quantity, 0);
  if (extra) await Product.updateOne({ _id: product._id }, { $inc: { quantity: extra } });
  res.status(201).json({ ok: true });
}));
