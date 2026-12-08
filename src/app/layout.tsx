import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Water District Alerts", template: "%s · Water District Alerts" },
  description: "Water service alerts and problem reporting for rural water districts.",
};

export const viewport: Viewport = {
  themeColor: "#1d6fd1",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
