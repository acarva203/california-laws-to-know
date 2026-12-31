import {labels, origin, shell} from '../.wrangler/form.mjs';

const escape = value => value.replace(/[&<>"']/g, char => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;',
})[char]);

function page(request, title, content, status = 200, extra = {}) {
  const html = shell.replace('<!--TITLE-->', title)
    .replace('<!--CONTENT-->', () => `<h1>${title}</h1>${content}`);
  return new Response(request.method === 'HEAD' ? null : html, {
    status, headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'private, no-store',
      'Referrer-Policy': 'same-origin',
      'X-Content-Type-Options': 'nosniff',
      'X-Robots-Tag': 'noindex, nofollow',
      'Content-Security-Policy': "default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
      ...extra,
    },
  });
}

function problem(request, message, status, extra) {
  return page(request, 'Report not sent',
    `<p>${message}</p><div class="actions"><a href="/corrections">Open a new form</a><a href="/">Back to directory</a></div>`,
    status, extra);
}

function validSource(source) {
  if (source.length > 2048 || !/^https?:\/\//i.test(source) || /\s/.test(source)) return false;
  try {
    const url = new URL(source);
    return !!url.hostname && !url.username && !url.password;
  } catch { return false; }
}

// Limit the encoded form before parsing, even when a browser streams the body.
async function fields(request) {
  const limit = 40 * 1024;
  if (Number(request.headers.get('Content-Length')) > limit) return null;
  const reader = request.body?.getReader();
  if (!reader) return new URLSearchParams();
  const decoder = new TextDecoder();
  let body = '', bytes = 0;
  while (true) {
    const {done, value} = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > limit) {
      await reader.cancel();
      return null;
    }
    body += decoder.decode(value, {stream:true});
  }
  return new URLSearchParams(body + decoder.decode());
}

export async function correctionPage(request, inbox, limiter) {
  const url = new URL(request.url);
  const keys = url.searchParams.getAll('law');
  const key = keys[0]?.toLowerCase();
  if (keys.length && (keys.length !== 1 || !Object.hasOwn(labels, key))) {
    return problem(request, 'We couldn’t find that entry. Open a new form and mention the bill number or page.', 404);
  }
  const [bill, year, title] = key ? labels[key] : [];
  const path = key ? '/laws/' + key + '/' : '/';
  const entry = key ? bill + ' (' + year + ') · ' + title : 'Directory';
  const action = key ? '/corrections?law=' + key : '/corrections';
  const back = `<a href="${path}">Back to ${key ? escape(bill) : 'directory'}</a>`;
  const subject = key
    ? `<p class="subject"><a href="${path}">${escape(bill)} (${year})</a> · ${escape(title)}</p>`
    : '<p class="subject">Include the page or bill number if you know it.</p>';
  let description = '', source = '', ticket = crypto.randomUUID();

  function form(errors = {}, status = 200) {
    const hint = name => errors[name]
      ? `<p class="error" role="alert" id="${name}Error">${errors[name]}</p>` : '';
    const invalid = name => errors[name] ?
      `aria-invalid="true" aria-describedby="${name}Error" ${Object.keys(errors)[0] === name ? 'autofocus' : ''}` : '';
    return page(request, 'Report a correction', `
      ${subject}
      <form action="${action}" method="post" autocomplete="off">
        <input type="hidden" name="ticket" value="${ticket}">
        <div class="field">
          <label for="description">What needs correcting?</label>
          <p class="hint" id="describe">Tell us what you saw and what you think should change.</p>
          <textarea id="description" name="description" rows="5" required maxlength="2000"
            ${invalid('description') || 'aria-describedby="describe"'}>${escape(description)}</textarea>
          ${hint('description')}
        </div>
        <div class="field">
          <label for="source">Source link <span>(optional)</span></label>
          <input id="source" name="source" type="url" inputmode="url" maxlength="2048"
            autocapitalize="off" spellcheck="false" value="${escape(source)}" ${invalid('source')}>
          ${hint('source')}
        </div>
        <p class="hint privacy">Your report goes to the guide’s private inbox on Cloudflare. Leave out personal details.</p>
        ${hint('submission')}
        <div class="actions"><button type="submit" class="primary">Send report</button>${back}</div>
      </form>`, status, status === 429 ? {'Retry-After': '60'} : {});
  }

  if (request.method === 'GET' || request.method === 'HEAD') return form();
  if (request.method !== 'POST') return problem(request, 'Use the form to send a report.', 405, {Allow:'GET, HEAD, POST'});
  const from = request.headers.get('Origin');
  if (from !== url.origin && !((!from || from === 'null') && request.headers.get('Sec-Fetch-Site') === 'same-origin')) {
    return problem(request, 'Open the form on California Laws to Know and try again.', 403);
  }
  if (request.headers.get('Content-Type')?.split(';')[0].trim() !== 'application/x-www-form-urlencoded') {
    return problem(request, 'Use the text fields on the form to send a report.', 415);
  }
  let data;
  try { data = await fields(request); }
  catch { return problem(request, 'The connection ended early. Go back and try again.', 400); }
  if (!data) return problem(request, 'The report is too long. Go back and shorten it to 2,000 characters.', 413);
  description = (data.get('description') || '').replace(/\r\n?/g, '\n').trim();
  source = (data.get('source') || '').trim();
  const errors = {};
  if (!description) errors.description = 'Describe the mistake before sending your report.';
  else if (description.length > 2000) errors.description = 'Shorten your description to 2,000 characters or fewer.';
  if (source && !validSource(source)) errors.source = 'Enter a full link starting with https:// or http://, or leave this field blank.';
  if (Object.keys(errors).length) return form(errors, 422);
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(data.get('ticket'))) {
    return form({submission:'This form is missing its reference. Check your report and send it again.'}, 400);
  }
  ticket = data.get('ticket');
  try {
    const {success} = await limiter.limit({key: request.headers.get('CF-Connecting-IP') || 'local'});
    if (!success) return form({submission:'Too many reports at once. Wait a minute and try again.'}, 429);
    // A browser reload repeats the same submission. Editing a report creates a new one.
    const bytes = new TextEncoder().encode(JSON.stringify([ticket, path, description, source]));
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    const id = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
    await inbox.getByName('inbox').submit({id, entry, page: origin + path, description, source});
  } catch {
    return form({submission:'We couldn’t confirm delivery. Your text is still here. Try sending it again in a moment.'}, 503);
  }
  return page(request, 'Report received',
    `<p>Thank you for flagging ${key ? 'a possible error in ' + escape(bill) + ' (' + year + ')' : 'a possible error in the directory'}. The editor will review your report before making any changes.</p>
    <div class="actions">${back}</div>`);
}
