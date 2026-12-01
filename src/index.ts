import { Hono, Context } from 'hono'
import { cors } from 'hono/cors'
import { secureHeaders } from 'hono/secure-headers'
import { bodyLimit } from 'hono/body-limit'
import { errorHandler, notFoundHandler } from './middlewares/error-handler'
import { Bindings, Variables } from './types'

import authRoutes from './routes/auth'
import usersRoutes from './routes/users'
import postsRoutes from './routes/posts'
import mediaRoutes from './routes/media'
import categoriesRoutes from './routes/categories'
import tagsRoutes from './routes/tags'
import dashboardRoutes from './routes/dashboard'
import seoRoutes from './routes/seo'
import settingsRoutes from './routes/settings'
import productsRoutes from './routes/products'
import trendsRoutes from './routes/trends'
import earningsRoutes from './routes/earnings'
import legalRoutes, { renderLegalDocumentResponse } from './routes/legal'
import mcpKeysRoutes from './mcp/keys-routes'
import { mcpOAuthRoutes } from './mcp/oauth-routes'
import { authenticateMcpRequest, tryAuthenticateMcpRequest, resolveMaskedPublicOrigin } from './mcp/auth'
import { buildIsolatedMcpHandler } from './mcp/handler'
import { rateLimit } from './middlewares/rate-limit'
import { runDailyGarbageCollector } from './utils/garbage-collector'

const app = new Hono<{ Bindings: Bindings; Variables: Variables }>()

const STRICT_ALLOWED_PRODUCTION_ORIGINS = new Set([
  'https://asisten-guru.id',
  'https://seo.asisten-guru.id',
  'https://mitra.asisten-guru.id',
  'https://asisten-guru.my.id',
  'https://cms.asisten-guru.my.id',
  'https://mitra.asisten-guru.my.id'
])

function isAllowedEcosystemOrigin(rawOrigin: string): boolean {
  const normalized = rawOrigin.trim().replace(/\/$/, '').toLowerCase()
  if (!normalized || normalized === '*' || normalized.includes('*')) return false
  if (STRICT_ALLOWED_PRODUCTION_ORIGINS.has(normalized)) return true
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(normalized)) return true
  return false
}

// Middleware Anti-Indexing: Blokir perayapan search engine pada host *.asisten-guru.my.id
// PENTING: Aset media publik (/api/media/*) TIDAK boleh di-noindex agar gambar artikel & produk dapat di-crawl Googlebot/GSC
app.use('*', async (c, next) => {
  const host = (c.req.header('host') || '').split(':')[0].toLowerCase()
  const path = c.req.path.toLowerCase()
  const isMedia = path.startsWith('/api/media/')
  if ((host === 'asisten-guru.my.id' || host.endsWith('.asisten-guru.my.id')) && !isMedia) {
    c.header('X-Robots-Tag', 'noindex, nofollow, noarchive')
  }
  await next()
})

app.use('*', async (c, next) => {
  const path = c.req.path.toLowerCase()
  const isLegalHtml =
    path === '/tos' ||
    path === '/privacy' ||
    path.endsWith('/html') ||
    path.startsWith('/api/mcp-oauth/')
  const isMedia = path.startsWith('/api/media/')

  if (isLegalHtml) {
    const middleware = secureHeaders({
      referrerPolicy: 'strict-origin-when-cross-origin',
      crossOriginResourcePolicy: 'cross-origin',
      xFrameOptions: 'SAMEORIGIN',
      xXssProtection: '1; mode=block',
      contentSecurityPolicy: {
        defaultSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
        imgSrc: [
          "'self'",
          'data:',
          'https://asisten-guru.id',
          'https://seo.asisten-guru.id',
          'https://mitra.asisten-guru.id',
          'https://asisten-guru.my.id',
          'https://cms.asisten-guru.my.id',
          'https://mitra.asisten-guru.my.id'
        ],
        scriptSrc: ["'self'", "'unsafe-inline'"],
        frameAncestors: ["'self'"]
      }
    })
    return middleware(c, next)
  }

  // Aset media tidak boleh dibebani CSP 'none' atau xFrameOptions 'DENY'
  if (isMedia) {
    const mediaMiddleware = secureHeaders({
      referrerPolicy: 'strict-origin-when-cross-origin',
      crossOriginResourcePolicy: 'cross-origin'
    })
    return mediaMiddleware(c, next)
  }

  const defaultMiddleware = secureHeaders({
    referrerPolicy: 'strict-origin-when-cross-origin',
    crossOriginResourcePolicy: 'cross-origin',
    xFrameOptions: 'DENY',
    xXssProtection: '1; mode=block',
    contentSecurityPolicy: {
      defaultSrc: ["'none'"]
    }
  })
  return defaultMiddleware(c, next)
})

// Middleware Global — CORS Ketat Tanpa Wildcard (*):
// Hanya mengizinkan domain resmi ekosistem asisten-guru.id & asisten-guru.my.id (tanpa www dan tanpa wildcard *)
app.use('*', async (c, next) => {
  const path = c.req.path.toLowerCase()
  const method = c.req.method.toUpperCase()

  const configuredOrigins = (
    c.env.ALLOWED_ORIGINS ||
    'https://asisten-guru.id,https://asisten-guru.my.id,https://cms.asisten-guru.my.id,https://mitra.asisten-guru.id,https://mitra.asisten-guru.my.id,https://seo.asisten-guru.id'
  )
    .split(',')
    .map((s: string) => s.trim().replace(/\/$/, '').toLowerCase())
    .filter((s: string) => isAllowedEcosystemOrigin(s))

  const allowedOrigins =
    configuredOrigins.length > 0
      ? configuredOrigins
      : Array.from(STRICT_ALLOWED_PRODUCTION_ORIGINS)

  if (path.startsWith('/api/media/') && (method === 'GET' || method === 'HEAD' || method === 'OPTIONS')) {
    const mediaCors = cors({
      origin: (origin) => {
        if (!origin) return 'https://asisten-guru.id'
        const normalized = origin.trim().replace(/\/$/, '').toLowerCase()
        if (allowedOrigins.includes(normalized) || STRICT_ALLOWED_PRODUCTION_ORIGINS.has(normalized)) {
          return origin
        }
        return null
      },
      allowMethods: ['GET', 'HEAD', 'OPTIONS']
    })
    return mediaCors(c, next)
  }

  if (
    path === '/mcp' ||
    path.startsWith('/mcp/') ||
    path === '/' ||
    path.startsWith('/.well-known/') ||
    path === '/api/mcp-oauth/register' ||
    path === '/api/mcp-oauth/token'
  ) {
    const allowedMcpWebOrigins = new Set([
      'https://asisten-guru.id',
      'https://seo.asisten-guru.id',
      'https://mitra.asisten-guru.id',
      'https://asisten-guru.my.id',
      'https://cms.asisten-guru.my.id',
      'https://mitra.asisten-guru.my.id',
      'https://claude.ai',
      'https://chatgpt.com',
      'https://chat.openai.com',
      'https://platform.openai.com',
      'http://localhost',
      'http://127.0.0.1'
    ])
    const mcpCors = cors({
      origin: (origin) => {
        // Klien desktop/server-to-server (Claude Desktop, OpenAI backend, Hermes, OpenClaw) tidak mengirim header Origin browser
        if (!origin) return 'https://asisten-guru.id'
        const normalized = origin.trim().replace(/\/$/, '').toLowerCase()
        if (
          allowedMcpWebOrigins.has(normalized) ||
          /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(normalized)
        ) {
          return origin
        }
        return null
      },
      allowMethods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
      allowHeaders: [
        'Content-Type',
        'Authorization',
        'Accept',
        'mcp-session-id',
        'MCP-Protocol-Version',
        'Mcp-Method',
        'Mcp-Name',
        'Last-Event-ID'
      ],
      exposeHeaders: ['WWW-Authenticate', 'mcp-session-id']
    })
    return mcpCors(c, next)
  }

  const corsHandler = cors({
    origin: (origin) => {
      // Jika request tanpa header Origin (misal cURL, server-to-server, cron internal), izinkan fallback domain utama
      if (!origin) return allowedOrigins[0]
      const normalized = origin.trim().replace(/\/$/, '').toLowerCase()
      // Hanya izinkan exact match dari allowedOrigins (tanpa wildcard *, tanpa www, tanpa domain pihak ketiga)
      if (allowedOrigins.includes(normalized)) return origin
      return null
    },
    credentials: true,
    allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'mcp-session-id', 'MCP-Protocol-Version', 'Mcp-Method', 'Mcp-Name'],
    exposeHeaders: ['mcp-session-id']
  })

  return corsHandler(c, next)
})

