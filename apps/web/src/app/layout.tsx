import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { SerwistProvider } from "@serwist/turbopack/react";
import "./globals.css";
import { AuthProvider } from "./providers";
import { ConnectivityBanner } from "./connectivity-banner";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  applicationName: "GOU Attendance",
  title: "GOU Attendance",
  description: "Offline-ready class attendance for Godfrey Okoye University.",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "GOU Attendance",
  },
  formatDetection: {
    telephone: false,
  },
  icons: {
    icon: "/gou-university-icon-192.png",
    apple: "/gou-university-icon-192.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#113791",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <SerwistProvider swUrl="/serwist/sw.js">
          <AuthProvider>
            <ConnectivityBanner />
            {children}
          </AuthProvider>
        </SerwistProvider>
      </body>
    </html>
  );
}
