import { Hono } from 'hono'
import { z } from 'zod'
import { zValidator } from '@hono/zod-validator'
import { HTTPException } from 'hono/http-exception'
import { Bindings, Variables } from '../types'
import { authMiddleware } from '../middlewares/auth'
import { rateLimit } from '../middlewares/rate-limit'
import { hashToken } from '../utils/hash'
import { resolveUserMcpCapabilities, McpDomainScope } from './auth'
import { getWriterSopDocument, getSellerSopDocument, getSeoGeoChecklistSchema } from '../services/seo-geo-engine'

const mcpKeys = new Hono<{ Bindings: Bindings; Variables: Variables }>()

const createKeySchema = z.object({
  name: z
    .string()
    .trim()
    .min(3, 'Nama token minimal 3 karakter.')
    .max(80, 'Nama token maksimal 80 karakter.')
    .regex(/^[a-zA-Z0-9\s.\-_()]+$/, 'Nama token hanya boleh berisi huruf, angka, spasi, titik, dan tanda hubung.'),
  domain_scope: z.enum(['writer', 'seller', 'all']).default('writer'),
  expires_in_days: z.coerce
    .number()
    .int()
    .min(1, 'Masa berlaku minimal 1 hari.')
    .max(90, 'Masa berlaku maksimal 90 hari.')
    .default(30)
})