// Middleware Pembatasan Ukuran Payload (Anti-DoS & Memory Exhaustion):
// - Endpoint upload berkas digital produk (/api/products/upload-file): batas 55MB (toleransi 50MB file + multipart header)
// - Endpoint media gambar (/api/media): batas 10MB
// - Endpoint upload avatar/sampul/foto kurasi (/api/users/me/*): batas 5MB
// - Seluruh endpoint API lainnya (JSON/teks): dibatasi ketat maksimal 2MB (menolak payload 50MB/10GB sebelum membebani RAM Cloudflare Worker)
app.use('/api/*', async (c, next) => {
  const path = c.req.path
  let maxSize = 2 * 1024 * 1024 // 2MB default untuk JSON / API biasa
  let errorMsg = 'Ukuran data yang dikirimkan melebihi batas maksimal sistem (Maks 2MB).'

  if (path === '/api/products/upload-file') {
    maxSize = 55 * 1024 * 1024
    errorMsg = 'Ukuran berkas melebihi batas maksimal yang diizinkan (Maks 50MB).'
  } else if (path === '/api/media') {
    maxSize = 10 * 1024 * 1024
    errorMsg = 'Ukuran berkas media melebihi batas maksimal yang diizinkan (Maks 10MB).'
  } else if (path.startsWith('/api/users/me/avatar') || path.startsWith('/api/users/me/cover') || path.startsWith('/api/users/me/sample-photos') || path.startsWith('/api/users/me/appearance')) {
    maxSize = 5 * 1024 * 1024
    errorMsg = 'Ukuran berkas gambar melebihi batas maksimal yang diizinkan (Maks 5MB).'
  }

  const limiter = bodyLimit({
    maxSize,
    onError: (ctx) => ctx.json({ error: errorMsg, message: errorMsg }, 413)
  })

  return limiter(c, next)
})

app.onError(errorHandler)
app.notFound(notFoundHandler)

// Routes
app.get('/api/health', async (c) => {
  try {
    await c.env.DB.prepare('SELECT 1').first()
    return c.json({ status: 'ok', db: 'ok' }, 200)
  } catch {
    return c.json({ status: 'degraded', db: 'error' }, 503)
  }
})
app.route('/api/auth', authRoutes)
app.route('/api/users', usersRoutes)
app.route('/api/posts', postsRoutes)
app.route('/api/media', mediaRoutes)
app.route('/api/categories', categoriesRoutes)
app.route('/api/tags', tagsRoutes)
app.route('/api/settings', settingsRoutes)
app.route('/api/products', productsRoutes)
app.route('/api/dashboard', dashboardRoutes)
app.route('/api/trends', trendsRoutes)
app.route('/api/earnings', earningsRoutes)
app.route('/api/legal', legalRoutes)
app.route('/api/mcp-keys', mcpKeysRoutes)
app.route('/api/mcp-oauth', mcpOAuthRoutes)

// Discovery Metadata OAuth 2.1 + PKCE untuk MCP Client (Selalu menggunakan domain resmi asisten-guru.id)
app.use('/.well-known/*', rateLimit(60, 60, 'mcp_well_known'))
app.get('/.well-known/oauth-protected-resource/mcp', (c) => {
  const { publicOrigin, portalDomain } = resolveMaskedPublicOrigin(c)
  const baseScopes =
    portalDomain === 'seller'
      ? ['products:read', 'products:draft:write', 'media:upload', 'guidelines:seller']
      : ['posts:read', 'posts:draft:write', 'media:upload', 'guidelines:writer']
  const scopes = ['offline_access', ...baseScopes]
  return c.json({
    resource: `${publicOrigin}/mcp`,
    authorization_servers: [publicOrigin],
    bearer_methods_supported: ['header'],
    scopes_supported: scopes
  })
})
app.get('/.well-known/oauth-protected-resource', (c) => {
  const { publicOrigin, portalDomain } = resolveMaskedPublicOrigin(c)
  const baseScopes =
    portalDomain === 'seller'
      ? ['products:read', 'products:draft:write', 'media:upload', 'guidelines:seller']
      : ['posts:read', 'posts:draft:write', 'media:upload', 'guidelines:writer']
  const scopes = ['offline_access', ...baseScopes]
  return c.json({
    resource: `${publicOrigin}/mcp`,
    authorization_servers: [publicOrigin],
    bearer_methods_supported: ['header'],
    scopes_supported: scopes
  })
})
app.get('/.well-known/oauth-authorization-server', (c) => {
  const { publicOrigin, portalDomain } = resolveMaskedPublicOrigin(c)
  const baseScopes =
    portalDomain === 'seller'
      ? ['products:read', 'products:draft:write', 'media:upload', 'guidelines:seller']
      : ['posts:read', 'posts:draft:write', 'media:upload', 'guidelines:writer']
  const scopes = ['offline_access', ...baseScopes]
  return c.json({
    issuer: publicOrigin,
    authorization_endpoint: `${publicOrigin}/api/mcp-oauth/authorize`,
    token_endpoint: `${publicOrigin}/api/mcp-oauth/token`,
    registration_endpoint: `${publicOrigin}/api/mcp-oauth/register`,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    token_endpoint_auth_methods_supported: ['none'],
    code_challenge_methods_supported: ['S256'],
    scopes_supported: scopes
  })
})

