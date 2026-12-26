import type { Metadata, Viewport } from "next";
import { Dela_Gothic_One, Familjen_Grotesk } from "next/font/google";
import "./base.css"; import "./prog.css";
const text = Familjen_Grotesk({ subsets: ["latin"], variable: "--text" });
const poster = Dela_Gothic_One({ subsets: ["latin"], variable: "--poster", weight: "400" });
const fonts = [text, poster].map((f) => f.variable).join(" ");
export const metadata: Metadata = { title: "Overlap", description: "Freeze a real NBA or A-League play, move anyone, and see what the defence does about it." };
export const viewport: Viewport = { width: "device-width", initialScale: 1 };
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en" className={fonts}><body>{children}</body></html>;
}
