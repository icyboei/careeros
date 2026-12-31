import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth, type AuthSession } from "@/lib/auth";

export type AppRole = "USER" | "ADMIN";

export class UnauthorizedError extends Error {
  constructor(message = "Authentication required.") {
    super(message);
    this.name = "UnauthorizedError";
  }
}

export class ForbiddenError extends Error {
  constructor(message = "You do not have permission to perform this action.") {
    super(message);
    this.name = "ForbiddenError";
  }
}

/**
 * Pure role assertion for API routes and server actions.
 */
export function assertRole(
  session: AuthSession | null,
  allowedRoles: readonly AppRole[],
): AuthSession {
  if (!session) {
    throw new UnauthorizedError();
  }
  const userRole = session.user.role as AppRole | undefined;
  if (!userRole || !allowedRoles.includes(userRole)) {
    throw new ForbiddenError();
  }
  return session;
}

/**
 * Fetches the current session on the server.
 */
export async function getServerSession(): Promise<AuthSession | null> {
  return auth.api.getSession({
    headers: await headers(),
  });
}

/**
 * Ensures the request has an authenticated session; redirects to /sign-in otherwise.
 */
export async function requireAuthenticatedUser(): Promise<AuthSession> {
  const session = await getServerSession();
  if (!session) {
    redirect("/sign-in");
  }
  return session;
}

/**
 * Ensures the request has an authenticated session; throws otherwise.
 * Use in Server Actions and API route handlers.
 */
export async function requireAuthenticatedSession(): Promise<AuthSession> {
  const session = await getServerSession();
  return assertRole(session, ["USER", "ADMIN"]);
}

/**
 * Ensures the request has an authenticated ADMIN session; redirects otherwise.
 * Use in Server Components.
 */
export async function requireAdminUser(): Promise<AuthSession> {
  const session = await getServerSession();
  if (!session) {
    redirect("/sign-in");
  }
  if (session.user.role !== "ADMIN") {
    redirect("/");
  }
  return session;
}

/**
 * Ensures the request has an authenticated ADMIN session; throws otherwise.
 * Use in Server Actions and API route handlers.
 */
export async function requireAdminSession(): Promise<AuthSession> {
  const session = await getServerSession();
  return assertRole(session, ["ADMIN"]);
}
