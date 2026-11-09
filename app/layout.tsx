import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Bronk’s Garage 3D",
  description: "Inspeção automotiva e controle de serviços em 3D.",
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR">
      <body className="antialiased">{children}</body>
    </html>
  );
}