// Manifest Resmi OpenAI Plugin (/.well-known/ai-plugin.json) untuk ChatGPT Action Discovery
app.get('/.well-known/ai-plugin.json', (c) => {
  const { publicOrigin, portalDomain } = resolveMaskedPublicOrigin(c)
  const isMitra = portalDomain === 'seller'
  const scopes = isMitra
    ? 'offline_access products:read products:draft:write media:upload guidelines:seller'
    : 'offline_access posts:read posts:draft:write media:upload guidelines:writer'

  return c.json({
    schema_version: 'v1',
    name_for_human: isMitra ? 'Mitra Asisten' : 'Seo asisten',
    name_for_model: isMitra ? 'mitra_asisten' : 'seo_asisten',
    description_for_human: isMitra
      ? 'Kelola draf produk digital edukasi di Portal Mitra Asisten Guru.'
      : 'Kelola draf artikel redaksi, periksa standar Klub 85+, dan sinkronkan naskah langsung ke CMS Asisten Guru.',
    description_for_model: isMitra
      ? 'Plugin resmi Asisten Guru untuk mengelola katalog produk digital edukasi. Gunakan getSellerSopAndGuidelines untuk pedoman seller, listProductCategories untuk kategori resmi, dan createDraftProduct untuk menyimpan draf produk ke marketplace Asisten Guru.'
      : 'Plugin resmi Asisten Guru untuk menulis artikel berkualitas standar redaksi Klub 85+. Gunakan getWriterSopAndGuidelines untuk membaca pedoman mutu, listArticleCategoriesAndTags untuk mendapatkan kategori dan tag resmi, analyzeSeoGeo untuk menganalisis skor SEO/GEO, dan createDraftArticle untuk menyimpan artikel draf ke CMS Asisten Guru.',
    auth: {
      type: 'oauth',
      client_url: `${publicOrigin}/api/mcp-oauth/authorize`,
      scope: scopes,
      authorization_url: `${publicOrigin}/api/mcp-oauth/token`,
      authorization_content_type: 'application/json',
      verification_tokens: {
        openai: 'asisten_guru_verification'
      }
    },
    api: {
      type: 'openapi',
      url: `${publicOrigin}/mcp/openapi.json`
    },
    logo_url: 'https://asisten-guru.id/favicon.ico',
    contact_email: 'support@asisten-guru.id',
    legal_info_url: `${publicOrigin}/tos`
  })
})

