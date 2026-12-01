/**
 * Cloudflare Pages Middleware: Redirect mitra.asisten-guru.my.id ke mitra.asisten-guru.id
 * Melindungi domain origin .my.id agar tidak pernah terekspose langsung ke pengguna.
 */
export async function onRequest(context: {
  request: Request;
  next: () => Promise<Response>;
}): Promise<Response> {
  const url = new URL(context.request.url);
  const host = url.hostname.toLowerCase();
  const fwdHost = (context.request.headers.get('x-forwarded-host') || '').split(',')[0].trim().split(':')[0].toLowerCase();

  // Keamanan Kritis: Blokir berkas arsip zip statis agar tidak ada kredensial yang bocor
  if (url.pathname.endsWith('.zip')) {
    return new Response('Not Found', {
      status: 404,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store, no-cache, must-revalidate'
      }
    });
  }

  // Jembatan Transparan MCP & OAuth 2.1 Discovery:
  // Meneruskan request /mcp dan /.well-known/* langsung ke Core Backend (cms.asisten-guru.my.id)
  // dengan tetap mempertahankan identitas publik mitra.asisten-guru.id
  if (
    url.pathname === '/mcp' ||
    url.pathname.startsWith('/mcp/') ||
    url.pathname.startsWith('/.well-known/')
  ) {
    const isMcpRoute = url.pathname === '/mcp' || url.pathname.startsWith('/mcp/');
    const acceptHeader = (context.request.headers.get('accept') || '').toLowerCase();
    const isBrowserHtmlNav =
      context.request.method === 'GET' &&
      acceptHeader.includes('text/html') &&
      !acceptHeader.includes('text/event-stream');

    // Proteksi Jalur /mcp dari Akses Browser Web:
    // Jalur /mcp adalah endpoint protokol mesin AI, bukan halaman web.
    // Alihkan browser (302 Redirect) ke halaman utama (/) domain resmi agar URL /mcp tidak terbuka di browser.
    if (isMcpRoute && isBrowserHtmlNav) {
      const publicOrigin =
        fwdHost === 'mitra.asisten-guru.id' || host === 'mitra.asisten-guru.my.id'
          ? 'https://mitra.asisten-guru.id'
          : url.origin;
      return Response.redirect(`${publicOrigin}/`, 302);
    }

    const targetUrl = new URL(url.pathname + url.search, 'https://cms.asisten-guru.my.id');
    const proxyHeaders = new Headers(context.request.headers);
    proxyHeaders.set('Host', 'cms.asisten-guru.my.id');
    proxyHeaders.set('X-Forwarded-Host', 'mitra.asisten-guru.id');
    proxyHeaders.set('X-Forwarded-Proto', 'https');

    const backendRes = await fetch(targetUrl.toString(), {
      method: context.request.method,
      headers: proxyHeaders,
      body:
        context.request.method !== 'GET' && context.request.method !== 'HEAD'
          ? context.request.body
          : undefined,
      redirect: 'manual'
    });

    return new Response(backendRes.body, {
      status: backendRes.status,
      statusText: backendRes.statusText,
      headers: backendRes.headers
    });
  }

  // Jika request ini diteruskan oleh reverse proxy worker (mitra.asisten-guru.id),
  // jangan di-redirect agar proxy dapat mengambil aset HTML/JS/CSS secara transparan.
  if (fwdHost === 'mitra.asisten-guru.id') {
    const response = await context.next();
    const headers = new Headers(response.headers);
    headers.set('Link', `<https://mitra.asisten-guru.id${url.pathname}>; rel="canonical"`);
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers
    });
  }

  // Jika crawler atau bot mencoba membaca robots.txt di mitra.asisten-guru.my.id, www.*, atau *.pages.dev:
  // Tolak seluruh perayapan mesin pencari secara mutlak.
  if ((host === 'mitra.asisten-guru.my.id' || host.startsWith('www.') || host.endsWith('.pages.dev')) && url.pathname.toLowerCase() === '/robots.txt') {
    return new Response("User-agent: *\nDisallow: /\n", {
      status: 200,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'X-Robots-Tag': 'noindex, nofollow, noarchive',
        'Cache-Control': 'public, max-age=86400'
      }
    });
  }

  // Jika mitra atau user mengakses mitra.asisten-guru.my.id, www.*, atau *.pages.dev secara langsung:
  // Berikan 301 Permanent Redirect ke mitra.asisten-guru.id disertai X-Robots-Tag noindex.
  if (host === 'mitra.asisten-guru.my.id' || host.startsWith('www.') || host.endsWith('.pages.dev')) {
    url.hostname = 'mitra.asisten-guru.id';
    url.protocol = 'https:';
    return new Response(null, {
      status: 301,
      headers: {
        'Location': url.toString(),
        'X-Robots-Tag': 'noindex, nofollow, noarchive',
        'Cache-Control': 'public, max-age=86400'
      }
    });
  }

  return context.next();
}
