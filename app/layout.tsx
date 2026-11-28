import type { Metadata } from "next";
import "./style.css";

export const metadata: Metadata = {
  title: "Pandey Doodh Bhandar",
  description: "Voice Khata for Pandey Doodh Bhandar",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="hi"><body>{children}</body></html>;
}
