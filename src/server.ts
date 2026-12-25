import dns from "node:dns";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import rateLimit from "express-rate-limit";
import mongoose from "mongoose";
import { ZodError } from "zod";
import { env } from "./config/env.js";
import { connectDatabase } from "./config/db.js";
import { healthRouter } from "./routes/health.js";
import { authRouter } from "./routes/auth.js";
import { crud, schemas } from "./routes/crud.js";
import { transactionRouter } from "./routes/transactions.js";
import { imeiRouter } from "./routes/imeis.js";
import { customerRules, productRules, supplierRules } from "./routes/rules.js";
import { HttpError, requireAuth } from "./middleware/http.js";
import { Product } from "./models/Product.js";
import { Customer } from "./models/Customer.js";
import { Supplier } from "./models/Supplier.js";
import { Expense } from "./models/Expense.js";

// Fixes "querySrv ECONNREFUSED" when the system DNS refuses MongoDB Atlas lookups.
if (env.MONGODB_URI.startsWith("mongodb+srv://")) dns.setServers(["8.8.8.8", "1.1.1.1"]);

const app = express();
// Online hosts sit in front of the app; this lets the rate limit see each visitor's own address.
if (env.NODE_ENV === "production") app.set("trust proxy", 1);
app.use(helmet());
app.use(cors({ origin: env.FRONTEND_ORIGIN, credentials: true }));
app.use(express.json({ limit: "100kb" }));
app.use(cookieParser());
app.use(rateLimit({ windowMs: 15 * 60 * 1000, limit: 2000 }));
app.use("/api/health", healthRouter);
app.use("/api/auth", authRouter);
app.use("/api/products", requireAuth, crud(Product, schemas.product, productRules));
app.use("/api/customers", requireAuth, crud(Customer, schemas.customer, customerRules));
app.use("/api/suppliers", requireAuth, crud(Supplier, schemas.supplier, supplierRules));
app.use("/api/expenses", requireAuth, crud(Expense, schemas.expense));
app.use("/api/transactions", requireAuth, transactionRouter);
app.use("/api/imeis", requireAuth, imeiRouter);
app.use("/api", (_req, res) => res.status(404).json({ message: "Not found" }));

// Online, this one server also serves the built frontend, so there is only one address to open.
const site = fileURLToPath(new URL("../../frontend/dist", import.meta.url));
if (env.NODE_ENV === "production" && existsSync(site)) {
  app.use(express.static(site));
  app.get("*", (_req, res) => res.sendFile("index.html", { root: site }));
} else app.get("/", (_req, res) => res.json({ name: "Mobile Shop API", status: "running" }));

app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (err instanceof ZodError) {
    const issue = err.issues[0];
    return void res.status(400).json({ message: `${issue.path.join(".")}: ${issue.message}` });
  }
  if (err instanceof HttpError) return void res.status(err.status).json({ message: err.message });
  if (err instanceof mongoose.Error.CastError) return void res.status(400).json({ message: "Invalid record id" });
  console.error(err);
  res.status(500).json({ message: "Internal server error" });
});

await connectDatabase();
app.listen(env.PORT, () => console.log(`API listening on http://localhost:${env.PORT}`));
