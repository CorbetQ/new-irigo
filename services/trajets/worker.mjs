const levels = ['low', 'medium', 'high'];
const ttl = 35 * 60;
const tripPattern = /^[a-zA-Z0-9._:-]{1,120}$/;
const dayPattern = /^20\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])$/;
const parisDay = new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' });
const json = (body, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });

function validRun(trip, day, now) {
  return typeof trip === 'string' && tripPattern.test(trip) && typeof day === 'string' && dayPattern.test(day) &&
    [-1, 0, 1].some((offset) => parisDay.format(new Date((now + offset * 86400) * 1000)).replaceAll('-', '') === day);
}

async function bodyOf(request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  let length = 0;
  let data = '';
  const decoder = new TextDecoder();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return JSON.parse(data + decoder.decode());
      length += value.length;
      if (length > 700) { await reader.cancel(); return null; }
      data += decoder.decode(value, { stream: true });
    }
  } catch { return null; }
  finally { reader.releaseLock(); }
}

async function occupant(db, request, url, now) {
  if (request.method === 'GET') {
    const trip = url.searchParams.get('trip');
    const day = url.searchParams.get('day');
    if (!validRun(trip, day, now)) return json({ error: 'Course hors période' }, 400);
    const { results } = await db.prepare(`SELECT level, count(*) AS votes, max(seen) AS seen
      FROM occupancy WHERE trip = ? AND service_day = ? AND seen > ? GROUP BY level ORDER BY votes DESC, seen DESC`)
      .bind(trip, day, now - ttl).all();
    const seen = results.length ? Math.max(...results.map((row) => row.seen)) : null;
    return json({
      level: results[0]?.level ?? null, votes: results.reduce((sum, row) => sum + row.votes, 0), seen,
    });
  }
  if (request.method !== 'POST') return json({ error: 'Méthode non autorisée' }, 405);
  const body = await bodyOf(request);
  if (!body || !validRun(body.trip, body.day, now) || !levels.includes(body.level) ||
    typeof body.device !== 'string' || !/^[a-f0-9]{32}$/.test(body.device)) return json({ error: 'Signalement invalide' }, 400);
  const { trip, day, level, device } = body;
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${day}/${device}`)));
  const reporter = [...digest].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  const [, result] = await db.batch([
    db.prepare('DELETE FROM occupancy WHERE seen <= ?').bind(now - ttl),
    db.prepare(`INSERT INTO occupancy (trip, service_day, reporter, level, seen)
      SELECT ?, ?, ?, ?, ? WHERE
        (SELECT count(*) FROM occupancy WHERE reporter = ? AND seen > ?) < 8
        OR EXISTS (SELECT 1 FROM occupancy WHERE trip = ? AND service_day = ? AND reporter = ?)
      ON CONFLICT(trip, service_day, reporter) DO UPDATE SET level=excluded.level, seen=excluded.seen
      WHERE occupancy.seen <= excluded.seen - 30`)
      .bind(trip, day, reporter, level, now, reporter, now - ttl, trip, day, reporter),
  ]);
  return result.meta.changes ? json({ accepted: true }, 201) : json({ error: 'Réessaie dans un moment' }, 429);
}

const styles = `
:root{color-scheme:light dark;--paper:#f8f2ff;--ink:#221130;--panel:#fffaff;--border:#703ca1;--shadow:#ceb6e8}
@media(prefers-color-scheme:dark){:root{--paper:#180f25;--ink:#fff9f0;--panel:#2a1a3b;--border:#b38ade;--shadow:#40265d}}
*{box-sizing:border-box}body{margin:0;background:var(--paper);color:var(--ink);font:500 1rem/1.5 system-ui,sans-serif}
main{width:min(100% - 2rem,34rem);margin:clamp(2rem,9vw,7rem) auto 3rem}
a{color:inherit}header{font-weight:850;font-size:.95rem;letter-spacing:-.02em}h1{font-size:clamp(2.4rem,8vw,4rem);line-height:1;letter-spacing:-.055em;margin:1.2rem 0}
#summary{background:#e5ff45;color:#251238;border:2px solid #251238;border-radius:20px;padding:1rem 1.15rem;font-size:1.18rem;font-weight:850;box-shadow:4px 4px var(--shadow)}
ol{list-style:none;padding:0;display:grid;gap:.55rem}li{background:var(--panel);border:2px solid var(--border);border-radius:16px;padding:.65rem .85rem}
li strong{display:block;font-size:.87rem}#open{display:block;text-align:center;border-radius:16px;background:#802cf0;color:white;font-weight:800;text-decoration:none;padding:.75rem 1rem;margin:1.25rem 0}
#open[hidden]{display:none}footer{opacity:.83;font-size:.85rem}
`;
const page = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Trajet partagé · Maine en route</title><link rel="stylesheet" href="/trajet.css"><script defer src="/trajet.js"></script></head>
<body><main><header>Maine en route</header><h1>Trajet partagé</h1><p id="summary">Ouvre un lien partagé depuis l’application pour afficher le trajet.</p>
<ol id="legs"></ol><a id="open" hidden>Ouvrir dans Maine en route</a>
<footer><a href="https://github.com/CorbetQ/new-irigo/releases/latest">Télécharger Maine en route</a></footer></main></body></html>`;
const browserScript = `
try {
  const encoded = location.hash.slice(1);
  if (encoded.length > 12000) throw Error();
  if (encoded) {
    const raw = decodeURIComponent(encoded);
    const trip = JSON.parse(raw);
    const text = (value) => typeof value === 'string' && value.length > 0 && value.length <= 240;
    const time = (value) => Number.isInteger(value) && value > 0 && value < 4102444800;
    if (trip.v !== 1 || !text(trip.from?.name) || !text(trip.to?.name) || !time(trip.start) || !time(trip.end) ||
      !Array.isArray(trip.legs) || trip.legs.length < 1 || trip.legs.length > 12 || !trip.legs.every((leg) =>
        text(leg.from) && text(leg.to) && text(leg.mode) && time(leg.start) && time(leg.end))) throw Error();
    const day = new Intl.DateTimeFormat('fr-FR', { timeZone:'Europe/Paris', dateStyle:'long' });
    const clock = new Intl.DateTimeFormat('fr-FR', { timeZone:'Europe/Paris', hour:'2-digit', minute:'2-digit' });
    document.getElementById('summary').textContent = trip.from.name + ' → ' + trip.to.name + ' · ' +
      day.format(trip.start * 1000) + ' · ' + clock.format(trip.start * 1000) + '–' + clock.format(trip.end * 1000);
    for (const leg of trip.legs) {
      const item = document.createElement('li');
      const mode = document.createElement('strong');
      mode.textContent = leg.mode + ' · ' + clock.format(leg.start * 1000) + '–' + clock.format(leg.end * 1000);
      item.append(mode, document.createTextNode(leg.from + ' → ' + leg.to));
      document.getElementById('legs').append(item);
    }
    const open = document.getElementById('open');
    open.href = 'maineenroute://shared-trip?data=' + encodeURIComponent(raw);
    open.hidden = false;
  }
} catch {
  document.getElementById('summary').textContent = 'Ce lien de trajet est incomplet ou invalide.';
}
`;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/v1/occupancy') {
      if (!env.DB) return json({ error: 'Affluence indisponible' }, 503);
      try { return await occupant(env.DB, request, url, Math.floor(Date.now() / 1000)); }
      catch { return json({ error: 'Affluence indisponible' }, 503); }
    }
    if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, { status: 405 });
    const asset = {
      '/': [page, 'text/html'], '/trajet': [page, 'text/html'], '/trajet.css': [styles, 'text/css'],
      '/trajet.js': [browserScript, 'text/javascript'],
    }[url.pathname];
    if (!Array.isArray(asset)) return new Response('Introuvable', { status: 404 });
    return new Response(request.method === 'HEAD' ? null : asset[0], { headers: {
      'content-type': asset[1] + '; charset=utf-8', 'referrer-policy': 'no-referrer',
      'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self'; base-uri 'none'; frame-ancestors 'none'",
      'x-content-type-options': 'nosniff', 'cache-control': 'public, max-age=300',
    } });
  },
};
