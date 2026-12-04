import type { Metadata } from "next";
import { IBM_Plex_Sans_Arabic } from "next/font/google";
import ThemeProvider from "@/components/theme/ThemeProvider";
import "./globals.css";

// Latin + Arabic in one family, so the walking directions match the rest of the site.
const plex = IBM_Plex_Sans_Arabic({
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-plex",
  display: "swap",
});

export const metadata: Metadata = {
  title: "FTTH CAD Intelligence",
  description: "DQODN FTTH drawings: network map, field progress and sheets for the site team.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={plex.variable} suppressHydrationWarning>
      <body className="bg-slate-50 font-sans text-slate-900 antialiased">
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
