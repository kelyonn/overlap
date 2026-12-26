import type { Metadata, Viewport } from "next";
import { Archivo, Dela_Gothic_One, Doto, Familjen_Grotesk, JetBrains_Mono, Space_Grotesk } from "next/font/google";
import "./base.css"; import "./room.css"; import "./prog.css"; import "./glass.css";
const grotesk = Space_Grotesk({ subsets: ["latin"], variable: "--grotesk", preload: false });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--mono", preload: false });
const text = Familjen_Grotesk({ subsets: ["latin"], variable: "--text" });
const poster = Dela_Gothic_One({ subsets: ["latin"], variable: "--poster", weight: "400" });
const archivo = Archivo({ subsets: ["latin"], variable: "--archivo", axes: ["wdth"], preload: false });
const doto = Doto({ subsets: ["latin"], variable: "--doto", weight: ["900"], preload: false });
const fonts = [text, poster, grotesk, mono, archivo, doto].map((f) => f.variable).join(" ");
export const metadata: Metadata = { title: "Overlap", description: "Freeze a real NBA play, move anyone, and see what the defence does about it." };
export const viewport: Viewport = { width: "device-width", initialScale: 1 };
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en" className={fonts}><body>{children}</body></html>;
}