// Generator Skema OpenAPI 3.0.1 (Kompatibel 100% dengan ChatGPT Actions & Plugin Discovery)
function generateOpenApiSchema(c: Context<{ Bindings: Bindings; Variables: Variables }>) {
  const { publicOrigin, portalDomain } = resolveMaskedPublicOrigin(c)
  const isMitra = portalDomain === 'seller'
  const isBearerOnly = c.req.query('auth') === 'bearer' || c.req.query('auth') === 'api_key'

  const paths: Record<string, any> = {
    '/mcp/identity': {
      get: {
        operationId: 'getMyMcpIdentity',
        summary: 'Periksa Identitas Akun dan Hak Akses',
        description: 'Mengecek profil akun, status penulis/seller, dan kewenangan akses agen AI di ekosistem Asisten Guru.',
        responses: {
          '200': {
            description: 'Data profil akun terautentikasi',
            content: { 'application/json': { schema: { type: 'object', additionalProperties: true } } }
          }
        }
      }
    }
  }

  if (isMitra) {
    paths['/mcp/product/sop'] = {
      get: {
        operationId: 'getSellerSopAndGuidelines',
        summary: 'Pedoman Mutu & Kurasi Produk Mitra',
        description: 'Membaca standar kualitas materi edukasi, kelayakan produk digital, dan aturan toko seller.',
        responses: {
          '200': {
            description: 'Dokumen SOP mitra seller',
            content: { 'application/json': { schema: { type: 'object', additionalProperties: true } } }
          }
        }
      }
    }
    paths['/mcp/product/categories'] = {
      get: {
        operationId: 'listProductCategories',
        summary: 'Daftar Kategori Produk Edukasi',
        description: 'Melihat seluruh kategori produk digital yang valid di marketplace Asisten Guru.',
        responses: {
          '200': {
            description: 'Daftar kategori produk',
            content: { 'application/json': { schema: { type: 'object', additionalProperties: true } } }
          }
        }
      }
    }
    paths['/mcp/product/drafts'] = {
      get: {
        operationId: 'getMyProductDrafts',
        summary: 'Daftar Draf Produk Saya',
        description: 'Melihat riwayat draf produk digital yang pernah dibuat oleh akun seller ini dan status kurasinya.',
        responses: {
          '200': {
            description: 'Daftar draf produk mitra',
            content: { 'application/json': { schema: { type: 'object', additionalProperties: true } } }
          }
        }
      }
    }
    paths['/mcp/product/detail'] = {
      get: {
        operationId: 'getDraftProductDetail',
        summary: 'Detail dan Berkas Draf Produk Digital',
        description: 'Membaca detail lengkap draf produk digital termasuk judul, deskripsi, harga, kategori, gambar, dan berkas materi.',
        parameters: [
          {
            name: 'product_id',
            in: 'query',
            required: false,
            schema: { type: 'string' },
            description: 'ID atau slug draf produk yang ingin dibaca'
          },
          {
            name: 'id',
            in: 'query',
            required: false,
            schema: { type: 'string' },
            description: 'Alias untuk product_id'
          },
          {
            name: 'slug',
            in: 'query',
            required: false,
            schema: { type: 'string' },
            description: 'Slug draf produk yang ingin dibaca'
          }
        ],
        responses: {
          '200': {
            description: 'Data detail draf produk digital',
            content: { 'application/json': { schema: { type: 'object', additionalProperties: true } } }
          }
        }
      }
    }
    paths['/mcp/product/create'] = {
      post: {
        operationId: 'createDraftProduct',
        summary: 'Buat Draf Produk Digital Baru',
        description: 'Menyimpan draf materi atau produk edukasi baru ke katalog toko mitra akun yang sedang aktif.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  title: { type: 'string', description: 'Judul produk digital (minimal 10 karakter)' },
                  description: { type: 'string', description: 'Deskripsi lengkap produk (minimal 100 karakter)' },
                  price: { type: 'number', description: 'Harga jual final dalam Rupiah' },
                  original_price: { type: 'number', description: 'Harga coret/normal sebelum diskon (opsional)' },
                  category_id: { type: 'string', description: 'ID, slug, atau nama kategori produk yang valid' },
                  file_formats: { type: 'string', description: 'Format berkas (misal: PDF, DOCX, ZIP)' },
                  token: { type: 'string', description: 'Token autentikasi MCP seller (ag_seller_...) jika tidak disertakan dalam header' }
                },
                required: ['title', 'description', 'price']
              }
            }
          }
        },
        responses: {
          '200': {
            description: 'Produk berhasil dibuat sebagai draf',
            content: { 'application/json': { schema: { type: 'object', additionalProperties: true } } }
          }
        }
      }
    }
    paths['/mcp/product/update'] = {
      post: {
        operationId: 'updateDraftProduct',
        summary: 'Perbarui Draf Produk Digital',
        description: 'Memperbarui draf produk digital milik akun toko aktif (mendukung pembaruan penuh maupun parsial terarah).',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  product_id: { type: 'string', description: 'ID atau slug draf produk yang akan diperbarui' },
                  id: { type: 'string', description: 'Alias untuk product_id' },
                  target_slug: { type: 'string', description: 'Slug draf produk yang akan diperbarui' },
                  title: { type: 'string', description: 'Judul produk digital baru (minimal 5 karakter, opsional)' },
                  slug: { type: 'string', description: 'Slug URL baru untuk draf produk (opsional)' },
                  description: { type: 'string', description: 'Deskripsi lengkap produk baru (opsional)' },
                  find_text: { type: 'string', description: 'Potongan teks/HTML spesifik pada deskripsi lama yang ingin diganti' },
                  replace_text: { type: 'string', description: 'Potongan teks/HTML pengganti untuk find_text' },
                  append_description: { type: 'string', description: 'Potongan HTML yang ditambahkan di akhir deskripsi' },
                  prepend_description: { type: 'string', description: 'Potongan HTML yang disisipkan di awal deskripsi' },
                  price: { type: 'number', description: 'Harga jual final dalam Rupiah (opsional)' },
                  original_price: { type: 'number', description: 'Harga coret/normal sebelum diskon (opsional)' },
                  category_id: { type: 'string', description: 'ID, slug, atau nama kategori produk yang valid' },
                  file_r2_key: { type: 'string', description: 'Kunci berkas arsip .zip produk di R2' },
                  token: { type: 'string', description: 'Token autentikasi MCP seller (ag_seller_...)' }
                }
              }
            }
          }
        },
        responses: {
          '200': {
            description: 'Draf produk berhasil diperbarui',
            content: { 'application/json': { schema: { type: 'object', additionalProperties: true } } }
          }
        }
      }
    }
  } else {
    paths['/mcp/article/sop'] = {
      get: {
        operationId: 'getWriterSopAndGuidelines',
        summary: 'Pedoman Mutu & Standar Redaksi Klub 85+',
        description: 'Membaca dokumen pedoman mutu penulisan redaksi dan syarat kelulusan standar Klub 85+.',
        responses: {
          '200': {
            description: 'Pedoman redaksi Klub 85+',
            content: { 'application/json': { schema: { type: 'object', additionalProperties: true } } }
          }
        }
      }
    }
    paths['/mcp/article/categories'] = {
      get: {
        operationId: 'listArticleCategoriesAndTags',
        summary: 'Daftar Kategori dan Tag Redaksi',
        description: 'Mengambil daftar kategori resmi dan rekomendasi tag yang valid di CMS Asisten Guru.',
        responses: {
          '200': {
            description: 'Daftar kategori dan tag',
            content: { 'application/json': { schema: { type: 'object', additionalProperties: true } } }
          }
        }
      }
    }
    paths['/mcp/article/seo-geo'] = {
      post: {
        operationId: 'analyzeSeoGeo',
        summary: 'Analisis Skor SEO dan GEO Artikel',
        description: 'Menganalisis judul dan naskah artikel terhadap checklist 14 parameter Klub 85+ serta rekomendasi perbaikan.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  title: { type: 'string', description: 'Judul artikel yang dianalisis' },
                  content: { type: 'string', description: 'Isi lengkap naskah artikel (HTML bersih). Maksimal 2 tautan eksternal rujukan teks (tautan kredit/lisensi gambar di <figcaption> dikecualikan).' },
                  focus_keyword: { type: 'string', description: 'Kata kunci fokus artikel (opsional)' },
                  secondary_keywords: {
                    type: 'array',
                    maxItems: 5,
                    items: { type: 'string' },
                    description: 'Daftar kata kunci turunan / LSI (maksimal 5 kata kunci)'
                  },
                  token: { type: 'string', description: 'Token otentikasi MCP (opsional)' }
                },
                required: ['title', 'content']
              }
            }
          }
        },
        responses: {
          '200': {
            description: 'Laporan skor SEO/GEO dan checklist kelayakan',
            content: { 'application/json': { schema: { type: 'object', additionalProperties: true } } }
          }
        }
      }
    }
    paths['/mcp/article/drafts'] = {
      get: {
        operationId: 'getMyArticleDrafts',
        summary: 'Daftar Artikel & Draf Pembaruan Saya',
        description: 'Melihat riwayat artikel (draf pra-terbit maupun artikel terbit beserta status draf pembaruan pasca-terbit dan catatan kurasi/revisi Editor) milik akun penulis ini.',
        parameters: [
          {
            name: 'limit',
            in: 'query',
            required: false,
            schema: { type: 'integer', default: 15, minimum: 1, maximum: 50 },
            description: 'Jumlah maksimal artikel yang ditampilkan (1-50)'
          },
          {
            name: 'status_filter',
            in: 'query',
            required: false,
            schema: {
              type: 'string',
              enum: ['all', 'draft', 'revision', 'pending_review', 'published', 'has_revision'],
              default: 'all'
            },
            description: 'Filter status artikel ("all", "draft", "revision", "pending_review", "published", atau "has_revision")'
          }
        ],
        responses: {
          '200': {
            description: 'Daftar artikel dan status draf pembaruan penulis',
            content: { 'application/json': { schema: { type: 'object', additionalProperties: true } } }
          }
        }
      }
    }
    paths['/mcp/article/detail'] = {
      get: {
        operationId: 'getDraftArticleDetail',
        summary: 'Detail dan Isi Lengkap Artikel / Draf Pembaruan',
        description: 'Membaca naskah lengkap (HTML), judul, metadata SEO/GEO, kategori, tag, catatan kurasi/revisi Editor, serta draf pembaruan pasca-terbit (post_revisions) dari sebuah artikel milik sendiri.',
        parameters: [
          {
            name: 'post_id',
            in: 'query',
            required: false,
            schema: { type: 'string' },
            description: 'ID atau slug artikel yang ingin dibaca'
          },
          {
            name: 'id',
            in: 'query',
            required: false,
            schema: { type: 'string' },
            description: 'Alias untuk post_id'
          },
          {
            name: 'slug',
            in: 'query',
            required: false,
            schema: { type: 'string' },
            description: 'Slug artikel yang ingin dibaca'
          }
        ],
        responses: {
          '200': {
            description: 'Data detail dan naskah lengkap artikel / draf pembaruan',
            content: { 'application/json': { schema: { type: 'object', additionalProperties: true } } }
          }
        }
      }
    }
    paths['/mcp/article/create'] = {
      post: {
        operationId: 'createDraftArticle',
        summary: 'Buat Draf Artikel Baru Standar Klub 85+',
        description: 'Menyimpan naskah artikel baru sebagai draf ke CMS Asisten Guru untuk akun penulis yang sedang aktif.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  title: { type: 'string', description: 'Judul artikel (minimal 15 karakter)' },
                  content: { type: 'string', description: 'Isi naskah artikel lengkap (HTML bersih, minimal 1000 kata). Maksimal 2 tautan eksternal rujukan teks (tautan kredit/lisensi gambar dalam <figcaption> tidak dihitung). Jika menyematkan gambar eksternal via <img src="https://...">, pastikan URL gambar aktif & dapat dimuat (bukan fiktif), memiliki alt deskriptif, dan wajib dibungkus <figure><img ... /><figcaption>Deskripsi + Sumber & Lisensi</figcaption></figure>.' },
                  category_id: { type: 'string', description: 'ID, slug, atau nama kategori artikel' },
                  tags: { type: 'string', description: 'Daftar tag dipisahkan koma' },
                  meta_title: { type: 'string', description: 'Judul meta SEO (maksimal 60 karakter)' },
                  meta_description: { type: 'string', description: 'Deskripsi meta SEO (maksimal 160 karakter)' },
                  focus_keyword: { type: 'string', description: 'Kata kunci fokus artikel' },
                  secondary_keywords: {
                    type: 'array',
                    maxItems: 5,
                    items: { type: 'string' },
                    description: 'Daftar kata kunci turunan / LSI (maksimal 5 kata kunci)'
                  },
                  slug: { type: 'string', description: 'Slug URL artikel (opsional)' },
                  token: { type: 'string', description: 'Token autentikasi MCP penulis (ag_writer_...) jika tidak disertakan dalam header' }
                },
                required: ['title', 'content']
              }
            }
          }
        },
        responses: {
          '200': {
            description: 'Draf artikel berhasil disimpan di CMS',
            content: { 'application/json': { schema: { type: 'object', additionalProperties: true } } }
          }
        }
      }
    }
    paths['/mcp/article/update'] = {
      post: {
        operationId: 'updateDraftArticle',
        summary: 'Perbarui Draf Artikel & Draf Pembaruan Pasca-Terbit',
        description: 'Memperbarui sebagian atau seluruh naskah dan metadata artikel milik akun aktif (mendukung edit penuh maupun edit parsial find_text/replace_text/append_content). Untuk artikel yang sudah terbit (published), suntingan otomatis disimpan sebagai Draf Pembaruan Pasca-Terbit (Staged Revision) secara zero-downtime tanpa menurunkan artikel live.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  post_id: { type: 'string', description: 'ID atau slug artikel yang akan diperbarui' },
                  id: { type: 'string', description: 'Alias untuk post_id' },
                  target_slug: { type: 'string', description: 'Slug artikel yang akan diperbarui' },
                  title: { type: 'string', description: 'Judul artikel baru (minimal 5 karakter, opsional)' },
                  slug: { type: 'string', description: 'Slug URL baru untuk artikel (opsional)' },
                  content: { type: 'string', description: 'Isi naskah artikel baru jika ingin mengganti keseluruhan naskah (HTML, opsional)' },
                  find_text: { type: 'string', description: 'Potongan teks atau HTML spesifik pada naskah lama yang ingin diganti (gunakan bersama replace_text untuk edit parsial)' },
                  replace_text: { type: 'string', description: 'Potongan teks atau HTML pengganti untuk find_text' },
                  append_content: { type: 'string', description: 'Potongan HTML yang ditambahkan di bagian akhir naskah' },
                  prepend_content: { type: 'string', description: 'Potongan HTML yang disisipkan di bagian awal naskah' },
                  excerpt: { type: 'string', description: 'Ringkasan singkat artikel (opsional)' },
                  category_id: { type: 'string', description: 'ID, slug, atau nama kategori artikel' },
                  tags: { type: 'string', description: 'Daftar tag artikel dipisahkan koma' },
                  meta_title: { type: 'string', description: 'Judul meta SEO' },
                  meta_description: { type: 'string', description: 'Deskripsi meta SEO' },
                  focus_keyword: { type: 'string', description: 'Kata kunci fokus artikel' },
                  secondary_keywords: {
                    type: 'array',
                    maxItems: 5,
                    items: { type: 'string' },
                    description: 'Daftar kata kunci turunan / LSI (maksimal 5 kata kunci)'
                  },
                  writer_summary: {
                    type: 'string',
                    description: 'Ringkasan perubahan yang dilakukan pada draf pembaruan artikel terbit (maksimal 1000 karakter, opsional)'
                  },
                  token: { type: 'string', description: 'Token autentikasi MCP penulis (ag_writer_...)' }
                }
              }
            }
          }
        },
        responses: {
          '200': {
            description: 'Draf artikel atau draf pembaruan pasca-terbit berhasil diperbarui',
            content: { 'application/json': { schema: { type: 'object', additionalProperties: true } } }
          }
        }
      }
    }
  }

  const securitySchemes = isBearerOnly
    ? {
        BearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT/API Key',
          description: 'Token MCP pribadi (ag_writer_... atau ag_seller_...)'
        }
      }
    : {
        OAuth2: {
          type: 'oauth2',
          description: 'Otentikasi OAuth 2.1 PKCE resmi Asisten Guru',
          flows: {
            authorizationCode: {
              authorizationUrl: `${publicOrigin}/api/mcp-oauth/authorize`,
              tokenUrl: `${publicOrigin}/api/mcp-oauth/token`,
              refreshUrl: `${publicOrigin}/api/mcp-oauth/token`,
              scopes: isMitra
                ? {
                    'products:read': 'Baca katalog dan draf produk',
                    'products:draft:write': 'Buat dan perbarui draf produk',
                    'media:upload': 'Unggah gambar produk',
                    'guidelines:seller': 'Pedoman kurasi produk mitra'
                  }
                : {
                    'posts:read': 'Baca draf artikel',
                    'posts:draft:write': 'Buat dan perbarui draf artikel',
                    'media:upload': 'Unggah gambar artikel',
                    'guidelines:writer': 'Pedoman mutu redaksi Klub 85+'
                  }
            }
          }
        }
      }

  const security = isBearerOnly
    ? [{ BearerAuth: [] }]
    : [
        {
          OAuth2: isMitra
            ? ['products:read', 'products:draft:write', 'media:upload', 'guidelines:seller']
            : ['posts:read', 'posts:draft:write', 'media:upload', 'guidelines:writer']
        }
      ]

  return {
    openapi: '3.0.1',
    info: {
      title: isMitra
        ? 'Asisten Guru Mitra Seller Gateway'
        : 'Seo asisten',
      version: '1.0.0',
      description: isMitra
        ? 'Endpoint terpadu untuk mengelola draf produk digital edukasi di Portal Mitra Asisten Guru.'
        : 'Endpoint terpadu untuk mengelola draf artikel redaksi, memeriksa standar Klub 85+, dan sinkronisasi naskah langsung ke CMS Asisten Guru.'
    },
    servers: [{ url: publicOrigin }],
    components: {
      securitySchemes
    },
    security,
    paths
  }
}

