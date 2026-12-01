import "./style.css";
import type { Metadata, Viewport } from "next";
export const metadata: Metadata = {
  title: "Wortschatz · Die digitale Schatzkiste",
  description: "Gemeinsam Wörter und Sätze für die Klasse sammeln.",
  referrer: "no-referrer",
};
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  interactiveWidget: "resizes-content",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="de">
      <body>{children}</body>
    </html>
  );
}
