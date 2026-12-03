import type { Metadata, Viewport } from "next";
import "@fontsource/im-fell-english/latin-400.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Ghost Debts",
  description:
    "Snap a page of your credit notebook and get a verified digital ledger.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