app.get('/mcp/openapi.json', (c) => c.json(generateOpenApiSchema(c)))
app.get('/openapi.json', (c) => c.json(generateOpenApiSchema(c)))

// Helper Eksekusi Langsung Tool MCP untuk REST Endpoint ChatGPT Actions
async function callDirectMcpTool(
  c: Context<{ Bindings: Bindings; Variables: Variables }>,
  toolName: string,
  args: Record<string, any>
) {
  const session = await tryAuthenticateMcpRequest(c)
  const { portalDomain } = resolveMaskedPublicOrigin(c)
  const handler = buildIsolatedMcpHandler(c.env, session, portalDomain)
  const reqUrl = new URL(c.req.url)

  let authHeader = c.req.header('Authorization') || ''
  if (!authHeader && args && typeof args.token === 'string' && args.token.trim().startsWith('ag_')) {
    authHeader = `Bearer ${args.token.trim()}`
  }

  const syntheticReq = new Request(`${reqUrl.origin}/mcp`, {
    method: 'POST',
    headers: {
      Host: reqUrl.host || 'seo.asisten-guru.id',
      Authorization: authHeader,
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream'
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: Date.now(),
      method: 'tools/call',
      params: {
        name: toolName,
        arguments: args
      }
    })
  })

  const mcpRes = await handler(syntheticReq, c.env, c.executionCtx as unknown as ExecutionContext)
  if ((mcpRes.headers.get('content-type') || '').includes('text/event-stream')) {
    const sseText = await mcpRes.text()
    const dataLines = sseText
      .split('\n')
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trim())
      .filter(Boolean)
    if (dataLines.length > 0) {
      try {
        const lastJson = JSON.parse(dataLines[dataLines.length - 1])
        if (lastJson?.error) {
          return c.json(
            {
              success: false,
              message: lastJson.error.message || 'Terjadi kendala pada sistem, silakan coba beberapa saat lagi.'
            },
            400
          )
        }
        const textContent = lastJson?.result?.content?.[0]?.text
        if (textContent) {
          try {
            return c.json(JSON.parse(textContent))
          } catch {
            return c.text(textContent, 200, { 'Content-Type': 'application/json; charset=utf-8' })
          }
        }
        return c.json(lastJson)
      } catch {
        return c.text(dataLines[dataLines.length - 1], 200, { 'Content-Type': 'application/json; charset=utf-8' })
      }
    }
  }

  const outText = await mcpRes.text()
  try {
    const parsed = JSON.parse(outText)
    if (parsed?.error) {
      return c.json(
        {
          success: false,
          message: parsed.error.message || 'Terjadi kendala pada sistem, silakan coba beberapa saat lagi.'
        },
        400
      )
    }
    const textContent = parsed?.result?.content?.[0]?.text
    if (textContent) {
      try {
        return c.json(JSON.parse(textContent))
      } catch {
        return c.text(textContent, 200, { 'Content-Type': 'application/json; charset=utf-8' })
      }
    }
    return c.json(parsed)
  } catch {
    return c.text(outText, mcpRes.status as any, { 'Content-Type': 'application/json; charset=utf-8' })
  }
}

