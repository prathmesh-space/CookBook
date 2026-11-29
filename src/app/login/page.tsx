import {
  AuthPageView,
  type AuthPageSearchParams,
} from "@/components/auth/AuthPageView";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<AuthPageSearchParams>;
}) {
  return <AuthPageView mode="login" searchParams={searchParams} />;
}
