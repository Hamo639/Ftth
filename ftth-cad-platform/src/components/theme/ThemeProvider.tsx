"use client";

import { ThemeProvider as NextThemesProvider } from "next-themes";

/** Light / dark / follow the phone: saved in the browser, applied before the page paints. */
export default function ThemeProvider({ children }: { children: React.ReactNode }) {
  return (
    <NextThemesProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      {children}
    </NextThemesProvider>
  );
}
