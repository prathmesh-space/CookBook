import type { Metadata } from "next";
import { AppShell } from "@/components/layout/AppShell";
import { getServerSession } from "@/lib/auth/session";
import "./globals.css";

export const metadata: Metadata = {
  title: "CookBook",
  description:
    "Discover, author, generate, schedule Meals, and track daily Nutrition Goals.",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const session = await getServerSession();

  return (
    <html lang="en">
      <body className="antialiased">
        <AppShell session={session}>{children}</AppShell>
      </body>
    </html>
  );
}
