import type { Metadata, Viewport } from "next";

import "./globals.css";

export const metadata: Metadata = {
  title: "Smart Flood Detection & Road Safety Monitoring System",
  description:
    "Real-time flood detection and road safety dashboard driven by an HC-SR04 ultrasonic sensor over USB serial.",
  applicationName: "FloodWatch",
};

export const viewport: Viewport = {
  themeColor: "#060b15",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-background text-foreground antialiased">
        {children}
      </body>
    </html>
  );
}
