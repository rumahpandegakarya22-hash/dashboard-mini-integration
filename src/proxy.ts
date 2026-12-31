import { clerkClient, clerkMiddleware, createRouteMatcher } from '@clerk/nextjs/server';
import { NextResponse, type NextRequest } from 'next/server';
import { buildCsp, SECURITY_HEADERS } from '@/lib/core/csp';
import { bypassDevAktif } from '@/lib/core/dev-bypass';
import { STEPUP_COOKIE, susunAuthState } from '@/lib/core/auth';
import { guardBi } from '@/lib/bi/akses';

// Gerbang: memastikan ADA sesi Clerk; khusus /bi juga memeriksa role & 2FA di sini.
// Halaman lain memeriksa sendiri di page.tsx, API route lewat getSessionUser() dkk.
// Jangan andalkan layout.tsx: isi page tetap terkirim walau layout menolak.
const isPublicRoute = createRouteMatcher([
  '/login(.*)',
  '/sign-up(.*)',
  '/api/webhooks/clerk',
  '/api/health',
  '/api/cron/(.*)'
]);

const halamanBi = createRouteMatcher(['/bi(.*)']);

/**
 * CSP dipasang di sini, BUKAN di next.config.mjs headers().
 *
 * Next menyuntik inline <script> untuk hydration. CSP statis tidak bisa memberi
 * nonce ke script itu, sehingga terblokir `script-src-elem` dan React tidak
 * pernah hydrate — halaman blank total di produksi (dev lolos karena di sana
 * 'unsafe-inline' memang diizinkan untuk HMR). Nonce per-request menutup celah
 * itu tanpa melonggarkan CSP.
 */
function prepare(req: NextRequest): string {
  const nonce = crypto.randomUUID().replace(/-/g, '');
  const csp = buildCsp(nonce);
  // Next membaca nonce dari header REQUEST untuk menandai script bawaannya.
  req.headers.set('x-nonce', nonce);
  req.headers.set('Content-Security-Policy', csp);
  return csp;
}

/** Pasang CSP + header keamanan ke response. */
function seal(res: NextResponse, csp: string): NextResponse {
  res.headers.set('Content-Security-Policy', csp);
  for (const [k, v] of SECURITY_HEADERS) res.headers.set(k, v);
  return res;
}

export const proxy = clerkMiddleware(async (auth, req) => {
  const csp = prepare(req);
  const pass = () => seal(NextResponse.next({ request: { headers: req.headers } }), csp);

  if (isPublicRoute(req)) return pass();

  // Bypass login lokal — keputusan yang sama dengan bypassDev() di lib/core/auth.ts (satu fungsi bersama).
  if (bypassDevAktif()) return pass();

  const { userId, sessionId } = await auth();
  if (!userId) {
    if (req.nextUrl.pathname.startsWith('/api/')) {
      return seal(NextResponse.json({ error: 'Belum login.' }, { status: 401 }), csp);
    }
    const url = req.nextUrl.clone();
    url.pathname = '/login';
    return seal(NextResponse.redirect(url), csp);
  }
  if (halamanBi(req)) {
    // Dibaca langsung dari Clerk (bukan klaim token) supaya pencabutan role berlaku seketika.
    const cu = await (await clerkClient()).users.getUser(userId);
    const gate = guardBi(await susunAuthState(cu, sessionId!, req.cookies.get(STEPUP_COOKIE)?.value));
    if (gate !== true) return seal(NextResponse.redirect(new URL(gate, req.url)), csp);
  }
  return pass();
});

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|manifest.json|icons/).*)']
};