// Middleware Proteksi Beban & Rate Limit MCP
const mcpBodyLimiter = bodyLimit({
  maxSize: 16 * 1024 * 1024,
  onError: (ctx) =>
    ctx.json(
      {
        error: 'Ukuran permintaan MCP melebihi batas maksimal (Maks 16MB).',
        message: 'Ukuran permintaan MCP melebihi batas maksimal (Maks 16MB).'
      },
      413
    )
})

const mcpRateLimiter = rateLimit(60, 60, (c) => {
  const auth = c.req.header('Authorization') || ''
  if (auth.startsWith('Bearer ag_')) {
    const tokenFp = auth
      .slice(7, 39)
      .replace(/[^a-zA-Z0-9_-]/g, '')
    if (tokenFp.length >= 12) {
      return `mcp_tok_${tokenFp}`
    }
  }
  const clientIp = c.req.header('CF-Connecting-IP') || c.req.header('X-Forwarded-For') || 'global'
  return `mcp_unauth_${clientIp}`
})

// Proteksi Rate Limiting & Ukuran Beban pada Seluruh Jalur /mcp
app.use('/mcp/*', mcpBodyLimiter, mcpRateLimiter)
app.use('/mcp', mcpBodyLimiter, mcpRateLimiter)

// REST Endpoints ChatGPT Actions (Menerima Panggilan Langsung dari Tindakan ChatGPT / REST Clients)
app.get('/mcp/identity', (c) => callDirectMcpTool(c, 'get_my_mcp_identity', c.req.query()))

// Jalur Penulis (Writer)
app.get('/mcp/article/sop', (c) => callDirectMcpTool(c, 'get_writer_sop_and_guidelines', {}))
app.get('/mcp/article/categories', (c) => callDirectMcpTool(c, 'list_article_categories_and_tags', {}))
app.get('/mcp/article/drafts', (c) => callDirectMcpTool(c, 'get_my_article_drafts', c.req.query()))
app.get('/mcp/article/detail', (c) => callDirectMcpTool(c, 'get_draft_article_detail', c.req.query()))
app.post('/mcp/article/create', async (c) => {
  const body = await c.req.json().catch(() => ({}))
  return callDirectMcpTool(c, 'create_draft_article', body)
})
app.post('/mcp/article/update', async (c) => {
  const body = await c.req.json().catch(() => ({}))
  return callDirectMcpTool(c, 'update_draft_article', body)
})
app.post('/mcp/article/seo-geo', async (c) => {
  const body = await c.req.json().catch(() => ({}))
  return callDirectMcpTool(c, 'analyze_seo_geo', body)
})