function generateSecureRandomHex(byteLength: number = 24): string {
  const bytes = new Uint8Array(byteLength)
  crypto.getRandomValues(bytes)
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

// Seluruh rute di /api/mcp-keys wajib login & lolos pemeriksaan Blacklist MCP
mcpKeys.use('/*', authMiddleware)

/**
 * Endpoint Terproteksi Read-Only: Mengambil Standar Operasional (SOP) & Rubrik Ceklis SEO/GEO terbaru
 * Wajib lolos verifikasi RBAC & tidak berada dalam daftar hitam MCP.
 */
mcpKeys.get('/guidelines', rateLimit(60, 60, 'mcp_guidelines'), async (c) => {
  const user = c.get('user')
  if (!user || user.id === 'super_admin' || user.role === 'super_admin') {
    throw new HTTPException(403, {
      message: 'Demi keamanan sistem, akun Super Admin tidak diizinkan menggunakan layanan MCP.'
    })
  }
  await resolveUserMcpCapabilities(c.env.DB, user.id)

  return c.json({
    success: true,
    data: {
      seo_geo_checklist: getSeoGeoChecklistSchema(),
      writer_sop: getWriterSopDocument(),
      seller_sop: getSellerSopDocument()
    }
  })
})

/**
 * GET /api/mcp-keys
 * Menampilkan daftar API Key milik pengguna yang sedang login beserta kapabilitas RBAC MCP-nya.
 */
mcpKeys.get('/', rateLimit(30, 60, 'mcp_keys_list'), async (c) => {
  const user = c.get('user')

  if (!user || user.id === 'super_admin' || user.role === 'super_admin') {
    throw new HTTPException(403, {
      message: 'Demi keamanan sistem, akun Super Admin tidak diizinkan menggunakan layanan MCP.'
    })
  }

  const caps = await resolveUserMcpCapabilities(c.env.DB, user.id)
  const nowIso = new Date().toISOString()

  // Bersihkan token yang sudah kedaluwarsa secara otomatis
  await c.env.DB.prepare('DELETE FROM api_keys WHERE user_id = ? AND expires_at <= ?')
    .bind(user.id, nowIso)
    .run()
    .catch(() => {})

  // Best Practice: Hanya tampilkan token operasional AI ke UI (Refresh Token disembunyikan)
  const rows = await c.env.DB.prepare(
    `SELECT id, name, domain_scope, key_prefix, scopes, last_used_at, expires_at, is_active, created_at
     FROM api_keys
     WHERE user_id = ? AND is_active = 1 AND expires_at > ? AND key_prefix NOT LIKE 'ag_refresh_%'
     ORDER BY created_at DESC
     LIMIT 20`
  )
    .bind(user.id, nowIso)
    .all()

  return c.json({
    success: true,
    capabilities: {
      eligible_for_writer: caps.eligibleForWriter,
      eligible_for_seller: caps.eligibleForSeller,
      allow_combined_scope: caps.isRoleAdmin,
      role_summary: caps.isRoleAdmin
        ? 'Admin (Writer & Seller)'
        : caps.isRoleKurator
          ? 'Kurator / Editor (Writer)'
          : caps.isRoleManager
            ? 'Manager Produk (Seller)'
            : [
                caps.eligibleForWriter ? 'Writer' : null,
                caps.eligibleForSeller ? 'Seller' : null
              ]
                .filter(Boolean)
                .join(' & ') || 'Tidak Memiliki Hak Akses MCP'
    },
    data: rows.results || []
  })
})

/**
 * POST /api/mcp-keys
 * Membuat API Key MCP baru yang terikat ke user_id dan terisolasi berdasarkan domain_scope.
 */
mcpKeys.post(
  '/',
  rateLimit(10, 60, 'mcp_keys_create'),
  zValidator('json', createKeySchema),
  async (c) => {
    const user = c.get('user')
    if (!user || user.id === 'super_admin' || user.role === 'super_admin') {
      throw new HTTPException(403, {
        message: 'Demi keamanan sistem, akun Super Admin tidak diizinkan membuat token MCP.'
      })
    }

    const body = c.req.valid('json')
    const caps = await resolveUserMcpCapabilities(c.env.DB, user.id)
    const requestedScope: McpDomainScope = body.domain_scope

    // Validasi ketat agar token Writer dan Seller tidak tercampur (Anti-Token Mixing)
    if (requestedScope === 'all' && !caps.isRoleAdmin) {
      throw new HTTPException(403, {
        message:
          'Demi mencegah pencampuran hak akses, silakan buat token terpisah untuk domain Penulis ("writer") atau Penjual ("seller"). Scope gabungan ("all") hanya diizinkan untuk peran Admin.'
      })
    }

    if (requestedScope === 'writer' && !caps.eligibleForWriter) {
      throw new HTTPException(403, {
        message:
          'Akun Anda belum memiliki hak akses Penulis (Writer) yang disetujui. Anda tidak dapat membuat token MCP Writer.'
      })
    }

    if (requestedScope === 'seller' && !caps.eligibleForSeller) {
      throw new HTTPException(403, {
        message:
          'Akun Anda belum memiliki hak akses Penjual (Seller) yang disetujui. Anda tidak dapat membuat token MCP Seller.'
      })
    }

    // Bersihkan token kedaluwarsa sebelum menghitung kuota maksimal 5 token aktif
    const nowIso = new Date().toISOString()
    await c.env.DB.prepare('DELETE FROM api_keys WHERE user_id = ? AND expires_at <= ?')
      .bind(user.id, nowIso)
      .run()

    // Batasi maksimal 5 token aktif per pengguna (hanya menghitung token akses operasional, bukan refresh token)
    const countRow = await c.env.DB.prepare(
      "SELECT COUNT(*) as total FROM api_keys WHERE user_id = ? AND is_active = 1 AND expires_at > ? AND key_prefix NOT LIKE 'ag_refresh_%'"
    )
      .bind(user.id, nowIso)
      .first<{ total: number }>()

    if ((countRow?.total || 0) >= 5) {
      throw new HTTPException(400, {
        message:
          'Anda telah mencapai batas maksimal 5 token MCP aktif. Silakan cabut (hapus) token lama yang tidak terpakai terlebih dahulu.'
      })
    }

    const randomSecret = generateSecureRandomHex(24)
    const scopePrefix =
      requestedScope === 'writer'
        ? 'ag_writer_'
        : requestedScope === 'seller'
          ? 'ag_seller_'
          : 'ag_admin_'
    const rawToken = `${scopePrefix}${randomSecret}`
    const keyPrefix = `${scopePrefix}${randomSecret.slice(0, 6)}...`
    const keyHash = await hashToken(rawToken)

    const scopesList =
      requestedScope === 'writer'
        ? ['writer:draft_article', 'writer:media', 'writer:seo_geo_analyzer']
        : requestedScope === 'seller'
          ? ['seller:draft_product', 'seller:media']
          : [
              'writer:draft_article',
              'writer:media',
              'writer:seo_geo_analyzer',
              'seller:draft_product',
              'seller:media'
            ]

    const id = crypto.randomUUID()
    const expiresAt = new Date(
      Date.now() + body.expires_in_days * 24 * 60 * 60 * 1000
    ).toISOString()

    await c.env.DB.prepare(
      `INSERT INTO api_keys (id, user_id, name, domain_scope, key_prefix, key_hash, scopes, expires_at, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`
    )
      .bind(
        id,
        user.id,
        body.name,
        requestedScope,
        keyPrefix,
        keyHash,
        JSON.stringify(scopesList),
        expiresAt
      )
      .run()

    c.header('Cache-Control', 'no-store')
    c.header('Pragma', 'no-cache')
    return c.json(
      {
        success: true,
        message:
          'Token MCP berhasil dibuat. Simpan token ini di tempat aman karena hanya ditampilkan satu kali.',
        data: {
          id,
          name: body.name,
          domain_scope: requestedScope,
          key_prefix: keyPrefix,
          api_key: rawToken,
          scopes: scopesList,
          expires_at: expiresAt
        }
      },
      201
    )
  }
)

/**
 * DELETE /api/mcp-keys/:id
 * Mencabut / menonaktifkan API Key milik pengguna yang bersangkutan (Anti-IDOR Rule #3).
 */
mcpKeys.delete('/:id', rateLimit(20, 60, 'mcp_keys_delete'), async (c) => {
  const user = c.get('user')
  if (!user || user.id === 'super_admin' || user.role === 'super_admin') {
    throw new HTTPException(403, {
      message: 'Akses tidak diizinkan.'
    })
  }

  await resolveUserMcpCapabilities(c.env.DB, user.id)

  const keyId = String(c.req.param('id') || '').trim()
  if (!keyId) {
    throw new HTTPException(400, {
      message: 'ID token tidak valid.'
    })
  }
  const existing = await c.env.DB.prepare(
    'SELECT id, user_id, name, domain_scope, expires_at, key_prefix FROM api_keys WHERE id = ?'
  )
    .bind(keyId)
    .first<{
      id: string
      user_id: string
      name: string
      domain_scope: string
      expires_at: string
      key_prefix: string
    }>()

  if (!existing || existing.user_id !== user.id) {
    throw new HTTPException(404, {
      message: 'Token MCP tidak ditemukan atau bukan milik akun Anda.'
    })
  }

  // 1. Hapus access token utama
  // 2. Hapus refresh token pasangannya secara atomik:
  //    a) Pasangan deterministik: rt_<keyId> atau keyId.slice(3) jika yang dihapus adalah refresh token
  //    b) Pasangan legacy (token lama): token berawalan ag_refresh_ dengan expires_at dan domain_scope yang sama
  const pairedDeterministicId = keyId.startsWith('rt_') ? keyId.slice(3) : `rt_${keyId}`

  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM api_keys WHERE id = ? AND user_id = ?').bind(keyId, user.id),
    c.env.DB.prepare('DELETE FROM api_keys WHERE id = ? AND user_id = ?').bind(pairedDeterministicId, user.id),
    c.env.DB.prepare(
      `DELETE FROM api_keys 
       WHERE user_id = ? 
         AND domain_scope = ? 
         AND expires_at = ? 
         AND key_prefix LIKE 'ag_refresh_%'`
    ).bind(user.id, existing.domain_scope, existing.expires_at)
  ])

  return c.json({
    success: true,
    message: 'Token MCP telah berhasil dicabut dan seluruh sesi terikatnya dihapus secara permanen.'
  })
})

export default mcpKeys
