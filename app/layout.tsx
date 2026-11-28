import type { Metadata } from "next";
import "./style.css";

export const metadata: Metadata = {
  title: "Pandey Doodh Bhandar",
  description: "Voice Khata for Pandey Doodh Bhandar",
  manifest: "/manifest.webmanifest",
  applicationName: "Pandey Doodh Bhandar",
  appleWebApp: { capable: true, title: "Doodh Bhandar", statusBarStyle: "default" },
  icons: { icon: "/pwa-icon.svg", apple: "/pwa-icon.svg" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="hi"><body>{children}</body></html>;
}