// Jalur Seller (Mitra)
app.get('/mcp/product/sop', (c) => callDirectMcpTool(c, 'get_seller_sop_and_guidelines', {}))
app.get('/mcp/product/categories', (c) => callDirectMcpTool(c, 'list_product_categories', {}))
app.get('/mcp/product/drafts', (c) => callDirectMcpTool(c, 'get_my_product_drafts', c.req.query()))
app.get('/mcp/product/detail', (c) => callDirectMcpTool(c, 'get_draft_product_detail', c.req.query()))
app.post('/mcp/product/create', async (c) => {
  const body = await c.req.json().catch(() => ({}))
  return callDirectMcpTool(c, 'create_draft_product', body)
})
app.post('/mcp/product/update', async (c) => {
  const body = await c.req.json().catch(() => ({}))
  return callDirectMcpTool(c, 'update_draft_product', body)
})

async function handleMcpStreamableRequest(c: Context<{ Bindings: Bindings; Variables: Variables }>) {
  const originalAccept = (c.req.header('accept') || '').toLowerCase()
  const isNativeSseClient = originalAccept.includes('text/event-stream')
  const isBrowserHtmlNav = c.req.method === 'GET' && originalAccept.includes('text/html') && !isNativeSseClient

  // Proteksi Jalur /mcp dari Akses Browser Web:
  // Jalur /mcp adalah endpoint protokol mesin AI (JSON-RPC 2.0 / SSE), bukan halaman web.
  // Jika dibuka di browser biasa (GET dengan Accept text/html), alihkan (302) ke dashboard utama.
  if (isBrowserHtmlNav) {
    const { publicOrigin } = resolveMaskedPublicOrigin(c)
    return c.redirect(`${publicOrigin}/`, 302)
  }

  const session = await tryAuthenticateMcpRequest(c)
  const { portalDomain } = resolveMaskedPublicOrigin(c)
  const handler = buildIsolatedMcpHandler(c.env, session, portalDomain)

  let rawReq = c.req.raw
  const headers = new Headers(rawReq.headers)
  if (!headers.get('host')) {
    headers.set('host', new URL(rawReq.url).host || 'seo.asisten-guru.id')
  }

  if (rawReq.method === 'POST') {
    // Pastikan klien HTTP biasa (Python requests, curl, fetch, ChatGPT Actions) yang tidak
    // menyertakan 'text/event-stream' pada header Accept tetap diterima oleh StreamableHTTPServerTransport
    if (!originalAccept.includes('application/json') || !originalAccept.includes('text/event-stream')) {
      headers.set('accept', 'application/json, text/event-stream')
    }
    if (!headers.get('content-type')) {
      headers.set('content-type', 'application/json')
    }

    const bodyText = await rawReq.text()
    let finalBodyText = bodyText
    try {
      const parsed = JSON.parse(bodyText)
      // Dukungan format ringkas { "tool": "...", "arguments": {...} } dari chatbot/HTTP client
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && !parsed.jsonrpc) {
        const shorthandTool = typeof parsed.tool === 'string' ? parsed.tool : typeof parsed.name === 'string' ? parsed.name : null
        if (shorthandTool) {
          finalBodyText = JSON.stringify({
            jsonrpc: '2.0',
            id: parsed.id ?? 1,
            method: 'tools/call',
            params: {
              name: shorthandTool,
              arguments: parsed.arguments && typeof parsed.arguments === 'object' ? parsed.arguments : {}
            }
          })
        }
      }
    } catch {
      // Biarkan handler MCP menangani error JSON invalid secara standar
    }

    rawReq = new Request(rawReq.url, {
      method: 'POST',
      headers,
      body: finalBodyText
    })
  } else {
    rawReq = new Request(rawReq, { headers })
  }

  const res = await handler(rawReq, c.env, c.executionCtx as unknown as ExecutionContext)

  // Jika pemanggil adalah klien HTTP/JSON biasa (bukan native SSE client) dan respons berupa SSE frame,
  // ekstrak baris data JSON agar chatbot dapat langsung mem-parsing JSON murni tanpa kendala.
  if (!isNativeSseClient && (res.headers.get('content-type') || '').includes('text/event-stream')) {
    const sseText = await res.text()
    const dataLines = sseText
      .split('\n')
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trim())
      .filter(Boolean)

    if (dataLines.length > 0) {
      const outHeaders = new Headers(res.headers)
      outHeaders.set('content-type', 'application/json; charset=utf-8')
      return new Response(dataLines[dataLines.length - 1], {
        status: res.status,
        headers: outHeaders
      })
    }
  }

  return res
}

// Endpoint Native Cloudflare MCP (Model Context Protocol — Terisolasi & Stateless)
app.use('/mcp', mcpBodyLimiter, mcpRateLimiter)
app.all('/mcp', handleMcpStreamableRequest)

// Endpoint Root (/) Handshake: Mendukung probe otomatis OpenAI Connector & Probing MCP
app.use('/', mcpBodyLimiter, mcpRateLimiter)
app.all('/', async (c) => {
  const auth = c.req.header('Authorization') || ''
  const isMcpOrJsonRpc =
    c.req.method === 'POST' ||
    Boolean(c.req.header('mcp-session-id')) ||
    Boolean(c.req.header('mcp-protocol-version')) ||
    Boolean(c.req.header('mcp-method')) ||
    auth.startsWith('Bearer ag_')

  if (isMcpOrJsonRpc) {
    return handleMcpStreamableRequest(c)
  }

  const { publicOrigin, portalDomain } = resolveMaskedPublicOrigin(c)
  return c.json({
    status: 'ok',
    service: 'Asisten Guru MCP Gateway',
    portal: portalDomain,
    mcp_endpoint: `${publicOrigin}/mcp`,
    openapi_spec: `${publicOrigin}/mcp/openapi.json`
  })
})

// Alias Kompatibilitas Dokumen Legal (Mendukung /api/terms/* dan /api/auth/terms/*)
app.get('/api/terms/writer', async (c) => {
  const url = new URL(c.req.url)
  url.pathname = '/api/auth/terms/writer'
  return app.fetch(new Request(url.toString(), c.req.raw), c.env, c.executionCtx)
})
app.get('/api/terms/seller', async (c) => {
  const url = new URL(c.req.url)
  url.pathname = '/api/auth/terms/seller'
  return app.fetch(new Request(url.toString(), c.req.raw), c.env, c.executionCtx)
})

// Rute Publik Dokumen Legal Statis (Menyesuaikan Portal Studio SEO atau Portal Mitra)
app.get('/tos', (c) => {
  const host = (c.req.header('x-forwarded-host') || c.req.header('host') || '').split(',')[0].trim().split(':')[0].toLowerCase()
  const isWriter = host === 'seo.asisten-guru.id' || host === 'asisten-guru.my.id'
  const docId = isWriter ? 'writer_terms' : 'seller_terms'
  return renderLegalDocumentResponse(c, docId, 'tos', '/tos')
})
app.get('/privacy', (c) => renderLegalDocumentResponse(c, 'seller_privacy', 'privacy', '/privacy'))

