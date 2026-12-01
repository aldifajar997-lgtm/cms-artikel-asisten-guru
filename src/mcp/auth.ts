import { Context, Next } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { Bindings, Variables } from '../types'
import { hashToken } from '../utils/hash'
import { isSuperAdmin, isAdmin, isEditorialStaff, isMitraManager } from '../utils/rbac'

export type McpDomainScope = 'writer' | 'seller' | 'all'

export interface McpUserCapabilities {
  userId: string
  email: string
  name: string | null
  avatarUrl: string | null
  targetMinWords: number
  roles: string[]
  writerStatus: string
  sellerStatus: string
  isRoleAdmin: boolean
  isRoleKurator: boolean
  isRoleManager: boolean
  /** Apakah secara RBAC real-time diizinkan menggunakan fitur Writer di MCP */
  eligibleForWriter: boolean
  /** Apakah secara RBAC real-time diizinkan menggunakan fitur Seller di MCP */
  eligibleForSeller: boolean
}

export interface McpAuthenticatedSession {
  apiKeyId: string
  apiKeyName: string
  domainScope: McpDomainScope
  publicOrigin: string
  portalDomain: 'writer' | 'seller'
  user: McpUserCapabilities
  /** Kapabilitas efektif setelah mengiriskan RBAC real-time dengan domain_scope token */
  effective: {
    canWriteArticles: boolean
    canCreateProducts: boolean
  }
}

/**
 * Resolusi domain publik resmi (asisten-guru.id) dengan masking penuh.
 * Menjamin domain internal (*.my.id) TIDAK PERNAH bocor ke klien MCP, header OAuth, atau URL media.
 */
export function resolveMaskedPublicOrigin(
  c: Context<{ Bindings: Bindings; Variables: Variables }>
): {
  publicOrigin: string
  portalDomain: 'writer' | 'seller'
  hubAppId: 'seo-60936' | 'mitra-asisten-guru'
} {
  const reqUrl = new URL(c.req.url)
  const forwardedHost = (c.req.header('X-Forwarded-Host') || c.req.header('Host') || reqUrl.host)
    .split(',')[0]
    .trim()
    .toLowerCase()
  const hostOnly = forwardedHost.split(':')[0]
  const portalHint = (c.req.query('portal') || '').toLowerCase()

  const isLocalDev = hostOnly === 'localhost' || hostOnly === '127.0.0.1'

  // HARDENING: Query param ?portal= hanya diizinkan pada lingkungan local dev.
  // Di produksi, portalDomain ditentukan mutlak dari hostname resmi (mitra.asisten-guru.id vs seo.asisten-guru.id).
  const isSellerPortal = isLocalDev
    ? portalHint === 'seller' || portalHint === 'mitra'
    : hostOnly === 'mitra.asisten-guru.id' || hostOnly === 'mitra.asisten-guru.my.id'

  if (isLocalDev) {
    return {
      publicOrigin: `${reqUrl.protocol}//${forwardedHost}`,
      portalDomain: isSellerPortal ? 'seller' : 'writer',
      hubAppId: isSellerPortal ? 'mitra-asisten-guru' : 'seo-60936'
    }
  }

  if (isSellerPortal) {
    return {
      publicOrigin: 'https://mitra.asisten-guru.id',
      portalDomain: 'seller',
      hubAppId: 'mitra-asisten-guru'
    }
  }

  return {
    publicOrigin: 'https://seo.asisten-guru.id',
    portalDomain: 'writer',
    hubAppId: 'seo-60936'
  }
}

function createOAuthUnauthorizedException(
  publicOrigin: string,
  portalDomain: 'writer' | 'seller',
  message: string
): HTTPException {
  const scope =
    portalDomain === 'seller'
      ? 'products:read products:draft:write'
      : 'posts:read posts:draft:write'
  const wwwAuth = `Bearer resource_metadata="${publicOrigin}/.well-known/oauth-protected-resource", scope="${scope}"`

  const res = new Response(
    JSON.stringify({
      error: 'Unauthorized',
      message
    }),
    {
      status: 401,
      headers: {
        'Content-Type': 'application/json',
        'WWW-Authenticate': wwwAuth
      }
    }
  )
  return new HTTPException(401, { message, res })
}

