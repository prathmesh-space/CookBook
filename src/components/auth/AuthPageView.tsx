import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth/AuthForm";
import {
  getAuthErrorMessage,
  getAuthPromptForPath,
  sanitizeNextPath,
} from "@/lib/auth/routes";
import { getServerSession } from "@/lib/auth/session";

export interface AuthPageSearchParams {
  next?: string | string[];
  errorCode?: string | string[];
}

function readSingleParam(value: string | string[] | undefined): string | null {
  if (typeof value === "string") return value;
  if (Array.isArray(value) && typeof value[0] === "string") return value[0];
  return null;
}

export async function AuthPageView({
  mode,
  searchParams,
}: {
  mode: "login" | "signup";
  searchParams: Promise<AuthPageSearchParams>;
}) {
  const params = await searchParams;
  const rawNext = readSingleParam(params.next);
  const safeNext = sanitizeNextPath(rawNext, "/");
  const initialError = getAuthErrorMessage(readSingleParam(params.errorCode));

  const session = await getServerSession();
  if (session) {
    redirect(safeNext);
  }

  return (
    <div className="py-4 sm:py-8">
      <AuthForm
        mode={mode}
        nextPath={safeNext}
        authPrompt={getAuthPromptForPath(rawNext)}
        initialError={initialError}
      />
    </div>
  );
}
