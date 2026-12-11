import type { Metadata, Viewport } from 'next';
import { Fraunces, JetBrains_Mono, Plus_Jakarta_Sans } from 'next/font/google';
import type { ReactNode } from 'react';
import { CookieConsent } from '@/components/legal/CookieConsent';
import './globals.css';

const fraunces = Fraunces({
  subsets: ['latin'],
  weight: ['400', '600', '700'],
  variable: '--font-fraunces',
  display: 'swap',
});

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-jakarta',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['500', '700'],
  variable: '--font-mono',
  display: 'swap',
});

const APP_URL = (process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000').replace(
  /\/+$/,
  '',
);

export const metadata: Metadata = {
  metadataBase: new URL(APP_URL),
  title: {
    default: 'Carte-52 — Marmotte, jeu de cartes en ligne',
    template: '%s | Carte-52',
  },
  description:
    'Jouez à Marmotte en ligne sur Carte-52 : tables privées de 2 à 8 joueurs, coupes en temps réel et pouvoirs Roi, Dame, Valet.',
  applicationName: 'Carte-52',
  manifest: '/manifest.webmanifest',
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/icons/favicon-16x16.png', sizes: '16x16', type: 'image/png' },
      { url: '/icons/favicon-32x32.png', sizes: '32x32', type: 'image/png' },
      { url: '/icons/icon.svg', type: 'image/svg+xml' },
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
    ],
    apple: [
      { url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' },
    ],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Marmotte',
  },
  openGraph: {
    type: 'website',
    locale: 'fr_FR',
    siteName: 'Carte-52',
    url: APP_URL,
    images: [
      {
        url: '/og-carte52.png',
        width: 1200,
        height: 630,
        alt: 'Carte-52 — Marmotte',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    images: ['/og-carte52.png'],
  },
};

export const viewport: Viewport = {
  themeColor: '#0F3122',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="fr"
      className={`${fraunces.variable} ${jakarta.variable} ${jetbrainsMono.variable}`}
    >
      <body className="min-h-dvh bg-[#0B1410] text-[#F2EFE8] font-sans antialiased selection:bg-[#D4AF37] selection:text-[#0B1410]">
        {children}
        <CookieConsent />
      </body>
    </html>
  );
}
