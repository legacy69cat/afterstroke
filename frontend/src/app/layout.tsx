import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "RehabBridge",
  description: "Персональная платформа домашней реабилитации",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ru">
      <body>
        <a className="skip-link" href="#main">Перейти к основному содержимому</a>
        {children}
      </body>
    </html>
  );
}
