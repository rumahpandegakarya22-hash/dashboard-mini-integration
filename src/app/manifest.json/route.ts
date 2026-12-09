import { MEREK } from '@/config/merek';

export const dynamic = 'force-static';

export function GET() {
  return Response.json({
    name: `Mini App ${MEREK.nama}`,
    short_name: MEREK.namaPendek,
    start_url: '/',
    display: 'standalone',
    background_color: '#f9f2f0',
    theme_color: '#86463a',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' }
    ]
  });
}
