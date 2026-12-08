import type { Metadata, Viewport } from "next";
import {
  Pixelify_Sans,
  Plus_Jakarta_Sans,
  Silkscreen,
} from "next/font/google";
import { AppShell } from "@/components/layout/AppShell";
import { getServerSession } from "@/lib/auth/session";
import "./globals.css";

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-jakarta",
  display: "swap",
});

const pixelifySans = Pixelify_Sans({
  subsets: ["latin"],
  weight: ["400", "600", "700"],
  variable: "--font-pixelify",
  display: "swap",
});

const silkscreen = Silkscreen({
  subsets: ["latin"],
  weight: ["400", "700"],
  variable: "--font-silkscreen",
  display: "swap",
});

export const metadata: Metadata = {
  title: "CookBook",
  description:
    "Discover, author, generate, schedule Meals, and track daily Nutrition Goals.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const session = await getServerSession();

  return (
    <html
      lang="en"
      className={`${plusJakartaSans.variable} ${pixelifySans.variable} ${silkscreen.variable}`}
    >
      <body className="font-sans antialiased">
        <AppShell session={session}>{children}</AppShell>
      </body>
    </html>
  );
}
