import { Request, Response, NextFunction } from "express";

export function ensureAuthenticated(req: Request, res: Response, next: NextFunction) {
  const session = req.session as any;
  
  if (!session || !session.userId) {
    return res.status(401).json({ success: false, error: "Authentication required" });
  }
  
  next();
}

export function ensureAdmin(req: Request, res: Response, next: NextFunction) {
  const session = req.session as any;
  
  if (!session || !session.userId) {
    return res.status(401).json({ success: false, error: "Authentication required" });
  }
  
  if (session.role !== "admin") {
    return res.status(403).json({ success: false, error: "Admin access required" });
  }
  
  next();
}