/**
 * Resolusi kapabilitas RBAC pengguna secara real-time dari database D1 (Rule #5).
 * Aturan Khusus MCP:
 * 1. Super Admin DILARANG KERAS menggunakan MCP untuk meminimalkan celah keamanan.
 * 2. Admin bertindak sebagai Writer + Seller.
 * 3. Manager (Manager Kemitraan & Produk) bertindak sebagai Seller.
 * 4. Kurator (Editor) bertindak sebagai Writer.
 * 5. Pengguna biasa diverifikasi ketat dari writer_status === 'approved' (Writer) dan seller_status === 'approved' (Seller).
 * 6. Tidak ada sistem kurasi menggunakan AI di MCP (semua peran hanya mengelola draf miliknya sendiri).
 */
export async function resolveUserMcpCapabilities(
  db: D1Database,
  userId: string
): Promise<McpUserCapabilities> {
  if (!userId || userId === 'super_admin') {
    throw new HTTPException(403, {
      message: 'Demi keamanan sistem, akun Super Admin tidak diizinkan menggunakan layanan MCP.'
    })
  }

  // OPTIMASI KONKURENSI (D1 Single-Batch Roundtrip):
  // Gabungkan kueri profil pengguna (beserta cek blacklist lintas-akun) dan kueri user_roles
  // dalam 1 batch D1 untuk memangkas separuh latensi roundtrip pada setiap panggilan tool MCP.
  const [userBatchRes, roleBatchRes] = await db.batch([
    db
      .prepare(
        `SELECT id, email, name, avatar_url, is_active, writer_status, seller_status, target_min_words,
                COALESCE(mcp_blacklisted, 0) as mcp_blacklisted,
                mcp_blacklist_reason,
                (SELECT COUNT(*) FROM users u2
                 WHERE (LOWER(u2.email) = LOWER(users.email)
                        OR (users.hub_account_id IS NOT NULL AND users.hub_account_id != '' AND u2.hub_account_id = users.hub_account_id))
                   AND COALESCE(u2.mcp_blacklisted, 0) = 1) as email_blacklisted_count
         FROM users WHERE id = ?`
      )
      .bind(userId),
    db
      .prepare(
        `SELECT r.name as role_name, r.id as role_id
         FROM user_roles ur
         JOIN roles r ON ur.role_id = r.id
         WHERE ur.user_id = ?`
      )
      .bind(userId)
  ])

  const userRow = (userBatchRes.results?.[0] || null) as {
    id: string
    email: string
    name: string | null
    avatar_url: string | null
    is_active: number
    writer_status: string | null
    seller_status: string | null
    target_min_words: number | null
    mcp_blacklisted: number
    mcp_blacklist_reason: string | null
    email_blacklisted_count: number
  } | null

  if (!userRow || userRow.is_active === 0) {
    throw new HTTPException(403, {
      message: 'Akun tidak ditemukan atau sedang dinonaktifkan.'
    })
  }

  // PROTEKSI MUTLAK BLACKLIST MCP:
  // Jika akun ini (atau akun dengan email yang sama) masuk dalam daftar hitam MCP oleh Super Admin,
  // cabut paksa seluruh sisa token/sesi OAuth dan tolak akses seketika tanpa celah.
  if (Number(userRow.mcp_blacklisted) === 1 || Number(userRow.email_blacklisted_count) > 0) {
    await db
      .batch([
        db.prepare('DELETE FROM api_keys WHERE user_id = ?').bind(userRow.id),
        db.prepare('DELETE FROM mcp_oauth_sessions WHERE user_id = ?').bind(userRow.id)
      ])
      .catch(() => {})

    throw new HTTPException(403, {
      message:
        'Akses layanan MCP untuk akun Anda telah diblokir (daftar hitam) oleh Super Admin. Seluruh sesi dan token MCP Anda telah dinonaktifkan.'
    })
  }

  const roleRows = (roleBatchRes.results || []) as Array<{ role_name: string; role_id: string }>

  const roles = Array.from(
    new Set(
      roleRows
        .flatMap((r) => [r.role_name, r.role_id])
        .filter(Boolean)
    )
  )

  // Proteksi Mutlak: Tolak jika memiliki role Super Admin di database
  if (isSuperAdmin(userId, roles)) {
    throw new HTTPException(403, {
      message: 'Demi keamanan sistem, akun Super Admin tidak diizinkan menggunakan layanan MCP.'
    })
  }

  const writerStatus = userRow.writer_status || 'none'
  const sellerStatus = userRow.seller_status || 'none'

  const roleAdmin = isAdmin(userId, roles) // Admin (bukan Super Admin karena sudah dicek di atas)
  const roleKurator = isEditorialStaff(roles) // Editor / Kurator
  const roleManager = isMitraManager(roles) // Manager Kemitraan & Produk

  // Penentuan hak akses Writer:
  // - Admin: Writer + Seller
  // - Kurator (Editor): Writer
  // - User / Writer: Wajib memiliki writer_status === 'approved'
  const eligibleForWriter =
    roleAdmin || roleKurator || writerStatus === 'approved'

  // Penentuan hak akses Seller:
  // - Admin: Writer + Seller
  // - Manager: Seller
  // - User / Seller: Wajib memiliki seller_status === 'approved'
  const eligibleForSeller =
    roleAdmin || roleManager || sellerStatus === 'approved'

  return {
    userId: userRow.id,
    email: userRow.email,
    name: userRow.name,
    avatarUrl: userRow.avatar_url,
    targetMinWords: userRow.target_min_words || 1000,
    roles,
    writerStatus,
    sellerStatus,
    isRoleAdmin: roleAdmin,
    isRoleKurator: roleKurator,
    isRoleManager: roleManager,
    eligibleForWriter,
    eligibleForSeller
  }
}

