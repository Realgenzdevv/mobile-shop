import { Router, type Response } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { env } from "../config/env.js";
import { User } from "../models/User.js";
import { HttpError, requireAuth, wrap } from "../middleware/http.js";

export const authRouter = Router();
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, skipSuccessfulRequests: true,
  message: { message: "Too many attempts. Try again in 15 minutes." } });

const cookie = { httpOnly: true, sameSite: "lax" as const, secure: env.NODE_ENV === "production" };
const password = z.string().min(8, "Password must be at least 8 characters").max(72);
const setupSchema = z.object({ name: z.string().trim().min(1, "Enter your name"), email: z.string().trim().email(), password });
const loginSchema = z.object({ email: z.string().trim().email(), password: z.string().min(1) });

function signIn(res: Response, user: { _id: unknown; name: string; email: string }) {
  const token = jwt.sign({ id: String(user._id) }, env.JWT_SECRET, { expiresIn: "8h" });
  res.cookie("token", token, { ...cookie, maxAge: 8 * 60 * 60 * 1000 });
  res.json({ name: user.name, email: user.email });
}

authRouter.get("/status", wrap(async (_req, res) => {
  res.json({ needsSetup: (await User.countDocuments()) === 0 });
}));

// Creates the owner account. Only works while there are no users.
authRouter.post("/setup", limiter, wrap(async (req, res) => {
  if (await User.countDocuments()) throw new HttpError(403, "Account already exists. Please sign in.");
  const data = setupSchema.parse(req.body);
  const user = await User.create({ name: data.name, email: data.email, passwordHash: await bcrypt.hash(data.password, 12) });
  signIn(res, user);
}));

authRouter.post("/login", limiter, wrap(async (req, res) => {
  const data = loginSchema.parse(req.body);
  const user = await User.findOne({ email: data.email.toLowerCase() });
  if (!user || !(await bcrypt.compare(data.password, user.passwordHash))) throw new HttpError(401, "Wrong email or password");
  signIn(res, user);
}));

authRouter.post("/logout", (_req, res) => { res.clearCookie("token", cookie).json({ ok: true }); });

authRouter.get("/me", requireAuth, wrap(async (_req, res) => {
  const user = await User.findById(res.locals.userId);
  if (!user) throw new HttpError(401, "Please sign in");
  res.json({ name: user.name, email: user.email });
}));

authRouter.post("/password", requireAuth, limiter, wrap(async (req, res) => {
  const data = z.object({ current: z.string().min(1), next: password }).parse(req.body);
  const user = await User.findById(res.locals.userId);
  if (!user || !(await bcrypt.compare(data.current, user.passwordHash))) throw new HttpError(400, "Current password is wrong");
  user.passwordHash = await bcrypt.hash(data.next, 12);
  await user.save();
  res.json({ ok: true });
}));
