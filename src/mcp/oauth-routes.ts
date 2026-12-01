import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { Bindings, Variables } from '../types'
import { rateLimit } from '../middlewares/rate-limit'
import { hashToken } from '../utils/hash'
import { verifyHubJWT } from '../utils/hub-jwt'
import { resolveMaskedPublicOrigin, resolveUserMcpCapabilities } from './auth'

export const mcpOAuthRoutes = new Hono<{ Bindings: Bindings; Variables: Variables }>()

const PKCE_SESSION_TTL_MS = 10 * 60 * 1000 // 10 menit untuk proses login di browser
const AUTH_CODE_TTL_MS = 2 * 60 * 1000 // 2 menit untuk pertukaran authorization_code
const MCP_TOKEN_TTL_DAYS = 30 // 30 hari masa aktif token MCP hasil OAuth PKCE
const MAX_ACTIVE_KEYS_PER_USER = 5

const ALLOWED_NATIVE_CALLBACK_PATTERNS = [
  /^claude:\/\/claude\.ai\/api\/mcp\/auth_callback$/i,
  /^claude:\/\/(?:oauth|callback|auth|mcp)(?:\/[a-zA-Z0-9._\-\/]*)?$/i,
  /^chatgpt:\/\/(?:oauth|callback|auth|mcp)(?:\/[a-zA-Z0-9._\-\/]*)?$/i,
  /^openai:\/\/(?:oauth|callback|auth|mcp)(?:\/[a-zA-Z0-9._\-\/]*)?$/i
]

const ALLOWED_HTTPS_CALLBACK_HOSTS = new Set([
  'claude.ai',
  'chatgpt.com',
  'chat.openai.com',
  'platform.openai.com',
  'asisten-guru.id',
  'seo.asisten-guru.id',
  'mitra.asisten-guru.id',
  'asisten-guru.my.id',
  'cms.asisten-guru.my.id',
  'mitra.asisten-guru.my.id'
])

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function generateRandomBase64Url(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength)
  crypto.getRandomValues(bytes)
  let binary = ''
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i])
  }
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}

async function computePkceS256Challenge(verifier: string): Promise<string> {
  const encoder = new TextEncoder()
  const data = encoder.encode(verifier)
  const digest = await crypto.subtle.digest('SHA-256', data)
  const bytes = new Uint8Array(digest)
  let binary = ''
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i])
  }
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}

function timingSafeEqualStrings(a: string, b: string): boolean {
  const encoder = new TextEncoder()
  const bufA = encoder.encode(a)
  const bufB = encoder.encode(b)
  if (bufA.byteLength !== bufB.byteLength) {
    return false
  }
  let diff = 0
  for (let i = 0; i < bufA.byteLength; i++) {
    diff |= bufA[i] ^ bufB[i]
  }
  return diff === 0
}

/**
 * Validasi ketat redirect_uri MCP Client (Anti-Open Redirect & Anti-OAuth Phishing):
 * 1. Loopback lokal (RFC 8252: 127.0.0.1, localhost, [::1]) untuk Desktop AI Client (Claude Desktop, OpenAI Desktop).
 * 2. Skema URI aplikasi asisten AI resmi yang di-whitelist (claude://, chatgpt://, openai://).
 * 3. Host HTTPS platform asisten AI resmi yang di-whitelist (claude.ai, chatgpt.com, openai.com, *.asisten-guru.id).
 */
function isValidClientRedirectUri(uri: string): boolean {
  if (!uri || uri.length > 500) return false
  try {
    const parsed = new URL(uri)
    if (parsed.username || parsed.password) return false

    const host = parsed.hostname.toLowerCase()
    const protocol = parsed.protocol.toLowerCase()

    // 1. RFC 8252 Loopback HTTP untuk aplikasi desktop lokal
    if (
      protocol === 'http:' &&
      (host === '127.0.0.1' || host === 'localhost' || host === '[::1]')
    ) {
      return true
    }

    // 2. HTTPS hanya untuk domain resmi yang di-whitelist (Mencegah OAuth Phishing ke domain penyerang)
    if (protocol === 'https:') {
      if (
        host === '127.0.0.1' ||
        host === 'localhost' ||
        host === '[::1]' ||
        ALLOWED_HTTPS_CALLBACK_HOSTS.has(host)
      ) {
        return true
      }
      return false
    }

    // 3. Custom URI scheme khusus platform AI Content Assistant resmi tanpa wildcard *
    if (
      !uri.includes('*') &&
      !uri.includes('..') &&
      ALLOWED_NATIVE_CALLBACK_PATTERNS.some((pattern) => pattern.test(uri))
    ) {
      return true
    }

    return false
  } catch {
    return false
  }
}