/**
 * Verifikasi raw string token MCP dan kembalikan sesi terisolasi.
 * Fungsi ini dapat dipanggil baik dari Authorization header maupun argumen tool langsung.
 */
export async function authenticateRawMcpToken(
  db: D1Database,
  rawKey: string,
  publicOrigin: string,
  portalDomain: 'writer' | 'seller',
  executionCtx?: ExecutionContext
): Promise<McpAuthenticatedSession> {
  const cleanKey = (rawKey || '').trim()
  if (!cleanKey || !cleanKey.startsWith('ag_')) {
    throw createOAuthUnauthorizedException(
      publicOrigin,
      portalDomain,
      'Format token MCP tidak dikenali. Gunakan token resmi dengan awalan ag_writer_, ag_seller_, atau ag_admin_.'
    )
  }

  const keyHash = await hashToken(cleanKey)

  let keyRecord: {
    id: string
    user_id: string
    name: string
    domain_scope: McpDomainScope
    key_prefix?: string
    expires_at: string
    last_used_at: string | null
    is_active: number
  } | null = null

  try {
    keyRecord = await db.prepare(
      `SELECT id, user_id, name, domain_scope, key_prefix, expires_at, last_used_at, is_active
       FROM api_keys
       WHERE key_hash = ?`
    )
      .bind(keyHash)
      .first()
  } catch (err) {
    throw new HTTPException(503, {
      message: 'Layanan autentikasi agen sedang dalam pemeliharaan. Silakan coba beberapa saat lagi.'
    })
  }

  if (!keyRecord || keyRecord.is_active === 0) {
    throw createOAuthUnauthorizedException(
      publicOrigin,
      portalDomain,
      'Token MCP tidak valid atau telah dicabut. Silakan masuk kembali atau buat token baru di pengaturan akun.'
    )
  }

  // Proteksi Mutlak: Refresh Token hanya untuk token endpoint OAuth, dilarang dipakai sebagai Bearer token API /mcp
  if (keyRecord.key_prefix?.startsWith('ag_refresh_') || keyRecord.name?.startsWith('Refresh Token')) {
    throw createOAuthUnauthorizedException(
      publicOrigin,
      portalDomain,
      'Token ini adalah token penyegaran (Refresh Token) dan tidak dapat digunakan sebagai token akses API. Gunakan token akses MCP Anda.'
    )
  }

  // Cek kedaluwarsa (Rule #1: Semua token wajib memiliki waktu expire)
  const expiresAtMs = new Date(keyRecord.expires_at).getTime()
  if (isNaN(expiresAtMs) || expiresAtMs <= Date.now()) {
    throw createOAuthUnauthorizedException(
      publicOrigin,
      portalDomain,
      'Masa berlaku sesi MCP Anda telah berakhir. Silakan masuk kembali.'
    )
  }

  // Verifikasi kapabilitas RBAC pengguna secara real-time ke database (Rule #5)
  const userCaps = await resolveUserMcpCapabilities(db, keyRecord.user_id)

  // Isolasi Ketat Token antara Writer dan Seller (Anti-Token Mixing)
  const scope = keyRecord.domain_scope
  const canWriteArticles =
    (scope === 'writer' || (scope === 'all' && userCaps.isRoleAdmin)) &&
    userCaps.eligibleForWriter
  const canCreateProducts =
    (scope === 'seller' || (scope === 'all' && userCaps.isRoleAdmin)) &&
    userCaps.eligibleForSeller

  if (scope === 'writer' && !canWriteArticles) {
    throw new HTTPException(403, {
      message: 'Token ini dikhususkan untuk Penulis (Writer), namun status kepenulisan akun Anda saat ini belum disetujui atau tidak aktif.'
    })
  }

  if (scope === 'seller' && !canCreateProducts) {
    throw new HTTPException(403, {
      message: 'Token ini dikhususkan untuk Penjual (Seller), namun status kemitraan toko Anda saat ini belum disetujui atau tidak aktif.'
    })
  }

  // Isolasi Lintas Subdomain: Cegah token Writer dipakai di mitra.asisten-guru.id dan sebaliknya
  if (portalDomain === 'seller' && scope === 'writer') {
    throw new HTTPException(403, {
      message: 'Token Penulis (ag_writer_) tidak dapat digunakan pada jalur Mitra Seller (mitra.asisten-guru.id).'
    })
  }

  if (portalDomain === 'writer' && scope === 'seller') {
    throw new HTTPException(403, {
      message: 'Token Penjual (ag_seller_) tidak dapat digunakan pada jalur Studio Penulis (seo.asisten-guru.id).'
    })
  }

  if (!canWriteArticles && !canCreateProducts) {
    throw new HTTPException(403, {
      message: 'Akun Anda tidak memiliki hak akses aktif sebagai Penulis maupun Seller untuk menggunakan MCP.'
    })
  }

  // OPTIMASI D1 WRITE LOCK CONTENTION:
  // Hanya lakukan UPDATE last_used_at maksimal 1 kali setiap 5 menit per token,
  // sehingga mencegah perebutan eksklusif write-lock SQLite/D1 saat agen AI mengirim burst request paralel.
  const lastUsedMs = keyRecord.last_used_at ? new Date(keyRecord.last_used_at).getTime() : 0
  if (!lastUsedMs || isNaN(lastUsedMs) || Date.now() - lastUsedMs >= 5 * 60 * 1000) {
    const updatePromise = db.prepare('UPDATE api_keys SET last_used_at = CURRENT_TIMESTAMP WHERE id = ?')
      .bind(keyRecord.id)
      .run()
      .catch(() => {})
    if (executionCtx && typeof executionCtx.waitUntil === 'function') {
      executionCtx.waitUntil(updatePromise)
    }
  }

  return {
    apiKeyId: keyRecord.id,
    apiKeyName: keyRecord.name,
    domainScope: scope,
    publicOrigin,
    portalDomain,
    user: userCaps,
    effective: {
      canWriteArticles,
      canCreateProducts
    }
  }
}

