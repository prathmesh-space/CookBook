import { cache } from "react";
import { redirect } from "next/navigation";
import { getCookBookApp } from "@/lib/app";
import { buildLoginRedirectUrl } from "@/lib/auth/routes";
import type { UserSession } from "@/lib/domain/types";

export const getServerSession = cache(
  async (): Promise<UserSession | null> => {
    const app = await getCookBookApp();
    return app.getSession();
  },
);

/**
 * Verifies an active server-side session for personal workspace routes
 * and redirects unauthenticated requests directly to /login without client flicker.
 */
export async function requireServerSession(
  currentPath: string,
): Promise<UserSession> {
  const session = await getServerSession();
  if (!session) {
    redirect(buildLoginRedirectUrl(currentPath));
  }
  return session;
}
