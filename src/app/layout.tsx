import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
});

export const metadata: Metadata = {
  title: 'Imposter — Party Word Game',
  description:
    'A fast, mobile-first party word game for 3 to 15 players. Play on your own phones or pass-and-play on one device.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  themeColor: '#0b0f19',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={inter.variable}>
      <body className="min-h-dvh bg-[#0b0f19] text-slate-100 antialiased selection:bg-indigo-500/30">
        <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-4 py-5">
          {children}
        </div>
      </body>
    </html>
  );
}
