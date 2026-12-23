import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Twiggy + Genie — AI-Powered Food Ordering",
  description:
    "Discover restaurants, enforce dietary and allergen safety server-side, manage a live cart, and order through Genie or our authenticated remote MCP server.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 text-slate-900">{children}</body>
    </html>
  );
}