/**
 * Validasi Bearer API Key untuk endpoint `/mcp` dan kembalikan sesi terisolasi.
 * Melempar HTTPException 401 jika header otentikasi tidak ditemukan atau tidak valid.
 */
export async function authenticateMcpRequest(
  c: Context<{ Bindings: Bindings; Variables: Variables }>
): Promise<McpAuthenticatedSession> {
  const { publicOrigin, portalDomain } = resolveMaskedPublicOrigin(c)

  const authHeader = c.req.header('Authorization')
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw createOAuthUnauthorizedException(
      publicOrigin,
      portalDomain,
      'Akses ditolak. Silakan masuk melalui autentikasi terpadu Asisten Guru (PKCE) atau sertakan token MCP yang valid.'
    )
  }

  const rawKey = authHeader.slice(7).trim()
  return authenticateRawMcpToken(
    c.env.DB,
    rawKey,
    publicOrigin,
    portalDomain,
    c.executionCtx as unknown as ExecutionContext
  )
}

/**
 * Mencoba autentikasi Bearer header tanpa melempar exception 401 jika header kosong.
 * Mengembalikan null jika unauthenticated, memungkinkan handshake tool discovery (tools/list)
 * berjalan sukses untuk semua pengguna/klien AI.
 */
export async function tryAuthenticateMcpRequest(
  c: Context<{ Bindings: Bindings; Variables: Variables }>
): Promise<McpAuthenticatedSession | null> {
  const authHeader = c.req.header('Authorization')
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null
  }

  const rawKey = authHeader.slice(7).trim()
  if (!rawKey || !rawKey.startsWith('ag_')) {
    return null
  }

  const { publicOrigin, portalDomain } = resolveMaskedPublicOrigin(c)
  try {
    return await authenticateRawMcpToken(
      c.env.DB,
      rawKey,
      publicOrigin,
      portalDomain,
      c.executionCtx as unknown as ExecutionContext
    )
  } catch {
    return null
  }
}