function renderFriendlyHtmlPage(title: string, message: string, isError = false): Response {
  const safeTitle = escapeHtml(title)
  const safeMessage = escapeHtml(message)
  const accentColor = isError ? '#e11d48' : '#0d9488'
  const bgBadge = isError ? '#ffe4e6' : '#ccfbf1'
  const html = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeTitle} — Asisten Guru</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #f8fafc; color: #0f172a; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 1.5rem; }
    .card { background: #ffffff; max-width: 440px; width: 100%; border-radius: 1.25rem; padding: 2rem; box-shadow: 0 10px 30px rgba(15, 23, 42, 0.06); border: 1px solid #e2e8f0; text-align: center; }
    .badge { display: inline-block; padding: 0.35rem 0.85rem; border-radius: 999px; background: ${bgBadge}; color: ${accentColor}; font-weight: 700; font-size: 0.75rem; margin-bottom: 1rem; }
    h1 { font-size: 1.25rem; margin: 0 0 0.75rem; color: #0f172a; }
    p { font-size: 0.9rem; line-height: 1.6; color: #475569; margin: 0; }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">Otentikasi Terpadu Asisten Guru</div>
    <h1>${safeTitle}</h1>
    <p>${safeMessage}</p>
  </div>
</body>
</html>`
  return new Response(html, {
    status: isError ? 400 : 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY'
    }
  })
}

/**
 * 1. Dynamic Client Registration (RFC 7591)
 */
mcpOAuthRoutes.post(
  '/register',
  rateLimit(15, 60, 'rl_mcp_oauth_reg'),
  async (c) => {
    try {
      const body = await c.req.json().catch(() => ({} as Record<string, any>))
      const rawName = typeof body.client_name === 'string' ? body.client_name.trim() : ''
      const clientName = rawName
        ? rawName.replace(/[^\w\s.\-()]/g, '').slice(0, 80) || 'Asisten Guru MCP Agent'
        : 'Asisten Guru MCP Agent'

      const redirectUris = Array.isArray(body.redirect_uris)
        ? body.redirect_uris
            .filter((u: any) => typeof u === 'string' && isValidClientRedirectUri(u))
            .slice(0, 10)
        : []

      if (Array.isArray(body.redirect_uris) && body.redirect_uris.length > 0 && redirectUris.length === 0) {
        return c.json(
          {
            error: 'invalid_redirect_uri',
            error_description:
              'Alamat redirect_uri tidak diizinkan. Gunakan loopback lokal (127.0.0.1 / localhost) atau skema aplikasi resmi.'
          },
          400
        )
      }

      const clientId = `ag_mcp_client_${generateRandomBase64Url(12)}`

      c.header('Cache-Control', 'no-store')
      return c.json(
        {
          client_id: clientId,
          client_name: clientName,
          redirect_uris: redirectUris,
          grant_types: ['authorization_code', 'refresh_token'],
          response_types: ['code'],
          token_endpoint_auth_method: 'none'
        },
        201
      )
    } catch {
      return c.json(
        {
          error: 'invalid_client_metadata',
          error_description: 'Data pendaftaran aplikasi agen tidak valid.'
        },
        400
      )
    }
  }
)

/**
 * 2. OAuth 2.1 Authorization Endpoint (GET /api/mcp-oauth/authorize)
 * Menerima PKCE challenge dari MCP Client dan meneruskan pengguna ke Hub SSO (https://asisten-guru.id)
 * dengan alur PKCE S256 berlapis.
 */
mcpOAuthRoutes.get(
  '/authorize',
  rateLimit(20, 60, 'rl_mcp_oauth_authz'),
  async (c) => {
    const { publicOrigin, portalDomain, hubAppId } = resolveMaskedPublicOrigin(c)

    const responseType = (c.req.query('response_type') || 'code').trim()
    const clientId = (c.req.query('client_id') || 'mcp-client')
      .trim()
      .replace(/[^a-zA-Z0-9._\-]/g, '')
      .slice(0, 120)
    const redirectUri = (c.req.query('redirect_uri') || '').trim()
    const clientState = (c.req.query('state') || '').trim().slice(0, 255)
    const codeChallenge = (c.req.query('code_challenge') || '').trim()
    const codeChallengeMethod = (c.req.query('code_challenge_method') || 'S256').trim()

    if (responseType !== 'code') {
      return renderFriendlyHtmlPage(
        'Metode Otentikasi Tidak Didukung',
        'Sistem hanya mengizinkan alur OAuth 2.1 Authorization Code dengan PKCE (response_type=code).',
        true
      )
    }

    if (!clientId) {
      return renderFriendlyHtmlPage(
        'Identitas Klien Tidak Valid',
        'Parameter client_id tidak valid.',
        true
      )
    }

    if (!redirectUri || !isValidClientRedirectUri(redirectUri)) {
      return renderFriendlyHtmlPage(
        'Alamat Pengalihan Ditolak',
        'Alamat pengalihan (redirect_uri) dari aplikasi agen tidak dikenali atau berada di luar daftar aman.',
        true
      )
    }

    if (
      !codeChallenge ||
      codeChallenge.length < 43 ||
      codeChallenge.length > 128 ||
      !/^[A-Za-z0-9_-]+$/.test(codeChallenge) ||
      codeChallengeMethod !== 'S256'
    ) {
      return renderFriendlyHtmlPage(
        'Verifikasi Keamanan PKCE Wajib',
        'Aplikasi agen wajib menyertakan parameter PKCE (code_challenge 43-128 karakter & code_challenge_method=S256).',
        true
      )
    }

    // Bangun pasangan PKCE khusus antara Portal (*.asisten-guru.id) dan Hub Utama (https://asisten-guru.id)
    const hubState = generateRandomBase64Url(24)
    const hubCodeVerifier = generateRandomBase64Url(32)
    const hubCodeChallenge = await computePkceS256Challenge(hubCodeVerifier)
    const expiresAt = new Date(Date.now() + PKCE_SESSION_TTL_MS).toISOString()

    try {
      // Piggyback cleanup sesi kadaluwarsa
      c.executionCtx.waitUntil(
        c.env.DB.prepare('DELETE FROM mcp_oauth_sessions WHERE expires_at < ?')
          .bind(new Date().toISOString())
          .run()
          .catch(() => {})
      )

      await c.env.DB.prepare(
        `INSERT INTO mcp_oauth_sessions (
          id, client_id, client_redirect_uri, client_state,
          client_code_challenge, client_code_challenge_method,
          hub_code_verifier, portal_domain, expires_at
        ) VALUES (?, ?, ?, ?, ?, 'S256', ?, ?, ?)`
      )
        .bind(
          hubState,
          clientId,
          redirectUri,
          clientState || null,
          codeChallenge,
          hubCodeVerifier,
          portalDomain,
          expiresAt
        )
        .run()
    } catch {
      return renderFriendlyHtmlPage(
        'Layanan Sedang Sibuk',
        'Terjadi kendala saat menyiapkan sesi keamanan. Silakan coba beberapa saat lagi.',
        true
      )
    }

    // Callback tetap berada di bawah domain *.asisten-guru.id (seo.asisten-guru.id atau mitra.asisten-guru.id)
    const callbackUri = `${publicOrigin}/api/mcp-oauth/callback`

    // Arahkan pengguna ke Hub Utama Asisten Guru (https://asisten-guru.id) dengan PKCE S256
    const hubAuthorizeUrl = new URL('https://asisten-guru.id/')
    hubAuthorizeUrl.searchParams.set('sso_login', '1')
    hubAuthorizeUrl.searchParams.set('app_id', hubAppId)
    hubAuthorizeUrl.searchParams.set('redirect_uri', callbackUri)
    hubAuthorizeUrl.searchParams.set('state', hubState)
    hubAuthorizeUrl.searchParams.set('code_challenge', hubCodeChallenge)
    hubAuthorizeUrl.searchParams.set('code_challenge_method', 'S256')

    return c.redirect(hubAuthorizeUrl.toString(), 302)
  }
)

/**
 * 3. Hub SSO Callback Endpoint (GET /api/mcp-oauth/callback)
 * Menerima otorisasi dari https://asisten-guru.id, mengunci state secara atomik (Anti-Race Condition),
 * menukarkan PKCE auth_code ke Hub untuk mendapatkan RS256 JWT, memverifikasi app_id + RBAC + blokir Super Admin,
 * lalu mengalihkan kembali ke MCP Client.
 */
mcpOAuthRoutes.get(
  '/callback',
  rateLimit(20, 60, 'rl_mcp_oauth_cb'),
  async (c) => {
    const hubState = (c.req.query('state') || '').trim()
    const hubAuthCode = (c.req.query('code') || '').trim()
    const ssoError = (c.req.query('error') || '').trim()

    if (!hubState || hubState.length < 16 || hubState.length > 128) {
      return renderFriendlyHtmlPage(
        'Sesi Otentikasi Tidak Valid',
        'Parameter sesi keamanan tidak ditemukan. Silakan ulangi proses koneksi dari aplikasi agen Anda.',
        true
      )
    }

    // ATOMIC CLAIM (Anti-Race Condition / Double Callback):
    // Tandai auth_code_hash dengan nilai lock sementara ('LOCKED_<uuid>') hanya jika masih NULL.
    const lockMarker = `LOCKED_${crypto.randomUUID()}`
    const sessionRow = await c.env.DB.prepare(
      `UPDATE mcp_oauth_sessions
       SET auth_code_hash = ?
       WHERE id = ? AND auth_code_hash IS NULL
       RETURNING id, client_id, client_redirect_uri, client_state,
                 client_code_challenge, hub_code_verifier, portal_domain, expires_at`
    )
      .bind(lockMarker, hubState)
      .first<{
        id: string
        client_id: string
        client_redirect_uri: string
        client_state: string | null
        client_code_challenge: string
        hub_code_verifier: string
        portal_domain: 'writer' | 'seller'
        expires_at: string
      }>()

    if (!sessionRow) {
      return renderFriendlyHtmlPage(
        'Sesi Telah Kedaluwarsa atau Digunakan',
        'Sesi otentikasi tidak ditemukan atau sudah diproses sebelumnya. Silakan ulangi proses login dari aplikasi agen Anda.',
        true
      )
    }

    if (new Date(sessionRow.expires_at).getTime() <= Date.now()) {
      await c.env.DB.prepare('DELETE FROM mcp_oauth_sessions WHERE id = ?').bind(hubState).run()
      return renderFriendlyHtmlPage(
        'Sesi Telah Berakhir',
        'Batas waktu otentikasi (10 menit) telah habis. Silakan ulangi proses login dari aplikasi agen Anda.',
        true
      )
    }

    if (ssoError) {
      await c.env.DB.prepare('DELETE FROM mcp_oauth_sessions WHERE id = ?').bind(hubState).run()
      const redirectBack = new URL(sessionRow.client_redirect_uri)
      redirectBack.searchParams.set('error', 'access_denied')
      redirectBack.searchParams.set(
        'error_description',
        'Otentikasi dibatalkan atau ditolak di portal Asisten Guru.'
      )
      if (sessionRow.client_state) redirectBack.searchParams.set('state', sessionRow.client_state)
      return c.redirect(redirectBack.toString(), 302)
    }

    // HARDENING: Tolak keras mode implicit (?token=...). Wajib menggunakan PKCE code dari Hub!
    if (!hubAuthCode || !/^[a-fA-F0-9]{32,128}$/.test(hubAuthCode)) {
      await c.env.DB.prepare('DELETE FROM mcp_oauth_sessions WHERE id = ?').bind(hubState).run()
      return renderFriendlyHtmlPage(
        'Kode Otorisasi Tidak Valid',
        'Sistem mewajibkan pertukaran kode keamanan PKCE resmi dari portal utama Asisten Guru.',
        true
      )
    }

    // Tukarkan auth_code PKCE secara Server-to-Server ke Hub Utama (https://asisten-guru.id/api/sso/exchange)
    let hubJwt = ''
    try {
      const exchangeRes = await fetch('https://asisten-guru.id/api/sso/exchange', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: hubAuthCode,
          code_verifier: sessionRow.hub_code_verifier
        })
      })
      const exchangeData = (await exchangeRes.json().catch(() => null)) as {
        success?: boolean
        jwt?: string
      } | null

      if (!exchangeRes.ok || !exchangeData?.success || !exchangeData?.jwt) {
        await c.env.DB.prepare('DELETE FROM mcp_oauth_sessions WHERE id = ?').bind(hubState).run()
        return renderFriendlyHtmlPage(
          'Verifikasi PKCE Gagal',
          'Gagal memverifikasi kode otorisasi dengan server utama Asisten Guru. Silakan coba kembali.',
          true
        )
      }
      hubJwt = exchangeData.jwt
    } catch {
      await c.env.DB.prepare('DELETE FROM mcp_oauth_sessions WHERE id = ?').bind(hubState).run()
      return renderFriendlyHtmlPage(
        'Kendala Jaringan',
        'Tidak dapat menghubungi server autentikasi utama Asisten Guru. Silakan coba beberapa saat lagi.',
        true
      )
    }

    // Verifikasi tanda tangan kriptografi RS256 dari Hub Asisten Guru
    const publicKey = c.env.HUB_PUBLIC_KEY
    if (!publicKey) {
      await c.env.DB.prepare('DELETE FROM mcp_oauth_sessions WHERE id = ?').bind(hubState).run()
      return renderFriendlyHtmlPage(
        'Layanan Sedang Dalam Pemeliharaan',
        'Konfigurasi kunci keamanan sedang diperbarui. Silakan coba beberapa saat lagi.',
        true
      )
    }

    let hubPayload: any
    try {
      hubPayload = await verifyHubJWT(hubJwt, publicKey)
    } catch {
      await c.env.DB.prepare('DELETE FROM mcp_oauth_sessions WHERE id = ?').bind(hubState).run()
      return renderFriendlyHtmlPage(
        'Sesi Tidak Sah',
        'Tanda tangan keamanan sesi Anda tidak valid atau telah kedaluwarsa. Silakan masuk kembali.',
        true
      )
    }

    // HARDENING: Verifikasi kesesuaian klaim app_id pada JWT Hub dengan portal_domain sesi
    const expectedAppId =
      sessionRow.portal_domain === 'seller' ? 'mitra-asisten-guru' : 'seo-60936'
    if (hubPayload.app_id !== expectedAppId) {
      await c.env.DB.prepare('DELETE FROM mcp_oauth_sessions WHERE id = ?').bind(hubState).run()
      return renderFriendlyHtmlPage(
        'Ketidakcocokan Konteks Aplikasi',
        'Token otorisasi berasal dari aplikasi yang berbeda. Silakan ulangi proses login melalui jalur resmi.',
        true
      )
    }

    const email = String(hubPayload.email || '').trim().toLowerCase()
    const hubAccountId = String(hubPayload.account_id || hubPayload.sub || '').trim()
    if (!email || !hubAccountId) {
      await c.env.DB.prepare('DELETE FROM mcp_oauth_sessions WHERE id = ?').bind(hubState).run()
      return renderFriendlyHtmlPage(
        'Data Akun Tidak Lengkap',
        'Profil akun Asisten Guru Anda tidak memuat informasi email yang valid.',
        true
      )
    }

    // Cari seluruh akun terkait di database (berdasarkan email, id, atau hub_account_id)
    const matchedUsers = await c.env.DB.prepare(
      `SELECT id, is_active, COALESCE(mcp_blacklisted, 0) as mcp_blacklisted, mcp_blacklist_reason
       FROM users
       WHERE LOWER(email) = ? OR id = ? OR hub_account_id = ?`
    )
      .bind(email, hubAccountId, hubAccountId)
      .all<{
        id: string
        is_active: number
        mcp_blacklisted: number
        mcp_blacklist_reason: string | null
      }>()

    const rows = matchedUsers.results || []
    if (rows.length === 0) {
      await c.env.DB.prepare('DELETE FROM mcp_oauth_sessions WHERE id = ?').bind(hubState).run()
      return renderFriendlyHtmlPage(
        'Akun Belum Terdaftar di Portal',
        'Akun Asisten Guru Anda belum terdaftar sebagai Penulis atau Mitra Seller aktif. Silakan masuk ke dasbor portal terlebih dahulu untuk menyelesaikan pendaftaran.',
        true
      )
    }

    // PROTEKSI MUTLAK BLACKLIST MCP:
    // Jika salah satu rekaman identitas (email / id / hub_account_id) masuk daftar hitam MCP, tolak seketika!
    const blacklistedRow = rows.find((r) => Number(r.mcp_blacklisted) === 1)
    if (blacklistedRow) {
      const cleanupBatch = [
        c.env.DB.prepare('DELETE FROM mcp_oauth_sessions WHERE id = ?').bind(hubState),
        ...rows.flatMap((r) => [
          c.env.DB.prepare('DELETE FROM api_keys WHERE user_id = ?').bind(r.id),
          c.env.DB.prepare('DELETE FROM mcp_oauth_sessions WHERE user_id = ?').bind(r.id)
        ])
      ]
      await c.env.DB.batch(cleanupBatch).catch(() => {})

      return renderFriendlyHtmlPage(
        'Akses Layanan MCP Diblokir',
        'Akses layanan MCP untuk akun Anda telah diblokir (daftar hitam) oleh Super Admin. Anda tidak diizinkan menghubungkan asisten AI ke akun ini.',
        true
      )
    }

    const userRow = rows[0]

    // Verifikasi RBAC Real-Time & Proteksi Mutlak Super Admin
    let userCaps
    try {
      userCaps = await resolveUserMcpCapabilities(c.env.DB, userRow.id)
    } catch (err) {
      await c.env.DB.prepare('DELETE FROM mcp_oauth_sessions WHERE id = ?').bind(hubState).run()
      const safeErrMsg =
        err instanceof HTTPException
          ? err.message
          : 'Akun Anda tidak diizinkan menggunakan layanan MCP.'
      return renderFriendlyHtmlPage('Akses Ditolak', safeErrMsg, true)
    }

    if (sessionRow.portal_domain === 'writer' && !userCaps.eligibleForWriter) {
      await c.env.DB.prepare('DELETE FROM mcp_oauth_sessions WHERE id = ?').bind(hubState).run()
      return renderFriendlyHtmlPage(
        'Akses Penulis Belum Aktif',
        'Akun Anda belum memiliki status Penulis (Writer) yang disetujui untuk menghubungkan MCP Studio Konten & SEO.',
        true
      )
    }

    if (sessionRow.portal_domain === 'seller' && !userCaps.eligibleForSeller) {
      await c.env.DB.prepare('DELETE FROM mcp_oauth_sessions WHERE id = ?').bind(hubState).run()
      return renderFriendlyHtmlPage(
        'Akses Mitra Seller Belum Aktif',
        'Akun Anda belum memiliki status Mitra Seller yang disetujui untuk menghubungkan MCP Pusat Niaga Mitra.',
        true
      )
    }

    // Terbitkan one-time authorization_code untuk MCP Client
    const mcpAuthCode = `ag_code_${generateRandomBase64Url(32)}`
    const authCodeHash = await hashToken(mcpAuthCode)
    const codeExpiresAt = new Date(Date.now() + AUTH_CODE_TTL_MS).toISOString()

    const updateRes = await c.env.DB.prepare(
      `UPDATE mcp_oauth_sessions
       SET user_id = ?, auth_code_hash = ?, expires_at = ?
       WHERE id = ? AND auth_code_hash = ?`
    )
      .bind(userCaps.userId, authCodeHash, codeExpiresAt, hubState, lockMarker)
      .run()

    if (!updateRes.meta?.changes) {
      return renderFriendlyHtmlPage(
        'Sesi Tidak Dapat Diproses',
        'Terjadi konflik pemrosesan sesi. Silakan ulangi proses login.',
        true
      )
    }

    const clientRedirect = new URL(sessionRow.client_redirect_uri)
    clientRedirect.searchParams.set('code', mcpAuthCode)
    if (sessionRow.client_state) {
      clientRedirect.searchParams.set('state', sessionRow.client_state)
    }

    return c.redirect(clientRedirect.toString(), 302)
  }
)

/**
 * 4. OAuth 2.1 Token Endpoint (POST /api/mcp-oauth/token)
 * Memverifikasi code_verifier PKCE dari MCP Client secara atomik dan menerbitkan token terisolasi
 * (ag_writer_* untuk seo.asisten-guru.id atau ag_seller_* untuk mitra.asisten-guru.id).
 */
mcpOAuthRoutes.post(
  '/token',
  rateLimit(10, 60, 'rl_mcp_oauth_token'),
  async (c) => {
    c.header('Cache-Control', 'no-store')
    c.header('Pragma', 'no-cache')

    let grantType = ''
    let code = ''
    let codeVerifier = ''
    let redirectUri = ''
    let clientId = ''
    let refreshToken = ''

    const contentType = (c.req.header('Content-Type') || '').toLowerCase()
    try {
      if (contentType.includes('application/json')) {
        const body = await c.req.json()
        grantType = String(body.grant_type || '').trim()
        code = String(body.code || '').trim()
        codeVerifier = String(body.code_verifier || '').trim()
        redirectUri = String(body.redirect_uri || '').trim()
        clientId = String(body.client_id || '').trim()
        refreshToken = String(body.refresh_token || '').trim()
      } else {
        const formData = await c.req.parseBody()
        grantType = String(formData['grant_type'] || '').trim()
        code = String(formData['code'] || '').trim()
        codeVerifier = String(formData['code_verifier'] || '').trim()
        redirectUri = String(formData['redirect_uri'] || '').trim()
        clientId = String(formData['client_id'] || '').trim()
        refreshToken = String(formData['refresh_token'] || '').trim()
      }
    } catch {
      return c.json(
        {
          error: 'invalid_request',
          error_description: 'Format permintaan token tidak valid.'
        },
        400
      )
    }

    // Cabang 1: grant_type=refresh_token (Dukungan Mutlak Sesi Permanen ChatGPT & Klien OAuth)
    if (grantType === 'refresh_token') {
      if (!refreshToken || !refreshToken.startsWith('ag_refresh_') || refreshToken.length > 128) {
        return c.json(
          {
            error: 'invalid_grant',
            error_description: 'Parameter refresh_token tidak valid.'
          },
          400
        )
      }

      const refreshHash = await hashToken(refreshToken)
      const existingKey = await c.env.DB.prepare(
        `SELECT id, user_id, domain_scope, scopes, expires_at, is_active
         FROM api_keys
         WHERE key_hash = ? AND is_active = 1`
      )
        .bind(refreshHash)
        .first<{
          id: string
          user_id: string
          domain_scope: 'writer' | 'seller' | 'all'
          scopes: string
          expires_at: string
          is_active: number
        }>()

      if (!existingKey || new Date(existingKey.expires_at).getTime() <= Date.now()) {
        return c.json(
          {
            error: 'invalid_grant',
            error_description: 'Sesi refresh token tidak valid atau telah kedaluwarsa. Silakan masuk kembali.'
          },
          400
        )
      }

      let userCaps
      try {
        userCaps = await resolveUserMcpCapabilities(c.env.DB, existingKey.user_id)
      } catch (err) {
        const safeMsg =
          err instanceof HTTPException ? err.message : 'Akun Anda tidak memiliki izin untuk menggunakan MCP.'
        return c.json({ error: 'access_denied', error_description: safeMsg }, 403)
      }

      const domainScope = existingKey.domain_scope === 'seller' ? 'seller' : 'writer'
      const prefixTag = domainScope === 'seller' ? 'ag_seller_' : 'ag_writer_'
      const newAccessToken = `${prefixTag}${generateRandomBase64Url(32)}`
      const newRefreshToken = `ag_refresh_${generateRandomBase64Url(32)}`
      const newAccessHash = await hashToken(newAccessToken)
      const newRefreshHash = await hashToken(newRefreshToken)
      const expiresInSeconds = MCP_TOKEN_TTL_DAYS * 24 * 60 * 60
      const expiresAtIso = new Date(Date.now() + expiresInSeconds * 1000).toISOString()

      const newKeyId = crypto.randomUUID()
      const newRefreshKeyId = `rt_${newKeyId}`

      // Hapus refresh token lama beserta access token pasangannya (deterministik & legacy)
      const oldPairedAccessId = existingKey.id.startsWith('rt_') ? existingKey.id.slice(3) : null
      const deleteStmts: any[] = [
        c.env.DB.prepare('DELETE FROM api_keys WHERE id = ?').bind(existingKey.id)
      ]
      if (oldPairedAccessId) {
        deleteStmts.push(c.env.DB.prepare('DELETE FROM api_keys WHERE id = ?').bind(oldPairedAccessId))
      }
      deleteStmts.push(
        c.env.DB.prepare(
          `DELETE FROM api_keys 
           WHERE user_id = ? 
             AND domain_scope = ? 
             AND expires_at = ? 
             AND key_prefix NOT LIKE 'ag_refresh_%'`
        ).bind(existingKey.user_id, existingKey.domain_scope, existingKey.expires_at)
      )

      await c.env.DB.batch([
        ...deleteStmts,
        c.env.DB.prepare(
          `INSERT INTO api_keys (id, user_id, name, domain_scope, key_prefix, key_hash, scopes, expires_at, is_active)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`
        ).bind(
          newKeyId,
          userCaps.userId,
          `Sesi PKCE Asisten Guru (${domainScope.toUpperCase()})`,
          domainScope,
          `${newAccessToken.slice(0, 14)}...`,
          newAccessHash,
          existingKey.scopes,
          expiresAtIso
        ),
        c.env.DB.prepare(
          `INSERT INTO api_keys (id, user_id, name, domain_scope, key_prefix, key_hash, scopes, expires_at, is_active)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`
        ).bind(
          newRefreshKeyId,
          userCaps.userId,
          `Refresh Token PKCE (${domainScope.toUpperCase()})`,
          domainScope,
          `${newRefreshToken.slice(0, 14)}...`,
          newRefreshHash,
          existingKey.scopes,
          expiresAtIso
        )
      ])

      let scopesArr: string[] = []
      try {
        scopesArr = JSON.parse(existingKey.scopes || '[]')
      } catch {
        scopesArr = domainScope === 'seller' ? ['offline_access', 'products:read', 'products:draft:write'] : ['offline_access', 'posts:read', 'posts:draft:write']
      }

      if (!scopesArr.includes('offline_access')) {
        scopesArr.unshift('offline_access')
      }

      return c.json({
        access_token: newAccessToken,
        token_type: 'Bearer',
        expires_in: expiresInSeconds,
        refresh_token: newRefreshToken,
        scope: Array.isArray(scopesArr) ? scopesArr.join(' ') : 'posts:read posts:draft:write',
        domain_scope: domainScope
      })
    }

    // Cabang 2: grant_type=authorization_code
    if (grantType !== 'authorization_code' || !code || !codeVerifier) {
      return c.json(
        {
          error: 'invalid_request',
          error_description:
            'Parameter grant_type=authorization_code, code, dan code_verifier wajib disertakan.'
        },
        400
      )
    }

    // RFC 7636 §4.1: code_verifier wajib memiliki panjang 43..128 karakter [A-Za-z0-9._~-]
    if (
      !code.startsWith('ag_code_') ||
      code.length > 128 ||
      codeVerifier.length < 43 ||
      codeVerifier.length > 128 ||
      !/^[A-Za-z0-9._~-]+$/.test(codeVerifier)
    ) {
      return c.json(
        {
          error: 'invalid_grant',
          error_description: 'Format kode otorisasi atau code_verifier PKCE tidak memenuhi standar.'
        },
        400
      )
    }

    const authCodeHash = await hashToken(code)

    // Konsumsi authorization_code secara atomik (One-Time Use)
    const deleted = await c.env.DB.prepare(
      `DELETE FROM mcp_oauth_sessions
       WHERE auth_code_hash = ?
       RETURNING user_id, client_id, client_redirect_uri, client_code_challenge, client_code_challenge_method, portal_domain, expires_at`
    )
      .bind(authCodeHash)
      .first<{
        user_id: string | null
        client_id: string
        client_redirect_uri: string
        client_code_challenge: string
        client_code_challenge_method: string
        portal_domain: 'writer' | 'seller'
        expires_at: string
      }>()

    if (!deleted || !deleted.user_id) {
      return c.json(
        {
          error: 'invalid_grant',
          error_description: 'Kode otorisasi tidak valid atau sudah pernah digunakan.'
        },
        400
      )
    }

    if (new Date(deleted.expires_at).getTime() <= Date.now()) {
      return c.json(
        {
          error: 'invalid_grant',
          error_description: 'Kode otorisasi telah kedaluwarsa. Silakan ulangi proses autentikasi.'
        },
        400
      )
    }

    // Validasi kesesuaian redirect_uri dan client_id (RFC 6749 §4.1.3)
    if (redirectUri && redirectUri !== deleted.client_redirect_uri) {
      return c.json(
        {
          error: 'invalid_grant',
          error_description: 'Parameter redirect_uri tidak sesuai dengan sesi otorisasi awal.'
        },
        400
      )
    }

    if (clientId && clientId !== deleted.client_id) {
      return c.json(
        {
          error: 'invalid_grant',
          error_description: 'Parameter client_id tidak sesuai dengan sesi otorisasi awal.'
        },
        400
      )
    }

    // Verifikasi PKCE S256
    if (deleted.client_code_challenge_method !== 'S256') {
      return c.json(
        {
          error: 'invalid_grant',
          error_description: 'Metode PKCE tidak didukung.'
        },
        400
      )
    }

    const computedChallenge = await computePkceS256Challenge(codeVerifier)
    if (!timingSafeEqualStrings(computedChallenge, deleted.client_code_challenge)) {
      return c.json(
        {
          error: 'invalid_grant',
          error_description: 'Verifikasi keamanan PKCE (code_verifier) gagal.'
        },
        400
      )
    }

    // Verifikasi ulang kapabilitas RBAC Real-Time (Rule #5)
    let userCaps
    try {
      userCaps = await resolveUserMcpCapabilities(c.env.DB, deleted.user_id)
    } catch (err) {
      const safeMsg =
        err instanceof HTTPException ? err.message : 'Akun tidak memiliki izin untuk mengakses MCP.'
      return c.json(
        {
          error: 'access_denied',
          error_description: safeMsg
        },
        403
      )
    }

    // Kunci domain_scope berdasarkan portal tempat user melakukan otentikasi (Anti-Token Mixing)
    const domainScope = deleted.portal_domain === 'seller' ? 'seller' : 'writer'
    if (domainScope === 'writer' && !userCaps.eligibleForWriter) {
      return c.json(
        {
          error: 'access_denied',
          error_description: 'Status kepenulisan akun Anda belum aktif.'
        },
        403
      )
    }
    if (domainScope === 'seller' && !userCaps.eligibleForSeller) {
      return c.json(
        {
          error: 'access_denied',
          error_description: 'Status kemitraan seller akun Anda belum aktif.'
        },
        403
      )
    }

    const nowIso = new Date().toISOString()
    const prefixTag = domainScope === 'seller' ? 'ag_seller_' : 'ag_writer_'
    const rawToken = `${prefixTag}${generateRandomBase64Url(32)}`
    const rawRefreshToken = `ag_refresh_${generateRandomBase64Url(32)}`
    const keyHash = await hashToken(rawToken)
    const refreshHash = await hashToken(rawRefreshToken)
    const keyPrefix = `${rawToken.slice(0, 14)}...`
    const refreshPrefix = `${rawRefreshToken.slice(0, 14)}...`
    const keyId = crypto.randomUUID()
    const refreshKeyId = `rt_${keyId}`
    const expiresInSeconds = MCP_TOKEN_TTL_DAYS * 24 * 60 * 60
    const expiresAtIso = new Date(Date.now() + expiresInSeconds * 1000).toISOString()

    const scopesList =
      domainScope === 'seller'
        ? ['offline_access', 'products:read', 'products:draft:write', 'media:upload', 'guidelines:seller']
        : ['offline_access', 'posts:read', 'posts:draft:write', 'media:upload', 'guidelines:writer']

    try {
      // 1. Bersihkan token kedaluwarsa milik user ini
      await c.env.DB.prepare('DELETE FROM api_keys WHERE user_id = ? AND expires_at <= ?')
        .bind(userCaps.userId, nowIso)
        .run()

      // 2. Cegah penumpukan token tanpa batas (Anti-Table Flood):
      // Kuota MAX_ACTIVE_KEYS_PER_USER (5) hanya menghitung token operasional/agent aktif (bukan refresh token).
      const activeKeys = await c.env.DB.prepare(
        `SELECT id, domain_scope, expires_at FROM api_keys
         WHERE user_id = ? AND is_active = 1 AND key_prefix NOT LIKE 'ag_refresh_%'
         ORDER BY created_at ASC`
      )
        .bind(userCaps.userId)
        .all<{ id: string; domain_scope: string; expires_at: string }>()

      const activeList = activeKeys.results || []
      if (activeList.length >= MAX_ACTIVE_KEYS_PER_USER) {
        const toDeleteCount = activeList.length - MAX_ACTIVE_KEYS_PER_USER + 1
        const purgeStmts: any[] = []
        for (let i = 0; i < toDeleteCount && i < activeList.length; i++) {
          const oldAtId = activeList[i].id
          const oldRtId = `rt_${oldAtId}`
          purgeStmts.push(
            c.env.DB.prepare('DELETE FROM api_keys WHERE id = ? AND user_id = ?').bind(oldAtId, userCaps.userId),
            c.env.DB.prepare('DELETE FROM api_keys WHERE id = ? AND user_id = ?').bind(oldRtId, userCaps.userId),
            c.env.DB.prepare(
              `DELETE FROM api_keys 
               WHERE user_id = ? 
                 AND domain_scope = ? 
                 AND expires_at = ? 
                 AND key_prefix LIKE 'ag_refresh_%'`
            ).bind(userCaps.userId, activeList[i].domain_scope, activeList[i].expires_at)
          )
        }
        if (purgeStmts.length > 0) {
          await c.env.DB.batch(purgeStmts)
        }
      }

      // 3. Simpan token baru (Pasangan Access Token dan Refresh Token PKCE)
      await c.env.DB.batch([
        c.env.DB.prepare(
          `INSERT INTO api_keys (id, user_id, name, domain_scope, key_prefix, key_hash, scopes, expires_at, is_active)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`
        ).bind(
          keyId,
          userCaps.userId,
          `Sesi PKCE Asisten Guru (${domainScope.toUpperCase()})`,
          domainScope,
          keyPrefix,
          keyHash,
          JSON.stringify(scopesList),
          expiresAtIso
        ),
        c.env.DB.prepare(
          `INSERT INTO api_keys (id, user_id, name, domain_scope, key_prefix, key_hash, scopes, expires_at, is_active)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`
        ).bind(
          refreshKeyId,
          userCaps.userId,
          `Refresh Token PKCE (${domainScope.toUpperCase()})`,
          domainScope,
          refreshPrefix,
          refreshHash,
          JSON.stringify(scopesList),
          expiresAtIso
        )
      ])
    } catch {
      return c.json(
        {
          error: 'server_error',
          error_description: 'Terjadi kendala saat menyimpan sesi akses. Silakan coba lagi.'
        },
        500
      )
    }

    return c.json({
      access_token: rawToken,
      token_type: 'Bearer',
      expires_in: expiresInSeconds,
      refresh_token: rawRefreshToken,
      scope: scopesList.join(' '),
      domain_scope: domainScope
    })
  }
)
