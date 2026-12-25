import { Router } from "express";
import type { Model } from "mongoose";
import { z, type AnyZodObject } from "zod";
import { HttpError, wrap } from "../middleware/http.js";

const text = z.string().trim().max(200).optional();
const required = z.string().trim().min(1, "This field is required").max(200);
const money = z.coerce.number().min(0);
const count = z.coerce.number().int().min(0);

export const schemas = {
  product: z.object({ name: required, brand: text, model: text, category: z.enum(["mobile", "accessory"]),
    storage: text, color: text, purchasePrice: money, sellingPrice: money, quantity: count, lowStockThreshold: count }),
  customer: z.object({ name: required, phone: text, address: text, openingBalance: z.coerce.number().default(0) }),
  supplier: z.object({ name: required, phone: text, address: text, openingBalance: z.coerce.number().default(0) }),
  expense: z.object({ title: required, category: text, amount: money, date: z.coerce.date() })
};

/** Extra rules for some record types. */
export type Rules = {
  create?: (data: any) => any;
  update?: (id: string, data: any) => Promise<any>;
  remove?: (id: string) => Promise<void>;
};

export function crud(Item: Model<any>, schema: AnyZodObject, rules: Rules = {}) {
  const router = Router();
  router.get("/", wrap(async (_req, res) => { res.json(await Item.find().sort({ createdAt: -1 })); }));
  router.post("/", wrap(async (req, res) => {
    const data = schema.parse(req.body);
    res.status(201).json(await Item.create(rules.create ? rules.create(data) : data));
  }));
  router.put("/:id", wrap(async (req, res) => {
    const data = schema.parse(req.body);
    const item = await Item.findByIdAndUpdate(req.params.id, rules.update ? await rules.update(String(req.params.id), data) : data, { new: true, runValidators: true });
    if (!item) throw new HttpError(404, "Record not found");
    res.json(item);
  }));
  router.delete("/:id", wrap(async (req, res) => {
    await rules.remove?.(String(req.params.id));
    if (!(await Item.findByIdAndDelete(req.params.id))) throw new HttpError(404, "Record not found");
    res.json({ ok: true });
  }));
  return router;
}
