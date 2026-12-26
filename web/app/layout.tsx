import type { Metadata, Viewport } from "next";
import { Archivo, Doto, JetBrains_Mono, Shantell_Sans, Space_Grotesk } from "next/font/google";
import "./base.css"; import "./room.css"; import "./clip.css"; import "./glass.css";
const grotesk = Space_Grotesk({ subsets: ["latin"], variable: "--grotesk" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--mono", preload: false });
const shantell = Shantell_Sans({ subsets: ["latin"], variable: "--shantell", preload: false });
const archivo = Archivo({ subsets: ["latin"], variable: "--archivo", axes: ["wdth"], preload: false });
const doto = Doto({ subsets: ["latin"], variable: "--doto", weight: ["900"], preload: false });
const fonts = [grotesk, mono, shantell, archivo, doto].map((f) => f.variable).join(" ");
export const metadata: Metadata = { title: "Overlap", description: "Freeze a real NBA play, move anyone, and see what the defence does about it." };
export const viewport: Viewport = { width: "device-width", initialScale: 1 };
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en" className={fonts}><body>{children}</body></html>;
}
