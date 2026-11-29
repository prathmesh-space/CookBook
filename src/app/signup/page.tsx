import {
  AuthPageView,
  type AuthPageSearchParams,
} from "@/components/auth/AuthPageView";

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<AuthPageSearchParams>;
}) {
  return <AuthPageView mode="signup" searchParams={searchParams} />;
}
