// Cloudflare Worker: Yahoo proxy (/?url=), mali tablolar (/fin), KAP (/kap, /kapd), KV belge deposu (/kv/a alarmlar, /kv/u senkron) ve zamanlanmış alarm kontrolü.
import { ALARM_TTL, alarmMeta, runAlarms } from './alarms.js'

const ALLOWED = /^https:\/\/(query1|query2)\.finance\.yahoo\.com\//
const CODE = /^[A-Z2-9]{20}$/
const MAX_BODY = 1_000_000
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS',
  'Access-Control-Allow-Headers': '*',
}
const UA = { 'User-Agent': 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/126 Mobile Safari/537.36', Accept: 'application/json' }
const STOCK = /^[A-Z0-9]{3,6}$/
const IS_YATIRIM = 'https://www.isyatirim.com.tr/_layouts/15/IsYatirim.Website/Common/Data.aspx/MaliTablo'
const KAP = 'https://www.kap.org.tr/tr/api'
const pass = (r, maxAge) => new Response(r.body, { status: r.status, headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': r.ok ? `public, max-age=${maxAge}` : 'no-store' } })

// Mali tablolar (İş Yatırım): /fin?code=THYAO&group=XI_29&periods=2026-9,2026-6,2026-3,2025-12
async function financials(q) {
  const code = q.get('code') ?? ''
  const periods = (q.get('periods') ?? '').split(',').filter((p) => /^\d{4}-(3|6|9|12)$/.test(p)).slice(0, 4)
  const group = q.get('group') === 'UFRS_K' ? 'UFRS_K' : 'XI_29'
  if (!STOCK.test(code) || !periods.length) return new Response('Invalid query', { status: 400, headers: CORS })
  const args = periods.map((p, i) => `year${i + 1}=${p.split('-')[0]}&period${i + 1}=${p.split('-')[1]}`).join('&')
  const r = await fetch(`${IS_YATIRIM}?companyCode=${code}&exchange=TRY&financialGroup=${group}&${args}`, { headers: UA, cf: { cacheTtl: 3600, cacheEverything: true } })
  return pass(r, 3600)
}

// KAP bildirimleri: /kap?code=THYAO&days=180 — önce şirketin üye kimliği bulunur, sonra bildirimleri sorgulanır
async function disclosures(q) {
  const code = q.get('code') ?? ''
  if (!STOCK.test(code)) return new Response('Invalid query', { status: 400, headers: CORS })
  const members = await fetch(`${KAP}/member/filter/${code}`, { headers: UA, cf: { cacheTtl: 86400, cacheEverything: true } }).then((r) => (r.ok ? r.json() : [])).catch(() => [])
  // Arama ada göre de eşleştiği için birden çok şirket dönebilir (GARAN → Garanti grubu); hepsi istenir, uygulama hisse koduna göre süzer
  const oids = members.map((m) => m.mkkMemberOid).filter(Boolean).slice(0, 12)
  if (!oids.length) return json('[]')
  const day = (t) => new Date(t).toISOString().slice(0, 10)
  const days = Math.min(365, Math.max(7, +(q.get('days') ?? 180) || 180))
  const r = await fetch(`${KAP}/disclosure/members/byCriteria`, {
    method: 'POST',
    headers: { ...UA, 'Content-Type': 'application/json' },
    body: JSON.stringify({ fromDate: day(Date.now() - days * 86400_000), toDate: day(Date.now()), mkkMemberOidList: oids, subjectList: [] }),
  })
  return pass(r, 300)
}

// Tek bir KAP bildiriminin sayfası: /kapd?id=1698328 — ayrıştırma tarayıcıda yapılır (Worker işlemci süresi harcanmaz)
async function disclosure(q) {
  const id = q.get('id') ?? ''
  if (!/^\d{5,9}$/.test(id)) return new Response('Invalid query', { status: 400, headers: CORS })
  const r = await fetch(`https://www.kap.org.tr/tr/Bildirim/${id}`, { headers: { ...UA, Accept: 'text/html' }, cf: { cacheTtl: 86400, cacheEverything: true } })
  return new Response(r.body, { status: r.status, headers: { ...CORS, 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': `public, max-age=${r.ok ? 86400 : 60}` } })
}

// Günlük kapanış geçmişi (İş Yatırım), Yahoo'da olmayan semboller için: /hist?code=ALTINS1
async function closes(q) {
  const code = q.get('code') ?? ''
  if (!/^[A-Z0-9]{3,8}$/.test(code)) return new Response('Invalid query', { status: 400, headers: CORS })
  const to = `${new Date().getUTCFullYear() + 1}0101000000`
  const from = `${new Date().getUTCFullYear() - 10}0101000000`
  const r = await fetch(`https://www.isyatirim.com.tr/_Layouts/15/IsYatirim.Website/Common/ChartData.aspx/IndexHistoricalAll?period=1440&from=${from}&to=${to}&endeks=${code}`, { headers: UA, cf: { cacheTtl: 600, cacheEverything: true } })
  return pass(r, 600)
}

// Haber başlıkları: /news (genel, Türkçe) veya /news?symbol=BIST:THYAO
async function news(q) {
  const symbol = q.get('symbol') ?? ''
  if (symbol && !/^[A-Z_]{2,12}:[A-Z0-9!.]{1,12}$/.test(symbol)) return new Response('Invalid query', { status: 400, headers: CORS })
  const query = symbol ? `symbol=${encodeURIComponent(symbol)}` : 'category=stock&country=TR'
  const r = await fetch(`https://news-headlines.tradingview.com/v2/headlines?client=web&lang=tr&${query}`, { headers: UA, cf: { cacheTtl: 300, cacheEverything: true } })
  return pass(r, 300)
}

// Temettü ve sermaye artırımı geçmişi (İş Yatırım): /div?code=THYAO
async function dividends(q) {
  const code = q.get('code') ?? ''
  if (!STOCK.test(code)) return new Response('Invalid query', { status: 400, headers: CORS })
  const r = await fetch('https://www.isyatirim.com.tr/_layouts/15/IsYatirim.Website/StockInfo/CompanyInfoAjax.aspx/GetSermayeArttirimlari', {
    method: 'POST',
    headers: { ...UA, 'Content-Type': 'application/json; charset=UTF-8' },
    body: JSON.stringify({ hisseKodu: code, hisseTanimKodu: '', yil: 0, zaman: 'HEPSI', endeksKodu: '09', sektorKodu: '' }),
  })
  return pass(r, 3600)
}

const json = (body, status = 200) => new Response(body, { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

async function store(request, env, kind, code) {
  if (!CODE.test(code ?? '')) return json('{"error":"kod"}', 400)
  const key = `${kind}:${code}`
  if (request.method === 'GET') return json((await env.KV.get(key)) ?? 'null')
  if (request.method !== 'PUT') return json('{"error":"yöntem"}', 405)
  const body = await request.text()
  if (body.length > MAX_BODY) return json('{"error":"boyut"}', 413)
  if (kind !== 'a') await env.KV.put(key, body)
  else {
    // Alarm belgesi: alarm yoksa kayıt tutulmaz; varsa etkin alarm sayısı meta veriye yazılır (cron belgeyi okumadan eler).
    // Belge uygulama her açıldığında yenilenir; 60 gün hiç açılmayan cihazın alarmları silinir.
    let doc = null
    try {
      doc = JSON.parse(body)
    } catch {
      return json('{"error":"biçim"}', 400)
    }
    if (!doc?.alerts?.length && !doc?.deleted?.length) await env.KV.delete(key)
    else await env.KV.put(key, body, { expirationTtl: ALARM_TTL, metadata: alarmMeta(doc) })
  }
  return json('{"ok":true}')
}

async function proxy(target) {
  if (!target || !ALLOWED.test(target)) return new Response('Invalid url', { status: 400, headers: CORS })
  const upstream = await fetch(target, {
    headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' },
    cf: { cacheTtl: 5, cacheEverything: true },
  })
  const headers = new Headers(CORS)
  headers.set('Content-Type', upstream.headers.get('Content-Type') || 'application/json')
  headers.set('Cache-Control', 'public, max-age=5')
  return new Response(upstream.body, { status: upstream.status, headers })
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { headers: CORS })
    const url = new URL(request.url)
    if (url.pathname === '/news') return news(url.searchParams)
    if (url.pathname === '/div') return dividends(url.searchParams)
    if (url.pathname === '/hist') return closes(url.searchParams)
    if (url.pathname === '/fin') return financials(url.searchParams)
    if (url.pathname === '/kap') return disclosures(url.searchParams)
    if (url.pathname === '/kapd') return disclosure(url.searchParams)
    const kv = url.pathname.match(/^\/kv\/([au])$/)
    return kv ? store(request, env, kv[1], url.searchParams.get('code')) : proxy(url.searchParams.get('url'))
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil(runAlarms(env, new Date(event.scheduledTime)))
  },
}
