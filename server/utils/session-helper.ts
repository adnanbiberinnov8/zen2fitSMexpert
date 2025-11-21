export interface SessionUser {
  userId?: string;
  username: string;
  role?: string;
}

export function getUserFromSession(req: any): SessionUser {
  const session = req.session as any;
  return {
    userId: session?.userId,
    username: session?.username || "system",
    role: session?.role,
  };
}