app.route('/', seoRoutes)
export default {
  fetch: app.fetch,
  scheduled: async (event: any, env: Bindings, ctx: any) => {
    ctx.waitUntil((async () => {
      // 1. Garbage Collector R2 untuk Marketplace (prefix 'products/'):
      // Dijalankan sekali sehari pada jam sepi (20:00 UTC = 03:00 WIB)
      // Menggunakan KV daily lock agar tidak dieksekusi berulang dalam interval cron 15 menitan.
      const now = new Date()
      const currentUtcHour = now.getUTCHours()
      const currentUtcMin = now.getUTCMinutes()
      const todayDateStr = now.toISOString().slice(0, 10)

      let shouldRunGc = false
      if (event?.type === 'manual') {
        shouldRunGc = true
      } else if (currentUtcHour === 20) {
        // Target: Jam 20 UTC = 03:00 WIB
        try {
          const lastRunDate = await env.KV.get('gc_marketplace_last_run_date')
          if (lastRunDate !== todayDateStr) {
            shouldRunGc = true
            // Tandai sudah berjalan hari ini (kunci kadaluarsa dalam 2 hari)
            await env.KV.put('gc_marketplace_last_run_date', todayDateStr, { expirationTtl: 172800 })
          }
        } catch {
          // Fallback jika KV sedang tidak dapat diakses: jalankan pada rentang menit 0-14
          if (currentUtcMin < 15) {
            shouldRunGc = true
          }
        }
      }

      if (shouldRunGc) {
        console.log('Menjalankan cron job harian Garbage Collector R2 (Marketplace & Artikel) jam 3 pagi WIB...')
        try {
          const report = await runDailyGarbageCollector(env, event?.type === 'manual')
          console.log(`[Scheduled GC] Selesai: Marketplace [Hapus: ${report.marketplace.deletedCount}, Lindungi: ${report.marketplace.activeCount}], Artikel [Hapus: ${report.articles.deletedCount}, Lindungi: ${report.articles.activeCount}]`)
        } catch (error) {
          console.error('Terjadi kesalahan saat menjalankan Garbage Collector R2 harian:', error)
        }

        // Pembersihan berkala log notifikasi & audit usang di DB_LOGS (Data Retention Policy: 90 hari untuk WA, 180 hari untuk audit)
        if (env.DB_LOGS) {
          try {
            await env.DB_LOGS.batch([
              env.DB_LOGS.prepare("DELETE FROM wa_notification_logs WHERE created_at < datetime('now', '-90 days')"),
              env.DB_LOGS.prepare("DELETE FROM admin_audit_logs WHERE created_at < datetime('now', '-180 days')")
            ])
            console.log('[Scheduled Logs Retention] Berhasil membersihkan log kadaluarsa dari DB_LOGS.')
          } catch (logPurgeErr) {
            console.warn('[Scheduled Logs Retention Warning]:', logPurgeErr)
          }
        }

        // Pembersihan otomatis token sesi & autentikasi kedaluwarsa di cms-db (Point 3b: Auto-Purge Expired Tokens)
        try {
          const authPurgeRes = await env.DB.batch([
            env.DB.prepare("DELETE FROM refresh_tokens WHERE datetime(expires_at) < datetime('now')"),
            env.DB.prepare("DELETE FROM password_resets WHERE datetime(expires_at) < datetime('now')"),
            env.DB.prepare("DELETE FROM oauth_states WHERE datetime(expires_at) < datetime('now')"),
            env.DB.prepare("DELETE FROM api_keys WHERE datetime(expires_at) < datetime('now')"),
            env.DB.prepare("DELETE FROM mcp_oauth_sessions WHERE datetime(expires_at) < datetime('now')")
          ])
          const purgedRefresh = authPurgeRes[0]?.meta?.changes ?? 0
          const purgedResets = authPurgeRes[1]?.meta?.changes ?? 0
          const purgedOauth = authPurgeRes[2]?.meta?.changes ?? 0
          const purgedMcpKeys = authPurgeRes[3]?.meta?.changes ?? 0
          const purgedMcpSessions = authPurgeRes[4]?.meta?.changes ?? 0
          console.log(`[Scheduled Auth Token Purge] Selesai membersihkan cms-db: refresh_tokens=${purgedRefresh}, password_resets=${purgedResets}, oauth_states=${purgedOauth}, api_keys=${purgedMcpKeys}, mcp_oauth_sessions=${purgedMcpSessions}`)
        } catch (authPurgeErr) {
          console.warn('[Scheduled Auth Token Purge Warning]:', authPurgeErr)
        }
      }
      
      // 2. Trigger S2S Sync Queue & Wallet Reconciler di Hub (berjalan setiap interval cron 15 menit)
      try {
        // S2S Token wajib menggunakan secret rahasia bersama (Audit #1)
        const s2sToken = env.S2S_INTERNAL_SECRET || ''
        const hubBaseUrl = env.HUB_URL || 'https://asisten-guru.id'
        if (s2sToken) {
          const [syncRes, reconcileRes] = await Promise.allSettled([
            fetch(`${hubBaseUrl}/api/payment/sync-queue`, {
              method: 'POST',
              headers: { 'Authorization': `Bearer ${s2sToken}` }
            }),
            fetch(`${hubBaseUrl}/api/cron/reconcile-wallet?skip_sync_queue=1`, {
              method: 'POST',
              headers: { 'Authorization': `Bearer ${s2sToken}` }
            })
          ]);

          if (syncRes.status === 'fulfilled') {
            if (syncRes.value.ok) {
              const result = (await syncRes.value.json()) as any;
              console.log(`[S2S Queue] Status: OK, Processed: ${result.processed}, Success: ${result.success_count}`);
            } else {
              console.error(`[S2S Queue] Trigger failed with status: ${syncRes.value.status}`);
            }
          } else {
            console.error('[S2S Queue] Request rejected:', syncRes.reason);
          }

          if (reconcileRes.status === 'fulfilled') {
            if (reconcileRes.value.ok) {
              const recJson = (await reconcileRes.value.json()) as any;
              console.log(`[Wallet Reconciler] Status: OK, Summary:`, JSON.stringify(recJson?.summary || {}));
            } else {
              console.error(`[Wallet Reconciler] Trigger failed with status: ${reconcileRes.value.status}`);
            }
          } else {
            console.error('[Wallet Reconciler] Request rejected:', reconcileRes.reason);
          }
        } else {
          console.warn('[S2S Queue] Lewati sync-queue & reconcile-wallet karena S2S_INTERNAL_SECRET belum dikonfigurasi.');
        }
      } catch (err) {
        console.error('Gagal men-trigger S2S Queue / Reconciler Hub:', err);
      }
    })())
  }
}
