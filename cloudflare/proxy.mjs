// Vercel serves the public directory. Only recovery responses are built here.
const origin = 'https://california-laws-to-know.vercel.app';
const requestHeaders = ['Accept','Accept-Language','Range','If-Range','If-None-Match','If-Modified-Since'];

function publicHeaders() {
  return new Headers({
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  });
}

function recovery(files, path, method, status, retryAfter) {
  const headers = publicHeaders();
  let file = '/' + status + '.html';
  if (status >= 500 && files.has(path)) {
    // These links must work even on a visitor's first request during an outage.
    file = path;
    status = 200;
  } else if (!files.has(file)) {
    file = '/503.html';
  }
  if (retryAfter && status >= 500) headers.set('Retry-After', retryAfter);
  headers.set('X-Guide-Recovery',file.slice(1));
  if (file === '/help.pdf') {
    headers.set('Content-Type','application/pdf');
    headers.set('Content-Disposition','inline; filename="California-Laws-Help.pdf"');
  } else {
    headers.set('Content-Type','text/html; charset=utf-8');
  }
  return new Response(method === 'HEAD' ? null : files.get(file), {status, headers});
}

export async function serve(request, files, fetchOrigin = fetch, timeoutMs = 10000) {
  const {method} = request;
  if (method !== 'GET' && method !== 'HEAD') {
    const headers = publicHeaders();
    headers.set('Allow','GET, HEAD');
    return new Response(null, {status:405, headers});
  }

  // Assign the path separately so a path starting with // cannot change the host.
  const incoming = new URL(request.url);
  const upstream = new URL(origin);
  upstream.pathname = incoming.pathname;
  upstream.search = incoming.search;
  // Public routing marker for Vercel's redirect rule. Set it here, independent
  // of visitor headers. It grants no access to private data or deployments.
  const headers = new Headers({'X-Guide-Origin':'cloudflare'});
  for (const name of requestHeaders) {
    if (request.headers.has(name)) headers.set(name,request.headers.get(name));
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(),timeoutMs);
  let res;
  try {
    res = await fetchOrigin(upstream.href, {method,headers,signal:controller.signal,redirect:'manual'});
  } catch {
    return recovery(files,incoming.pathname,method,controller.signal.aborted ? 504 : 502);
  } finally {
    clearTimeout(timer);
  }

  if (res.status === 404 || res.status >= 500) {
    res.body?.cancel().catch(() => {});
    return recovery(files,incoming.pathname,method,res.status,res.headers.get('Retry-After'));
  }

  const outgoing = new Headers(res.headers);
  outgoing.delete('Set-Cookie');
  const location = outgoing.get('Location');
  if (location && res.status >= 300 && res.status < 400) {
    // Follow canonical paths on the Worker, never on an arbitrary destination.
    let to;
    try { to = new URL(location,upstream); } catch { /* Invalid redirect. */ }
    if (to?.origin !== origin) {
      res.body?.cancel().catch(() => {});
      return recovery(files,incoming.pathname,method,502);
    }
    outgoing.set('Location',incoming.origin + to.pathname + to.search + to.hash);
  }
  return new Response(method === 'HEAD' ? null : res.body, {
    status:res.status, statusText:res.statusText, headers:outgoing,
  });
}
