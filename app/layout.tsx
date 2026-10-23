import type { Metadata,Viewport } from "next";
export const viewport:Viewport={width:"device-width",initialScale:1,viewportFit:"cover",themeColor:"#125c48"};

import { ThemeProvider } from "@/components/theme-provider";
import "./globals.css";
import { PwaStatus } from "@/components/PwaStatus";

export const metadata: Metadata = {
  appleWebApp: { capable: true, title: "CampusFix", statusBarStyle: "default" },
  icons: { apple: "/icon-192.png" },
  title: "CampusFix | NIT Patna",
  description: "Verified campus issue reporting, priority routing and resolution tracking for NIT Patna.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const themeScript = `
    (function() {
      try {
        var saved = localStorage.getItem('theme');
        var theme = saved || 'dark';
        if (theme === 'system') {
          theme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
        }
        document.documentElement.classList.add(theme);
      } catch (e) {}
    })();
  `;

  return (
    <html lang="en" suppressHydrationWarning>
      <body suppressHydrationWarning>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <ThemeProvider defaultTheme="dark">
          <PwaStatus />
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
