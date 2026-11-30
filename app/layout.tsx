import type { Metadata } from "next";
import "@fontsource-variable/manrope";
import "@fontsource/noto-sans-bengali/bengali-400.css";
import "@fontsource/noto-sans-bengali/bengali-600.css";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Practice Desk | CTET Paper I", template: "%s | Practice Desk" },
  description: "CTET Paper I past papers with a timed exam, Bengali study notes, and a desk for revisiting mistakes.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <a className="skip-link" href="#main">Skip to content</a>
        {children}
      </body>
    </html>
  );
}
