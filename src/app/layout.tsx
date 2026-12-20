import '@/styles/globals.css';
import '@/styles/theme-ops.css';
import '@/styles/theme-dashboard.css';
import '@/styles/dashboard-font.css';
import '@/styles/theme-inventory.css';
import '@/styles/sky-toggle.css';
import '@/styles/glass-calendar.css';
import '@/styles/origin-ui.css';
import '@/styles/theme-bi.css';
import type { Metadata, Viewport } from 'next';
import Script from 'next/script';
import { headers } from 'next/headers';
import { ClerkProvider } from '@clerk/nextjs';
import Providers from '@/components/Providers';
import { MEREK } from '@/config/merek';

/**
 * Inter dimuat via CSS @import di styles/dashboard-font.css (bukan
 * next/font/google) — menghindari kegagalan build Turbopack di Vercel.
 * Variabel --font-inter didefinisikan di sana; sisi ops tetap font sistem.
 */

export const metadata: Metadata = {
  title: MEREK.nama,
  description: `Dashboard manajemen & operasional harian ${MEREK.namaLengkap}`,
  manifest: '/manifest.json',
  appleWebApp: { capable: true, statusBarStyle: 'black-translucent', title: MEREK.namaPendek }
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f9f2f0' },
    { media: '(prefers-color-scheme: dark)', color: '#1b1614' }
  ]
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Nonce dibuat di proxy.ts. Tanpa ini, <script> Clerk diblokir CSP strict-dynamic.
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  return (
    <ClerkProvider nonce={nonce} dynamic>
      <html lang="id" suppressHydrationWarning>
        <body>
          <Script id="ktd-theme-init" strategy="beforeInteractive">
            {`try{var t=localStorage.getItem('ktd-theme');if(t==='light'||t==='dark')document.documentElement.setAttribute('data-theme',t)}catch(e){}`}
          </Script>
          <Providers>{children}</Providers>
        </body>
      </html>
    </ClerkProvider>
  );
}
