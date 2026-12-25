import type { NextFunction, Request, RequestHandler, Response } from "express";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

/** Express 4 does not catch errors from async handlers on its own. */
export const wrap = (fn: (req: Request, res: Response) => Promise<unknown>): RequestHandler =>
  (req, res, next) => { fn(req, res).catch(next); };

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  try {
    const payload = jwt.verify(req.cookies?.token ?? "", env.JWT_SECRET) as { id: string };
    res.locals.userId = payload.id;
    next();
  } catch {
    next(new HttpError(401, "Please sign in"));
  }
}
