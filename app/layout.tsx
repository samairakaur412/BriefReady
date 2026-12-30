import type { Metadata, Viewport } from "next";
import { Crimson_Pro, Quicksand } from "next/font/google";
import "./globals.css";

// The client's words
const serif = Crimson_Pro({ subsets: ["latin", "latin-ext"], weight: ["400", "600"], variable: "--font-client" });
// Everything BriefReady says
const sans = Quicksand({ subsets: ["latin", "latin-ext"], weight: ["500", "600", "700"], variable: "--font-app" });

export const metadata: Metadata = {
  title: "BriefReady",
  description: "See what your client said, what they left vague, and what nobody has decided.",
};

export const viewport: Viewport = { themeColor: "#1F493B", colorScheme: "light" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${serif.variable} ${sans.variable}`}>
      <body>{children}</body>
    </html>
  );
}
