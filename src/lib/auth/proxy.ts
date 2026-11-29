import {
  buildLoginRedirectUrl,
  isPersonalWorkspacePath,
} from "@/lib/auth/routes";

export interface ProxyEvaluationInput {
  pathname: string;
  search: string;
  isAuthenticated: boolean;
  originUrl: string;
}

export interface ProxyEvaluationResult {
  redirectTo: string | null;
}

export function evaluateProxyRequest(
  input: ProxyEvaluationInput,
): ProxyEvaluationResult {
  if (!isPersonalWorkspacePath(input.pathname)) {
    return { redirectTo: null };
  }

  if (input.isAuthenticated) {
    return { redirectTo: null };
  }

  const nextPath = `${input.pathname}${input.search}`;
  const target = new URL(buildLoginRedirectUrl(nextPath), input.originUrl);
  return { redirectTo: target.toString() };
}
