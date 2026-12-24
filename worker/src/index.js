const VALID_TARGETS = new Set(['github', 'x', 'orcid', 'blog', 'cv', 'gallery']);
const PV_COOLDOWN_SEC = 30;
const CLICK_COOLDOWN_SEC = 10;
const STALE_EVENT_SEC = 86400;

const BOT_RE =
  /bot|crawler|spider|slurp|bingpreview|mediapartners|adsbot|lighthouse|pagespeed|headlesschrome|phantomjs|puppeteer|playwright|selenium|curl|wget|python-requests|python-urllib|httpx|aiohttp|go-http-client|java\/|okhttp|axios|node-fetch|scrapy|bytespider|gptbot|claudebot|anthropic-ai|ccbot|ahrefs|semrush|mj12bot|dotbot|yandex|baiduspider|sogou|360spider|duckduckbot|facebookexternalhit|twitterbot|linkedinbot|slackbot|discordbot|telegrambot|whatsapp|applebot|petalbot|uptime|monitor|pingdom|statuscake/i;

function getAllowedOrigins(env) {
  return (env.ALLOWED_ORIGINS || 'https://bit-part-young.github.io')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function resolveCorsOrigin(request, env) {
  const origin = request.headers.get('Origin');
  if (!origin) return null;
  const allowed = getAllowedOrigins(env);
  if (allowed.includes('*')) return '*';
  return allowed.includes(origin) ? origin : null;
}

function isAllowedSource(request, env) {
  const allowed = getAllowedOrigins(env);
  if (allowed.includes('*')) return true;

  const origin = request.headers.get('Origin');
  if (origin) return allowed.includes(origin);

  const referer = request.headers.get('Referer');
  if (referer) {
    try {
      return allowed.includes(new URL(referer).origin);
    } catch {
      return false;
    }
  }
  return false;
}

function corsHeaders(corsOrigin) {
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    Vary: 'Origin',
  };
  if (corsOrigin) {
    headers['Access-Control-Allow-Origin'] = corsOrigin;
    headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'Content-Type';
    headers['Access-Control-Max-Age'] = '86400';
  }
  return headers;
}

function jsonResponse(data, status, corsOrigin) {
  return new Response(JSON.stringify(data), {
    status,
    headers: corsHeaders(corsOrigin),
  });
}

function isBotOrPrefetch(request) {
  const ua = request.headers.get('User-Agent') || '';
  if (!ua || BOT_RE.test(ua)) return true;

  const purpose = (
    request.headers.get('Sec-Purpose') ||
    request.headers.get('Purpose') ||
    ''
  ).toLowerCase();
  if (purpose.includes('prefetch') || purpose.includes('prerender')) return true;

  return false;
}

async function computeVisitorHash(request, env) {
  const ip =
    request.headers.get('CF-Connecting-IP') ||
    request.headers.get('X-Forwarded-For') ||
    'unknown';
  const ua = request.headers.get('User-Agent') || '';
  const salt = env.HASH_SALT || 'bit-part-young-default-salt';
  const data = new TextEncoder().encode(`${salt}|${ip}|${ua}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function readStats(db) {
  const [statsResult, uvRow] = await Promise.all([
    db.prepare('SELECT key, count FROM stats').all(),
    db.prepare('SELECT COUNT(*) AS count FROM visitors').first(),
  ]);

  let pv = 0;
  const clicks = {};
  for (const key of VALID_TARGETS) {
    clicks[key] = 0;
  }

  for (const row of statsResult.results || []) {
    if (row.key === 'pv') {
      pv = Number(row.count) || 0;
    } else if (row.key.startsWith('click:')) {
      const target = row.key.slice(6);
      if (VALID_TARGETS.has(target)) {
        clicks[target] = Number(row.count) || 0;
      }
    }
  }

  return {
    pv,
    uv: Number(uvRow?.count) || 0,
    clicks,
  };
}

async function acquireCooldown(db, eventKey, cooldownSec, nowSec) {
  const res = await db
    .prepare(
      'INSERT INTO recent_events (event_key, last_at) VALUES (?, ?) ON CONFLICT(event_key) DO UPDATE SET last_at = excluded.last_at WHERE excluded.last_at - recent_events.last_at >= ?'
    )
    .bind(eventKey, nowSec, cooldownSec)
    .run();
  return (res.meta?.changes || 0) > 0;
}

async function maybePruneRecentEvents(db, nowSec) {
  if (Math.random() >= 0.02) return;
  await db
    .prepare('DELETE FROM recent_events WHERE last_at < ?')
    .bind(nowSec - STALE_EVENT_SEC)
    .run();
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const corsOrigin = resolveCorsOrigin(request, env);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(corsOrigin) });
    }

    try {
      if (url.pathname === '/stats' && request.method === 'GET') {
        const stats = await readStats(env.DB);
        return jsonResponse(stats, 200, corsOrigin);
      }

      if (url.pathname === '/hit' && request.method === 'POST') {
        if (!isAllowedSource(request, env)) {
          return jsonResponse({ error: 'Forbidden origin' }, 403, corsOrigin);
        }

        if (!isBotOrPrefetch(request)) {
          const nowSec = Math.floor(Date.now() / 1000);
          const visitorHash = await computeVisitorHash(request, env);
          const allowed = await acquireCooldown(
            env.DB,
            `pv:${visitorHash}`,
            PV_COOLDOWN_SEC,
            nowSec
          );
          if (allowed) {
            await env.DB.batch([
              env.DB.prepare(
                "INSERT INTO stats (key, count) VALUES ('pv', 1) ON CONFLICT(key) DO UPDATE SET count = count + 1"
              ),
              env.DB.prepare(
                'INSERT OR IGNORE INTO visitors (hash, first_seen) VALUES (?, ?)'
              ).bind(visitorHash, nowSec),
            ]);
          }
          await maybePruneRecentEvents(env.DB, nowSec);
        }

        const stats = await readStats(env.DB);
        return jsonResponse(stats, 200, corsOrigin);
      }

      if (url.pathname === '/click' && request.method === 'POST') {
        if (!isAllowedSource(request, env)) {
          return jsonResponse({ error: 'Forbidden origin' }, 403, corsOrigin);
        }

        const target = url.searchParams.get('target') || '';
        if (!VALID_TARGETS.has(target)) {
          return jsonResponse({ error: 'Invalid target' }, 400, corsOrigin);
        }

        let counted = false;
        if (!isBotOrPrefetch(request)) {
          const nowSec = Math.floor(Date.now() / 1000);
          const visitorHash = await computeVisitorHash(request, env);
          const allowed = await acquireCooldown(
            env.DB,
            `click:${target}:${visitorHash}`,
            CLICK_COOLDOWN_SEC,
            nowSec
          );
          if (allowed) {
            await env.DB.prepare(
              'INSERT INTO stats (key, count) VALUES (?, 1) ON CONFLICT(key) DO UPDATE SET count = count + 1'
            )
              .bind(`click:${target}`)
              .run();
            counted = true;
          }
          await maybePruneRecentEvents(env.DB, nowSec);
        }

        return jsonResponse({ ok: true, counted }, 200, corsOrigin);
      }

      return jsonResponse({ error: 'Not found' }, 404, corsOrigin);
    } catch (err) {
      return jsonResponse({ error: 'Internal error' }, 500, corsOrigin);
    }
  },
};
