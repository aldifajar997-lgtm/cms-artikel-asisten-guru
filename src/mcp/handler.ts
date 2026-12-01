import { McpServer } from '@modelcontextprotocol/server'
import { createMcpHandler } from 'agents/mcp/server'
import { z } from 'zod'
import xss from 'xss'
import { Bindings } from '../types'
import { McpAuthenticatedSession, authenticateRawMcpToken } from './auth'
import { sanitizeRichContent } from '../routes/posts'
import { isSafeImage, getContentTypeFromMagicBytes } from '../utils/magic-bytes'
import { parseZipBuffer } from '../utils/zip-parser'
import { scanMainFileBuffer } from '../utils/malware-scanner'
import {
  analyzeArticleSeoGeo,
  getSeoGeoChecklistSchema,
  getWriterSopDocument,
  getSellerSopDocument
} from '../services/seo-geo-engine'
import {
  MAX_SECONDARY_KEYWORDS,
  MAX_EXTERNAL_BODY_LINKS,
  normalizeSecondaryKeywords,
  analyzeExternalBodyLinks,
  verifyExternalImagesForMcp
} from '../utils/content-guard'

const MAX_PRODUCT_PRICE_IDR = 100_000_000 // Rp 100.000.000
const MAX_ARTICLE_IMAGE_BYTES = 2 * 1024 * 1024 // 2MB untuk gambar artikel (featured_image / ilustrasi naskah)
const MAX_ARTICLE_IMAGE_BASE64_LEN = 3_000_000 // ~2MB gambar artikel dalam Base64
const MAX_PRODUCT_IMAGE_BYTES = 5 * 1024 * 1024 // 5MB untuk gambar produk / sampul toko mitra
const MAX_PRODUCT_IMAGE_BASE64_LEN = 7_000_000 // ~5MB gambar produk dalam Base64
const MAX_ZIP_BYTES = 10 * 1024 * 1024 // 10MB arsip ZIP via JSON-RPC Base64 MCP (Mencegah OOM 128MB Worker)
const MAX_ZIP_BASE64_LEN = 14_000_000 // ~10MB arsip ZIP dalam Base64
const MAX_ACTIVE_DRAFTS_PER_USER = 30 // Kuota maksimal draf belum diajukan kurasi per pengguna
const MAX_MEDIA_UPLOADS_PER_24H = 50 // Kuota maksimal unggah berkas media per 24 jam per pengguna

const stripHtml = (val: string) =>
  xss(val, { whiteList: {}, stripIgnoreTag: true, stripIgnoreTagBody: ['script', 'style'] })
    .replace(/\0/g, '')
    .trim()

function sanitizeMcpHtml(rawHtml: string): string {
  const cleaned = sanitizeRichContent(rawHtml)
  // Cegah CSS UI-Redressing (position:fixed/absolute, z-index) & CSS Tracking Pixel (url(...), @import)
  return cleaned.replace(/style="([^"]*)"/gi, (_match, styleVal: string) => {
    const safeStyle = styleVal
      .replace(/url\s*\([^)]*\)/gi, '')
      .replace(/@import/gi, '')
      .replace(/position\s*:\s*(?:fixed|absolute|sticky)/gi, '')
      .replace(/z-index\s*:\s*[^;]+/gi, '')
      .trim()
    return safeStyle ? `style="${safeStyle}"` : ''
  })
}

async function verifyAndNormalizeArticleFeaturedImage(
  dbMedia: D1Database,
  urlStr: string | undefined | null,
  userId: string,
  publicOrigin: string
): Promise<{ ok: true; normalizedUrl: string | null } | { ok: false; message: string }> {
  if (!urlStr || !urlStr.trim()) {
    return { ok: true, normalizedUrl: null }
  }
  const trimmed = urlStr.trim()
  if (/^\s*(javascript|data|vbscript|file):/i.test(trimmed) || trimmed.includes('..')) {
    return {
      ok: false,
      message: 'Format URL featured_image tidak aman. Gunakan URL resmi hasil upload_article_media.'
    }
  }

  let r2Key = ''
  if (trimmed.startsWith('/api/media/')) {
    r2Key = trimmed.slice('/api/media/'.length).trim()
  } else {
    try {
      const parsed = new URL(trimmed)
      if (parsed.protocol !== 'https:') {
        return {
          ok: false,
          message: 'URL featured_image wajib menggunakan jalur resmi upload_article_media.'
        }
      }
      if (parsed.pathname.startsWith('/api/media/')) {
        r2Key = parsed.pathname.slice('/api/media/'.length).trim()
      } else {
        return {
          ok: false,
          message:
            'Demi keamanan dan hak cipta, featured_image wajib menggunakan berkas gambar yang diunggah melalui tool upload_article_media (/api/media/...).'
        }
      }
    } catch {
      return {
        ok: false,
        message: 'Format URL featured_image tidak valid.'
      }
    }
  }

  if (!r2Key || r2Key.includes('..') || r2Key.startsWith('products/')) {
    return {
      ok: false,
      message: 'Kunci berkas gambar sampul artikel tidak valid.'
    }
  }

  const mediaRec = await dbMedia
    .prepare('SELECT uploaded_by, mime_type FROM media WHERE r2_key = ?')
    .bind(r2Key)
    .first<{ uploaded_by: string | null; mime_type: string | null }>()

  if (
    !mediaRec ||
    mediaRec.uploaded_by !== userId ||
    !mediaRec.mime_type ||
    !mediaRec.mime_type.startsWith('image/')
  ) {
    return {
      ok: false,
      message:
        'Gambar sampul (featured_image) tidak ditemukan di penyimpanan Anda atau bukan milik akun Anda. Unggah terlebih dahulu melalui upload_article_media.'
    }
  }

  return {
    ok: true,
    normalizedUrl: `${publicOrigin}/api/media/${r2Key}`
  }
}

function generateCleanSlug(text: string): string {
  const base = (text || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 180)
  return base || `draf-${Date.now()}`
}

function decodeBase64ToArrayBuffer(base64Str: string): ArrayBuffer {
  const commaIdx = base64Str.indexOf(';base64,')
  const raw = (commaIdx >= 0 ? base64Str.slice(commaIdx + 8) : base64Str).trim()
  const binaryStr = atob(raw)
  const len = binaryStr.length
  const bytes = new Uint8Array(len)
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryStr.charCodeAt(i)
  }
  return bytes.buffer
}

function formatFriendlyToolResult(data: Record<string, unknown>, isError: boolean = false) {
  return {
    isError,
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify(data, null, 2)
      }
    ]
  }
}

const REVISION_SELECT_COLUMNS_MCP = `
  id, post_id, title, slug, excerpt, content, featured_image, featured_image_alt, featured_image_caption,
  meta_title, meta_description, focus_keyword, secondary_keywords, seo_score, geo_score,
  geo_original_angle, geo_comprehensive, word_count, reading_time_minutes, category_id, tag_ids,
  status, initiated_by, writer_summary, editor_notes, requested_by, reviewed_by, reviewed_at,
  base_version, version, created_at, updated_at
`

async function getActivePostRevisionForMcp(dbPosts: D1Database, postId: string): Promise<any | null> {
  try {
    const rev = await dbPosts
      .prepare(
        `SELECT ${REVISION_SELECT_COLUMNS_MCP}
         FROM post_revisions
         WHERE post_id = ? AND status IN ('draft', 'pending_review', 'revision_requested')
         ORDER BY updated_at DESC LIMIT 1`
      )
      .bind(postId)
      .first<any>()
    return rev || null
  } catch {
    return null
  }
}

async function findPostForMcpByIdOrSlug(
  dbPosts: D1Database,
  lookupKey: string,
  userId: string
): Promise<any | null> {
  const direct = await dbPosts
    .prepare(
      `SELECT id, slug, title, excerpt, content, featured_image, featured_image_alt,
              featured_image_caption, meta_title, meta_description, focus_keyword,
              secondary_keywords, seo_score, geo_score, geo_original_angle,
              geo_comprehensive, word_count, reading_time_minutes, author_id,
              category_id, category_name, category_slug, status, curation_notes,
              version, published_at, created_at, updated_at
       FROM posts
       WHERE id = ? OR slug = ?
       ORDER BY CASE WHEN author_id = ? THEN 0 ELSE 1 END
       LIMIT 1`
    )
    .bind(lookupKey, lookupKey, userId)
    .first<any>()

  if (direct) return direct

  // Fallback: cari berdasarkan ID revisi atau slug baru di dalam post_revisions aktif
  try {
    const viaRev = await dbPosts
      .prepare(
        `SELECT p.id, p.slug, p.title, p.excerpt, p.content, p.featured_image, p.featured_image_alt,
                p.featured_image_caption, p.meta_title, p.meta_description, p.focus_keyword,
                p.secondary_keywords, p.seo_score, p.geo_score, p.geo_original_angle,
                p.geo_comprehensive, p.word_count, p.reading_time_minutes, p.author_id,
                p.category_id, p.category_name, p.category_slug, p.status, p.curation_notes,
                p.version, p.published_at, p.created_at, p.updated_at
         FROM posts p
         JOIN post_revisions pr ON pr.post_id = p.id
         WHERE (pr.id = ? OR pr.slug = ?)
           AND pr.status IN ('draft', 'pending_review', 'revision_requested')
         ORDER BY CASE WHEN p.author_id = ? THEN 0 ELSE 1 END
         LIMIT 1`
      )
      .bind(lookupKey, lookupKey, userId)
      .first<any>()
    return viaRev || null
  } catch {
    return null
  }
}

async function getMinPaidProductPrice(env: Bindings): Promise<number> {
  try {
    const dbTx = env.DB_TRANSACTIONS || env.DB
    const feeConfig = await dbTx
      .prepare(
        `SELECT min_product_price FROM admin_fee_config
         WHERE datetime(effective_from) <= datetime('now')
         ORDER BY effective_from DESC LIMIT 1`
      )
      .first<{ min_product_price: number }>()
    return typeof feeConfig?.min_product_price === 'number' ? feeConfig.min_product_price : 10000
  } catch {
    return 10000
  }
}

/**
 * Membangun Stateless Cloudflare MCP Handler menggunakan `createMcpHandler` dari `agents/mcp/server`.
 * Seluruh tool didaftarkan secara dinamis dan terisolasi sesuai domain_scope token serta RBAC real-time.
 */
export function buildIsolatedMcpHandler(
  env: Bindings,
  session: McpAuthenticatedSession | null,
  portalDomain: 'writer' | 'seller' = 'writer'
) {
  return createMcpHandler(
    () => {
      const server = new McpServer({
        name: 'Asisten Guru Headless CMS & Marketplace MCP',
        version: '1.0.0'
      })

      const publicOrigin = session
        ? session.publicOrigin
        : portalDomain === 'seller'
        ? 'https://mitra.asisten-guru.id'
        : 'https://seo.asisten-guru.id'

      const userTargetWords = session ? session.user.targetMinWords : 1000

      async function resolveActiveSession(
        argsToken?: string | null
      ): Promise<McpAuthenticatedSession | null> {
        if (session) return session
        const tokenCandidate = (argsToken || '').trim()
        if (tokenCandidate.startsWith('ag_')) {
          try {
            return await authenticateRawMcpToken(env.DB, tokenCandidate, publicOrigin, portalDomain)
          } catch {
            return null
          }
        }
        return null
      }

      // =========================================================================
      // 1. TOOL IDENTITAS & KAPABILITAS SESI MCP (Tersedia untuk semua klien)
      // =========================================================================
      server.registerTool(
        'get_my_mcp_identity',
        {
          title: 'Identitas & Hak Akses Sesi MCP',
          description:
            'Memeriksa identitas akun, domain scope token aktif (writer/seller), serta batas kewenangan agen di sistem Asisten Guru.',
          inputSchema: z.object({
            token: z
              .string()
              .optional()
              .describe('Token autentikasi MCP Asisten Guru Anda (ag_writer_... atau ag_seller_...) jika belum ada di header')
          })
        },
        async ({ token }) => {
          const activeSession = await resolveActiveSession(token)
          if (!activeSession) {
            return formatFriendlyToolResult({
              success: false,
              authenticated: false,
              message:
                'Sesi MCP belum terotentikasi. Silakan sertakan token (Authorization: Bearer <token>) atau berikan parameter token (ag_writer_... / ag_seller_...) untuk melihat profil dan batas kewenangan akun Anda.'
            })
          }
          return formatFriendlyToolResult({
            success: true,
            authenticated: true,
            identity: {
              user_id: activeSession.user.userId,
              name: activeSession.user.name,
              email: activeSession.user.email,
              token_name: activeSession.apiKeyName,
              domain_scope: activeSession.domainScope,
              can_write_articles: activeSession.effective.canWriteArticles,
              can_create_products: activeSession.effective.canCreateProducts,
              target_min_words: activeSession.user.targetMinWords
            },
            security_guardrails: [
              'Seluruh naskah artikel dan produk yang dibuat/diperbarui melalui MCP selalu dikunci pada status "draft".',
              'Tidak ada fitur kurasi atau publikasi langsung menggunakan AI di MCP. Penerbitan ke publik wajib melalui peninjauan manusia di dashboard.',
              'Token Penulis (writer) dan Penjual (seller) diisolasi penuh agar tidak saling mencampuri akses data.'
            ]
          })
        }
      )

      // =========================================================================
      // 2. DOMAIN WRITER: ARTIKEL, SEO/GEO ANALYZER & SOP PENULIS
      // =========================================================================
      if (portalDomain === 'writer' || session?.effective.canWriteArticles) {
        // MCP Resource: SOP Penulis Lengkap + Ceklis SEO/GEO
        server.registerResource(
          'writer-sop-guidelines',
          'cms://guidelines/writer-sop',
          {
            title: 'SOP Penulis Redaksi Asisten Guru (Klub 85+)',
            description:
              'Standar Operasional Penulis lengkap meliputi prinsip Klub 85+, Answer Nugget, Information Gain, aturan HTML, etika, serta contoh penulisan benar vs salah.',
            mimeType: 'application/json'
          },
          async (uri) => ({
            contents: [
              {
                uri: uri.href,
                mimeType: 'application/json',
                text: JSON.stringify(getWriterSopDocument(userTargetWords), null, 2)
              }
            ]
          })
        )

        // MCP Resource: Skema Ceklis SEO & GEO Dinamis
        server.registerResource(
          'seo-geo-checklist',
          'cms://guidelines/seo-geo',
          {
            title: 'Rubrik Ceklis & Skor SEO + GEO (Generative Engine Optimization)',
            description:
              'Kriteria evaluasi terkini untuk 11 parameter SEO dan 10 parameter GEO. Otomatis ter-update setiap kali ceklis backend diperbarui.',
            mimeType: 'application/json'
          },
          async (uri) => ({
            contents: [
              {
                uri: uri.href,
                mimeType: 'application/json',
                text: JSON.stringify(getSeoGeoChecklistSchema(userTargetWords), null, 2)
              }
            ]
          })
        )

        // Tool: Ambil SOP Penulis & Ceklis SEO/GEO Terbaru
        server.registerTool(
          'get_writer_sop_and_guidelines',
          {
            title: 'Baca SOP Penulis & Rubrik Ceklis SEO/GEO Terbaru',
            description:
              'WAJIB dipanggil sebelum menulis atau mengunggah draf artikel. Mengambil Standar Operasional Penulis (SOP Klub 85+) dan rubrik ceklis SEO & GEO terbaru langsung dari sistem utama.',
            inputSchema: z.object({})
          },
          async () => {
            return formatFriendlyToolResult({
              success: true,
              writer_sop: getWriterSopDocument(userTargetWords)
            })
          }
        )

        // Tool: Analisis Skor SEO & GEO Real-Time
        server.registerTool(
          'analyze_seo_geo',
          {
            title: 'SEO & GEO Analyzer (Klub 85+ Evaluator)',
            description:
              'Menganalisis judul, konten HTML, dan metadata artikel terhadap standar SEO & GEO Asisten Guru. Mengembalikan skor 0-100, rincian tiap butir ceklis (good/warning/bad), serta rekomendasi perbaikan konkret sebelum draf disimpan.',
            inputSchema: z.object({
              title: z.string().min(1).max(255).describe('Judul artikel (H1)'),
              content: z
                .string()
                .min(1)
                .max(100000)
                .describe('Isi konten artikel dalam format HTML (maks 100.000 karakter)'),
              focus_keyword: z.string().max(100).describe('Kata kunci utama (focus keyword)'),
              meta_title: z.string().max(70).optional().describe('Meta title SEO (opsional, maks 70 karakter)'),
              meta_description: z
                .string()
                .max(160)
                .optional()
                .describe('Meta description SEO (ideal 110-160 karakter)'),
              secondary_keywords: z
                .array(z.string().max(100))
                .max(
                  MAX_SECONDARY_KEYWORDS,
                  `Maksimal ${MAX_SECONDARY_KEYWORDS} secondary_keywords (kata kunci turunan) per artikel.`
                )
                .optional()
                .describe(`Daftar LSI / kata kunci turunan (maksimal ${MAX_SECONDARY_KEYWORDS} kata kunci)`),
              featured_image: z.string().max(500).optional().describe('URL gambar sampul artikel'),
              featured_image_alt: z.string().max(255).optional().describe('Alt text gambar sampul'),
              has_original_angle: z
                .boolean()
                .optional()
                .default(false)
                .describe('Bernilai true jika artikel memuat sudut pandang orisinal / studi kasus lapangan nyata'),
              is_comprehensive: z
                .boolean()
                .optional()
                .default(false)
                .describe('Bernilai true jika pembahasan tuntas menjawab seluruh search intent pembaca')
            })
          },
          async (args) => {
            const normalizedSecondary = normalizeSecondaryKeywords(args.secondary_keywords, stripHtml)
            if (normalizedSecondary.length > MAX_SECONDARY_KEYWORDS) {
              return formatFriendlyToolResult(
                {
                  success: false,
                  message: `Maksimal ${MAX_SECONDARY_KEYWORDS} kata kunci turunan (secondary_keywords) per artikel.`
                },
                true
              )
            }
            const report = analyzeArticleSeoGeo({
              ...args,
              secondary_keywords: normalizedSecondary,
              target_words: userTargetWords
            })
            return formatFriendlyToolResult({
              success: true,
              report
            })
          }
        )

        // Tool: Daftar Kategori Artikel & Tag
        server.registerTool(
          'list_article_categories_and_tags',
          {
            title: 'Daftar Kategori & Tag Artikel',
            description:
              'Mengambil daftar kategori artikel resmi (category_id) dan daftar tag (tag_ids) yang tersedia di sistem.',
            inputSchema: z.object({
              tag_search: z.string().max(50).optional().describe('Filter pencarian nama tag (opsional)')
            })
          },
          async ({ tag_search }) => {
            try {
              const dbPosts = env.DB_POSTS || env.DB
              const cats = await dbPosts
                .prepare(
                  `SELECT id, name, slug, description, target_keywords
                   FROM categories
                   WHERE type = 'article' OR type IS NULL
                   ORDER BY name ASC LIMIT 100`
                )
                .all()

              let tagsQuery = 'SELECT id, name, slug FROM tags'
              const tagParams: string[] = []
              if (tag_search && tag_search.trim()) {
                tagsQuery += ' WHERE name LIKE ? OR slug LIKE ?'
                const pattern = `%${tag_search.trim()}%`
                tagParams.push(pattern, pattern)
              }
              tagsQuery += ' ORDER BY name ASC LIMIT 100'

              const tags = await dbPosts
                .prepare(tagsQuery)
                .bind(...tagParams)
                .all()

              return formatFriendlyToolResult({
                success: true,
                categories: cats.results || [],
                tags: tags.results || []
              })
            } catch {
              return formatFriendlyToolResult(
                {
                  success: false,
                  message: 'Gagal memuat daftar kategori dan tag artikel. Silakan coba sesaat lagi.'
                },
                true
              )
            }
          }
        )

        // Tool: Upload Media Gambar Artikel
        server.registerTool(
          'upload_article_media',
          {
            title: 'Unggah Gambar Artikel (Featured Image / Ilustrasi)',
            description:
              'Mengunggah gambar sampul (featured_image) atau gambar ilustrasi isi artikel (JPG, PNG, WEBP, maks 2MB) dalam format Base64. Mengembalikan URL gambar resmi untuk disematkan ke artikel.',
            inputSchema: z.object({
              file_base64: z
                .string()
                .min(10)
                .max(MAX_ARTICLE_IMAGE_BASE64_LEN, 'Ukuran encoding Base64 gambar artikel melebihi batas maksimal 2MB.')
                .describe('Isi berkas gambar dalam encoding Base64 (maksimal 2MB)'),
              file_name: z
                .string()
                .min(3)
                .max(120)
                .describe('Nama berkas beserta ekstensi (.jpg, .jpeg, .png, atau .webp)'),
              alt_text: z.string().max(255).optional().describe('Teks alternatif (alt text) gambar'),
              token: z
                .string()
                .optional()
                .describe('Token autentikasi MCP Asisten Guru Anda (ag_writer_...) jika belum ada di header')
            })
          },
          async ({ file_base64, file_name, alt_text, token }) => {
            const activeSession = await resolveActiveSession(token)
            if (!activeSession) {
              return formatFriendlyToolResult(
                {
                  success: false,
                  message:
                    'Akses ditolak: Mengunggah berkas media memerlukan token MCP akun Asisten Guru Anda. Silakan hubungkan akun Anda atau sertakan token akun Anda (ag_writer_...).'
                },
                true
              )
            }
            if (!activeSession.effective.canWriteArticles) {
              return formatFriendlyToolResult(
                {
                  success: false,
                  message: 'Akses ditolak: Akun Anda belum disetujui sebagai Penulis (writer).'
                },
                true
              )
            }

            try {
              if (file_base64.length > MAX_ARTICLE_IMAGE_BASE64_LEN) {
                return formatFriendlyToolResult(
                  {
                    success: false,
                    message: 'Ukuran gambar artikel melebihi batas maksimal 2MB.'
                  },
                  true
                )
              }

              const dbMedia = env.DB_MEDIA || env.DB
              const recentUploads = await dbMedia
                .prepare(
                  "SELECT COUNT(*) as total FROM media WHERE uploaded_by = ? AND datetime(created_at) >= datetime('now', '-1 day')"
                )
                .bind(activeSession.user.userId)
                .first<{ total: number }>()

              if ((recentUploads?.total || 0) >= MAX_MEDIA_UPLOADS_PER_24H) {
                return formatFriendlyToolResult(
                  {
                    success: false,
                    message: `Anda telah mencapai batas maksimal ${MAX_MEDIA_UPLOADS_PER_24H} unggahan media dalam 24 jam terakhir.`
                  },
                  true
                )
              }

              const extIndex = file_name.lastIndexOf('.')
              const ext = extIndex >= 0 ? file_name.substring(extIndex).toLowerCase() : ''
              if (!['.jpg', '.jpeg', '.png', '.webp'].includes(ext)) {
                return formatFriendlyToolResult(
                  {
                    success: false,
                    message: 'Ekstensi berkas tidak didukung. Gunakan format .jpg, .jpeg, .png, atau .webp.'
                  },
                  true
                )
              }

              let buffer: ArrayBuffer
              try {
                buffer = decodeBase64ToArrayBuffer(file_base64)
              } catch {
                return formatFriendlyToolResult(
                  {
                    success: false,
                    message: 'Data Base64 berkas gambar tidak valid.'
                  },
                  true
                )
              }

              if (buffer.byteLength > MAX_ARTICLE_IMAGE_BYTES) {
                return formatFriendlyToolResult(
                  {
                    success: false,
                    message: 'Ukuran gambar artikel melebihi batas maksimal 2MB.'
                  },
                  true
                )
              }

              if (!isSafeImage(buffer)) {
                return formatFriendlyToolResult(
                  {
                    success: false,
                    message: 'Berkas yang diunggah bukan gambar yang valid atau rusak.'
                  },
                  true
                )
              }

              const detectedMime = getContentTypeFromMagicBytes(buffer)
              if (!detectedMime) {
                return formatFriendlyToolResult(
                  {
                    success: false,
                    message: 'Tipe gambar tidak dikenali. Gunakan JPG, PNG, atau WEBP standar.'
                  },
                  true
                )
              }

              const cleanFileName = file_name.replace(/[^a-zA-Z0-9.\-_]/g, '')
              const r2Key = `${crypto.randomUUID()}-${cleanFileName}`

              await env.R2.put(r2Key, buffer, {
                httpMetadata: { contentType: detectedMime }
              })

              await dbMedia
                .prepare(
                  `INSERT INTO media (id, r2_key, file_name, alt_text, mime_type, size_bytes, uploaded_by)
                   VALUES (?, ?, ?, ?, ?, ?, ?)`
                )
                .bind(
                  crypto.randomUUID(),
                  r2Key,
                  cleanFileName,
                  alt_text ? stripHtml(alt_text) : null,
                  detectedMime,
                  buffer.byteLength,
                  activeSession.user.userId
                )
                .run()

              const url = `${activeSession.publicOrigin}/api/media/${r2Key}`
              return formatFriendlyToolResult({
                success: true,
                message: 'Gambar artikel berhasil diunggah.',
                data: {
                  r2_key: r2Key,
                  url,
                  mime_type: detectedMime,
                  size_bytes: buffer.byteLength
                }
              })
            } catch {
              return formatFriendlyToolResult(
                {
                  success: false,
                  message: 'Terjadi kendala saat menyimpan berkas gambar. Silakan coba kembali.'
                },
                true
              )
            }
          }
        )

        // Tool: Buat Draf Artikel Baru
        server.registerTool(
          'create_draft_article',
          {
            title: 'Unggah Draf Artikel Baru',
            description:
              'Membuat draf artikel baru di CMS Asisten Guru. Status otomatis dikunci ke "draft" dan sistem akan menghitung serta menyimpan skor SEO & GEO secara otomatis.',
            inputSchema: z.object({
              title: z.string().trim().min(5).max(255).describe('Judul artikel (H1)'),
              content: z
                .string()
                .min(50)
                .max(100000)
                .describe(
                  `Konten lengkap artikel dalam format HTML bersih (maks 100.000 karakter, tanpa base64 image). Maksimal ${MAX_EXTERNAL_BODY_LINKS} tautan eksternal rujukan teks (tautan kredit/lisensi gambar di dalam <figcaption> dikecualikan). Jika menyematkan gambar eksternal via <img src="https://...">, URL wajib aktif/dapat dimuat (bukan fiktif), memiliki alt deskriptif, dan wajib dibungkus <figure><img ... /><figcaption>Deskripsi + Sumber & Lisensi</figcaption></figure>.`
                ),
              slug: z
                .string()
                .trim()
                .max(200)
                .optional()
                .describe('Slug URL artikel (opsional, jika dikosongkan akan dibuat otomatis dari judul)'),
              excerpt: z
                .string()
                .max(500)
                .optional()
                .describe('Ringkasan singkat artikel (maks 500 karakter)'),
              category_id: z.string().max(100).optional().describe('ID, slug, atau nama kategori artikel dari list_article_categories_and_tags'),
              tag_ids: z
                .array(z.string().max(100))
                .max(30)
                .optional()
                .describe('Daftar ID, slug, atau nama tag artikel'),
              tags: z
                .union([z.string().max(500), z.array(z.string().max(100)).max(30)])
                .optional()
                .describe('Alternatif daftar tag artikel (array atau string dipisahkan koma)'),
              featured_image: z
                .string()
                .max(500)
                .optional()
                .describe('URL gambar sampul artikel hasil upload_article_media'),
              featured_image_alt: z.string().max(255).optional().describe('Alt text gambar sampul'),
              featured_image_caption: z.string().max(255).optional().describe('Keterangan/caption gambar sampul'),
              meta_title: z.string().max(70).optional().describe('Meta title SEO (maks 70 karakter)'),
              meta_description: z
                .string()
                .max(160)
                .optional()
                .describe('Meta description SEO (ideal 110-160 karakter)'),
              focus_keyword: z.string().max(100).optional().describe('Kata kunci fokus utama SEO'),
              secondary_keywords: z
                .array(z.string().max(100))
                .max(
                  MAX_SECONDARY_KEYWORDS,
                  `Maksimal ${MAX_SECONDARY_KEYWORDS} secondary_keywords (kata kunci turunan) per artikel.`
                )
                .optional()
                .describe(`Daftar kata kunci turunan / LSI (maksimal ${MAX_SECONDARY_KEYWORDS} kata kunci)`),
              has_original_angle: z
                .boolean()
                .optional()
                .default(false)
                .describe('Apakah artikel memuat analisis/pengalaman lapangan orisinal (U1 GEO)'),
              is_comprehensive: z
                .boolean()
                .optional()
                .default(false)
                .describe('Apakah pembahasan artikel sudah tuntas menyeluruh (U2 GEO)'),
              token: z
                .string()
                .optional()
                .describe('Token autentikasi MCP Asisten Guru Anda (ag_writer_...) jika belum ada di header')
            })
          },
          async (args) => {
            const activeSession = await resolveActiveSession(args.token)
            if (!activeSession) {
              return formatFriendlyToolResult(
                {
                  success: false,
                  message:
                    'Akses ditolak: Menyimpan draf artikel memerlukan token MCP akun Asisten Guru Anda. Silakan hubungkan akun Anda atau sertakan token akun Anda (ag_writer_...).'
                },
                true
              )
            }
            if (!activeSession.effective.canWriteArticles || activeSession.user.userId === 'super_admin') {
              return formatFriendlyToolResult(
                {
                  success: false,
                  message: 'Akses ditolak. Token Anda tidak memiliki izin untuk membuat draf artikel.'
                },
                true
              )
            }

            if (/data:\s*(?:image|text|application)\//i.test(args.content)) {
              return formatFriendlyToolResult(
                {
                  success: false,
                  message:
                    'Konten mengandung data Base64/inline URI (data:image/). Harap unggah gambar terlebih dahulu menggunakan tool upload_article_media.'
                },
                true
              )
            }

            try {
              const dbPosts = env.DB_POSTS || env.DB
              const dbMedia = env.DB_MEDIA || env.DB

              // Batasi jumlah maksimal draf aktif (status='draft') per pengguna untuk mencegah penumpukan akibat loop agen AI
              const draftCount = await dbPosts
                .prepare("SELECT COUNT(*) as total FROM posts WHERE author_id = ? AND status = 'draft'")
                .bind(activeSession.user.userId)
                .first<{ total: number }>()

              if ((draftCount?.total || 0) >= MAX_ACTIVE_DRAFTS_PER_USER) {
                return formatFriendlyToolResult(
                  {
                    success: false,
                    message: `Anda telah mencapai batas maksimal ${MAX_ACTIVE_DRAFTS_PER_USER} draf artikel aktif. Silakan gunakan update_draft_article untuk memperbarui draf yang ada atau ajukan kurasi melalui dasbor.`
                  },
                  true
                )
              }

              const cleanTitle = stripHtml(args.title)
              const cleanContent = sanitizeMcpHtml(args.content)
              const plainContentText = stripHtml(cleanContent)

              if (cleanTitle.length < 5) {
                return formatFriendlyToolResult(
                  {
                    success: false,
                    message: 'Judul artikel setelah pembersihan tag HTML minimal harus 5 karakter.'
                  },
                  true
                )
              }

              if (plainContentText.length < 30) {
                return formatFriendlyToolResult(
                  {
                    success: false,
                    message: 'Isi naskah artikel terlalu pendek atau kosong setelah sanitasi HTML.'
                  },
                  true
                )
              }

              // Verifikasi gambar eksternal yang disematkan melalui HTML (anti-link fiktif, wajib alt & <figure><figcaption> berlisensi)
              const extImgCheck = await verifyExternalImagesForMcp(cleanContent)
              if (!extImgCheck.ok) {
                return formatFriendlyToolResult(
                  {
                    success: false,
                    message: extImgCheck.message
                  },
                  true
                )
              }

              // Guardrail batas maksimal 2 tautan eksternal rujukan teks (tidak termasuk tautan kredit/lisensi gambar dalam <figcaption>)
              const extLinksInfo = analyzeExternalBodyLinks(cleanContent)
              if (extLinksInfo.count > MAX_EXTERNAL_BODY_LINKS) {
                return formatFriendlyToolResult(
                  {
                    success: false,
                    message: `Artikel mengandung ${extLinksInfo.count} tautan eksternal pada badan teks (di luar deskripsi/lisensi gambar). Batas maksimal adalah ${MAX_EXTERNAL_BODY_LINKS} tautan eksternal agar kredibilitas dan orisinalitas artikel tetap terjaga. Pangkas hingga maksimal ${MAX_EXTERNAL_BODY_LINKS} rujukan paling otoritatif (.go.id / .ac.id / jurnal resmi). Tautan kredit/lisensi gambar wajib diletakkan di dalam <figcaption> dan tidak dihitung dalam batas ini.`
                  },
                  true
                )
              }

              const featuredImgCheck = await verifyAndNormalizeArticleFeaturedImage(
                dbMedia,
                args.featured_image,
                activeSession.user.userId,
                activeSession.publicOrigin
              )
              if (!featuredImgCheck.ok) {
                return formatFriendlyToolResult(
                  {
                    success: false,
                    message: featuredImgCheck.message
                  },
                  true
                )
              }
              const verifiedFeaturedImage = featuredImgCheck.normalizedUrl

              const cleanExcerpt = args.excerpt ? stripHtml(args.excerpt) : null
              const cleanMetaTitle = args.meta_title ? stripHtml(args.meta_title) : null
              const cleanMetaDesc = args.meta_description ? stripHtml(args.meta_description) : null
              const cleanFocusKw = args.focus_keyword ? stripHtml(args.focus_keyword) : null
              const cleanSecondaryKws = normalizeSecondaryKeywords(args.secondary_keywords, stripHtml)
              if (cleanSecondaryKws.length > MAX_SECONDARY_KEYWORDS) {
                return formatFriendlyToolResult(
                  {
                    success: false,
                    message: `Maksimal ${MAX_SECONDARY_KEYWORDS} kata kunci turunan (secondary_keywords) per artikel. Silakan pilih maksimal ${MAX_SECONDARY_KEYWORDS} kata kunci yang paling relevan.`
                  },
                  true
                )
              }
              const cleanFeaturedAlt = args.featured_image_alt ? stripHtml(args.featured_image_alt) : null
              const cleanFeaturedCaption = args.featured_image_caption
                ? stripHtml(args.featured_image_caption)
                : null

              // Validasi kategori jika diisi (mendukung ID, slug, maupun nama kategori)
              let resolvedCategoryId: string | null = null
              let categoryName: string | null = null
              let categorySlug: string | null = null
              if (args.category_id && args.category_id.trim()) {
                const rawCat = args.category_id.trim()
                const catCheck = await dbPosts
                  .prepare(
                    `SELECT id, name, slug, type FROM categories
                     WHERE (id = ? OR LOWER(slug) = LOWER(?) OR LOWER(name) = LOWER(?))
                       AND (type = 'article' OR type IS NULL)
                     LIMIT 1`
                  )
                  .bind(rawCat, rawCat, rawCat)
                  .first<{ id: string; name: string; slug: string; type: string }>()
                if (!catCheck) {
                  return formatFriendlyToolResult(
                    {
                      success: false,
                      message:
                        'Kategori yang dipilih tidak ditemukan atau bukan kategori artikel. Gunakan list_article_categories_and_tags untuk melihat daftar kategori yang sah.'
                    },
                    true
                  )
                }
                resolvedCategoryId = catCheck.id
                categoryName = catCheck.name
                categorySlug = catCheck.slug
              }

              // Pastikan slug unik dalam 1 kueri B-Tree range D1 (menghindari batas 50-byte SQLITE_MAX_LIKE_PATTERN_LENGTH pada D1)
              const baseSlug = generateCleanSlug(args.slug || cleanTitle)
              const existingSlugsRes = await dbPosts
                .prepare('SELECT slug FROM posts WHERE slug = ? OR (slug >= ? AND slug < ?) LIMIT 50')
                .bind(baseSlug, `${baseSlug}-`, `${baseSlug}.`)
                .all<{ slug: string }>()
              const takenSlugs = new Set((existingSlugsRes.results || []).map((r) => r.slug))

              let finalSlug = baseSlug
              let attempt = 1
              while (takenSlugs.has(finalSlug) && attempt <= 30) {
                attempt++
                finalSlug = `${baseSlug}-${attempt}`
              }
              if (takenSlugs.has(finalSlug)) {
                finalSlug = `${baseSlug}-${crypto.randomUUID().slice(0, 6)}`
              }

              // Kalkulasi otomatis skor SEO & GEO menggunakan mesin terpusat
              const analysis = analyzeArticleSeoGeo({
                title: cleanTitle,
                content: cleanContent,
                focus_keyword: cleanFocusKw || '',
                meta_title: cleanMetaTitle || '',
                meta_description: cleanMetaDesc || cleanExcerpt || '',
                target_words: activeSession.user.targetMinWords,
                featured_image: verifiedFeaturedImage,
                featured_image_alt: cleanFeaturedAlt,
                secondary_keywords: cleanSecondaryKws,
                has_original_angle: args.has_original_angle,
                is_comprehensive: args.is_comprehensive
              })

              const postId = crypto.randomUUID()
              const rawTagList: string[] = [
                ...(args.tag_ids || []),
                ...(Array.isArray(args.tags)
                  ? args.tags
                  : typeof args.tags === 'string'
                  ? args.tags.split(',')
                  : [])
              ]
                .map((t) => String(t).trim())
                .filter(Boolean)
              const uniqueTags = Array.from(new Set(rawTagList)).slice(0, 30)

              // GUARDRAIL MUTLAK: status selalu dikunci ke 'draft'
              // Dilengkapi retry otomatis jika terjadi tabrakan UNIQUE constraint slug pada milidetik yang sama
              let savedWithSlug = false
              for (let insertTry = 0; insertTry < 4; insertTry++) {
                const candidateSlug =
                  insertTry === 0
                    ? finalSlug
                    : `${baseSlug}-${crypto.randomUUID().slice(0, 6)}`

                const stmts: D1PreparedStatement[] = [
                  dbPosts
                    .prepare(
                      `INSERT INTO posts (
                        id, slug, title, excerpt, content, featured_image, featured_image_alt, featured_image_caption,
                        meta_title, meta_description, focus_keyword, secondary_keywords,
                        seo_score, geo_score, geo_original_angle, geo_comprehensive, word_count, reading_time_minutes,
                        author_id, author_name, author_avatar_url, category_id, category_name, category_slug,
                        status, published_at, version
                      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', NULL, 1)`
                    )
                    .bind(
                      postId,
                      candidateSlug,
                      cleanTitle,
                      cleanExcerpt || cleanMetaDesc,
                      cleanContent,
                      verifiedFeaturedImage,
                      cleanFeaturedAlt,
                      cleanFeaturedCaption,
                      cleanMetaTitle,
                      cleanMetaDesc,
                      cleanFocusKw,
                      cleanSecondaryKws.length > 0 ? JSON.stringify(cleanSecondaryKws) : null,
                      analysis.seo.score,
                      analysis.geo.score,
                      args.has_original_angle ? 1 : 0,
                      args.is_comprehensive ? 1 : 0,
                      analysis.seo.wordCount,
                      analysis.seo.readingTime,
                      activeSession.user.userId,
                      activeSession.user.name,
                      activeSession.user.avatarUrl,
                      resolvedCategoryId,
                      categoryName,
                      categorySlug
                    )
                ]

                for (const tagIdentifier of uniqueTags) {
                  stmts.push(
                    dbPosts
                      .prepare(
                        `INSERT OR IGNORE INTO post_tags (post_id, tag_id)
                         SELECT ?, id FROM tags
                         WHERE id = ? OR LOWER(slug) = LOWER(?) OR LOWER(name) = LOWER(?)
                         LIMIT 1`
                      )
                      .bind(postId, tagIdentifier, tagIdentifier, tagIdentifier)
                  )
                }

                try {
                  await dbPosts.batch(stmts)
                  finalSlug = candidateSlug
                  savedWithSlug = true
                  break
                } catch (batchErr: any) {
                  const errMsg = String(
                    batchErr?.message || batchErr?.cause?.message || batchErr || ''
                  ).toLowerCase()
                  if (
                    errMsg.includes('unique') ||
                    errMsg.includes('constraint') ||
                    errMsg.includes('slug')
                  ) {
                    continue
                  }
                  throw batchErr
                }
              }

              if (!savedWithSlug) {
                throw new Error('Slug collision retry exhausted')
              }

              return formatFriendlyToolResult({
                success: true,
                message: 'Draf artikel berhasil disimpan ke dalam sistem.',
                data: {
                  post_id: postId,
                  title: cleanTitle,
                  slug: finalSlug,
                  status: 'draft',
                  author_id: activeSession.user.userId,
                  word_count: analysis.seo.wordCount,
                  reading_time_minutes: analysis.seo.readingTime,
                  seo_score: analysis.seo.score,
                  geo_score: analysis.geo.score,
                  is_club_85_achieved: analysis.is_club_85_achieved,
                  summary_verdict: analysis.summary_verdict,
                  actionable_recommendations: analysis.actionable_recommendations
                }
              })
            } catch {
              return formatFriendlyToolResult(
                {
                  success: false,
                  message: 'Terjadi kendala saat menyimpan draf artikel. Pastikan seluruh parameter telah sesuai format.'
                },
                true
              )
            }
          }
        )

        // Tool: Perbarui Draf Artikel & Draf Pembaruan Pasca-Terbit Milik Sendiri
        server.registerTool(
          'update_draft_article',
          {
            title: 'Perbarui Draf Artikel & Draf Pembaruan Pasca-Terbit',
            description:
              'Memperbarui draf artikel ("draft" / "revision") maupun membuat/memperbarui draf pembaruan pasca-terbit (Staged Revision) untuk artikel yang sudah tayang ("published") milik akun penulis ini secara zero-downtime. Mendukung pembaruan penuh (content), pembaruan parsial terarah (find_text/replace_text, replacements, append_content, prepend_content) tanpa harus menulis ulang seluruh naskah panjang, serta pengubahan metadata (judul, slug, kategori, tag, gambar sampul, SEO/GEO, writer_summary). Artikel yang sedang berada di meja kurasi Editor ("pending_review") terkunci dan tidak dapat diubah.',
            inputSchema: z.object({
              post_id: z.string().optional().describe('ID atau slug artikel yang akan diperbarui'),
              id: z.string().optional().describe('Alias untuk post_id'),
              target_slug: z.string().optional().describe('Slug artikel yang akan diperbarui (alternatif dari post_id)'),
              title: z.string().trim().min(5).max(255).optional().describe('Judul artikel (H1) baru (opsional)'),
              slug: z.string().trim().max(200).optional().describe('Slug URL baru untuk artikel (opsional)'),
              content: z.string().min(50).max(100000).optional().describe('Konten artikel lengkap dalam format HTML jika ingin mengganti keseluruhan naskah (opsional)'),
              find_text: z.string().optional().describe('Potongan teks atau HTML spesifik pada naskah lama yang ingin diganti (gunakan bersama replace_text untuk edit parsial)'),
              replace_text: z.string().optional().describe('Potongan teks atau HTML pengganti untuk find_text'),
              replacements: z
                .array(
                  z.object({
                    find: z.string().min(1).describe('Teks/HTML lama yang dicari'),
                    replace: z.string().describe('Teks/HTML baru pengganti')
                  })
                )
                .max(30)
                .optional()
                .describe('Daftar pasangan {find, replace} untuk menyunting beberapa bagian naskah sekaligus tanpa mengirim ulang seluruh artikel'),
              append_content: z.string().max(50000).optional().describe('Potongan HTML yang akan ditambahkan di bagian akhir naskah yang sudah ada'),
              prepend_content: z.string().max(50000).optional().describe('Potongan HTML yang akan disisipkan di bagian awal naskah yang sudah ada'),
              excerpt: z.string().max(500).optional().nullable().describe('Ringkasan naskah artikel'),
              category_id: z.string().max(100).optional().nullable().describe('ID, slug, atau nama kategori artikel yang valid'),
              tag_ids: z.array(z.string().max(100)).max(30).optional().describe('Daftar ID, slug, atau nama tag artikel'),
              tags: z
                .union([z.string().max(500), z.array(z.string().max(100)).max(30)])
                .optional()
                .describe('Alternatif daftar tag artikel (array atau string dipisahkan koma)'),
              featured_image: z.string().max(500).optional().nullable().describe('URL gambar sampul artikel resmi'),
              featured_image_alt: z.string().max(255).optional().nullable(),
              featured_image_caption: z.string().max(255).optional().nullable(),
              meta_title: z.string().max(70).optional().nullable(),
              meta_description: z.string().max(160).optional().nullable(),
              focus_keyword: z.string().max(100).optional().nullable(),
              secondary_keywords: z
                .array(z.string().max(100))
                .max(
                  MAX_SECONDARY_KEYWORDS,
                  `Maksimal ${MAX_SECONDARY_KEYWORDS} secondary_keywords (kata kunci turunan) per artikel.`
                )
                .optional()
                .describe(`Daftar kata kunci turunan / LSI (maksimal ${MAX_SECONDARY_KEYWORDS} kata kunci)`),
              has_original_angle: z.boolean().optional(),
              is_comprehensive: z.boolean().optional(),
              writer_summary: z
                .string()
                .max(1000)
                .optional()
                .nullable()
                .describe('Ringkasan perubahan yang dilakukan pada draf pembaruan pasca-terbit (maks 1000 karakter, membantu Editor memahami perbaikan saat kurasi)'),
              token: z
                .string()
                .optional()
                .describe('Token autentikasi MCP Asisten Guru Anda (ag_writer_...) jika belum ada di header')
            })
          },
          async (args) => {
            const lookupKey = (args.post_id || args.id || args.target_slug || '').trim()
            if (!lookupKey) {
              return formatFriendlyToolResult(
                {
                  success: false,
                  message: 'Parameter post_id (atau id / target_slug) wajib disertakan untuk memperbarui artikel.'
                },
                true
              )
            }

            const activeSession = await resolveActiveSession(args.token)
            if (!activeSession) {
              return formatFriendlyToolResult(
                {
                  success: false,
                  message:
                    'Akses ditolak: Memperbarui artikel memerlukan token MCP akun Asisten Guru Anda. Silakan hubungkan akun Anda atau sertakan token akun Anda (ag_writer_...).'
                },
                true
              )
            }
            if (!activeSession.effective.canWriteArticles || activeSession.user.userId === 'super_admin') {
              return formatFriendlyToolResult(
                {
                  success: false,
                  message: 'Akses ditolak. Token Anda tidak memiliki izin untuk memperbarui artikel.'
                },
                true
              )
            }

            try {
              const dbPosts = env.DB_POSTS || env.DB
              const dbMedia = env.DB_MEDIA || env.DB
              const existing = await findPostForMcpByIdOrSlug(
                dbPosts,
                lookupKey,
                activeSession.user.userId
              )

              if (!existing) {
                return formatFriendlyToolResult(
                  {
                    success: false,
                    message: 'Artikel tidak ditemukan. Gunakan get_my_article_drafts untuk melihat daftar ID/slug artikel Anda.'
                  },
                  true
                )
              }

              const targetId = String(existing.id)

              // Anti-IDOR (Rule #3): Wajib milik user sendiri
              if (existing.author_id !== activeSession.user.userId) {
                return formatFriendlyToolResult(
                  {
                    success: false,
                    message: 'Akses ditolak. Anda hanya diizinkan memperbarui artikel milik akun Anda sendiri.'
                  },
                  true
                )
              }

              // Kunci Meja Kurasi Pra-Terbit: Artikel 'pending_review' tidak boleh diubah
              if (existing.status === 'pending_review') {
                return formatFriendlyToolResult(
                  {
                    success: false,
                    message:
                      'Artikel ini sedang berada dalam antrean kurasi Editor ("pending_review") sehingga terkunci dari penyuntingan melalui MCP.'
                  },
                  true
                )
              }

              if (
                existing.status !== 'draft' &&
                existing.status !== 'revision' &&
                existing.status !== 'published'
              ) {
                return formatFriendlyToolResult(
                  {
                    success: false,
                    message: `Artikel ini sedang berstatus "${existing.status}" dan tidak dapat diubah melalui MCP.`
                  },
                  true
                )
              }

              const isPostPublishRevision = existing.status === 'published'
              let activeRev: any | null = null

              if (isPostPublishRevision) {
                activeRev = await getActivePostRevisionForMcp(dbPosts, targetId)
                // Kunci Meja Kurasi Pasca-Terbit: Jika draf pembaruan sedang ditinjau Editor ('pending_review'), tolak perubahan
                if (activeRev && activeRev.status === 'pending_review') {
                  return formatFriendlyToolResult(
                    {
                      success: false,
                      message:
                        'Usulan pembaruan untuk artikel terbit ini sedang berada dalam antrean kurasi Redaksi ("pending_review") sehingga terkunci. Jika ingin menyunting kembali via MCP, silakan tarik pengajuan pembaruan terlebih dahulu melalui dasbor penulis.'
                    },
                    true
                  )
                }

                // Cek kuota draf pembaruan aktif milik penulis saat membuat baris post_revisions baru
                if (!activeRev) {
                  const revDraftCount = await dbPosts
                    .prepare(
                      `SELECT COUNT(*) as total
                       FROM post_revisions pr
                       JOIN posts p ON p.id = pr.post_id
                       WHERE p.author_id = ? AND pr.status = 'draft' AND pr.initiated_by = 'writer'`
                    )
                    .bind(activeSession.user.userId)
                    .first<{ total: number }>()
                    .catch(() => ({ total: 0 }))

                  if ((revDraftCount?.total || 0) >= MAX_ACTIVE_DRAFTS_PER_USER) {
                    return formatFriendlyToolResult(
                      {
                        success: false,
                        message: `Anda telah mencapai batas maksimal ${MAX_ACTIVE_DRAFTS_PER_USER} draf pembaruan artikel aktif. Silakan ajukan kurasi atau batalkan draf pembaruan yang tidak terpakai melalui dasbor.`
                      },
                      true
                    )
                  }
                }
              }

              // Baseline diambil dari activeRev (jika sedang menyunting draf pembaruan pasca-terbit) atau dari existing post
              const baseline = isPostPublishRevision && activeRev ? activeRev : existing
              const baseContent = String(baseline.content || '')

              let workingContent = args.content !== undefined ? args.content : baseContent

              if (args.find_text !== undefined && args.find_text.length > 0 && args.replace_text !== undefined) {
                if (!workingContent.includes(args.find_text)) {
                  return formatFriendlyToolResult(
                    {
                      success: false,
                      message:
                        'Teks atau elemen yang dicari (find_text) tidak ditemukan di dalam naskah kerja saat ini. Panggil get_draft_article_detail terlebih dahulu untuk memastikan teks yang ingin diganti sesuai dengan isi naskah.'
                    },
                    true
                  )
                }
                workingContent = workingContent.split(args.find_text).join(args.replace_text)
              }

              if (args.replacements && args.replacements.length > 0) {
                for (const item of args.replacements) {
                  if (!workingContent.includes(item.find)) {
                    return formatFriendlyToolResult(
                      {
                        success: false,
                        message: `Bagian teks "${item.find.slice(0, 80)}" tidak ditemukan di dalam naskah kerja saat ini. Panggil get_draft_article_detail terlebih dahulu untuk melihat isi persis naskah.`
                      },
                      true
                    )
                  }
                  workingContent = workingContent.split(item.find).join(item.replace)
                }
              }

              if (args.prepend_content) {
                workingContent = `${args.prepend_content}\n${workingContent}`
              }

              if (args.append_content) {
                workingContent = `${workingContent}\n${args.append_content}`
              }

              if (/data:\s*(?:image|text|application)\//i.test(workingContent)) {
                return formatFriendlyToolResult(
                  {
                    success: false,
                    message:
                      'Konten mengandung data Base64/inline URI (data:image/). Harap unggah gambar menggunakan upload_article_media.'
                  },
                  true
                )
              }

              const contentWasModified =
                args.content !== undefined ||
                args.find_text !== undefined ||
                (args.replacements && args.replacements.length > 0) ||
                args.prepend_content !== undefined ||
                args.append_content !== undefined

              const cleanTitle = args.title !== undefined ? stripHtml(args.title) : (baseline.title || existing.title || '')
              const cleanContent = contentWasModified
                ? sanitizeMcpHtml(workingContent)
                : baseContent
              const plainContentText = stripHtml(cleanContent)

              if (cleanTitle.length < 5) {
                return formatFriendlyToolResult(
                  {
                    success: false,
                    message: 'Judul artikel setelah pembersihan tag HTML minimal harus 5 karakter.'
                  },
                  true
                )
              }

              if (plainContentText.length < 30) {
                return formatFriendlyToolResult(
                  {
                    success: false,
                    message: 'Isi naskah artikel terlalu pendek atau kosong setelah sanitasi HTML.'
                  },
                  true
                )
              }

              if (contentWasModified) {
                const combinedBaselineHtml = activeRev
                  ? `${existing.content || ''}\n${activeRev.content || ''}`
                  : existing.content
                const extImgCheck = await verifyExternalImagesForMcp(cleanContent, combinedBaselineHtml)
                if (!extImgCheck.ok) {
                  return formatFriendlyToolResult(
                    {
                      success: false,
                      message: extImgCheck.message
                    },
                    true
                  )
                }

                const extLinksInfo = analyzeExternalBodyLinks(cleanContent)
                if (extLinksInfo.count > MAX_EXTERNAL_BODY_LINKS) {
                  return formatFriendlyToolResult(
                    {
                      success: false,
                      message: `Artikel mengandung ${extLinksInfo.count} tautan eksternal pada badan teks (di luar deskripsi/lisensi gambar). Batas maksimal adalah ${MAX_EXTERNAL_BODY_LINKS} tautan eksternal agar kredibilitas dan orisinalitas artikel tetap terjaga. Pangkas hingga maksimal ${MAX_EXTERNAL_BODY_LINKS} rujukan paling otoritatif (.go.id / .ac.id / jurnal resmi). Tautan kredit/lisensi gambar wajib diletakkan di dalam <figcaption> dan tidak dihitung dalam batas ini.`
                    },
                    true
                  )
                }
              }

              // Resolusi slug baru jika diminta diubah
              const currentBaselineSlug = String(baseline.slug || existing.slug)
              let finalSlug = currentBaselineSlug
              if (args.slug !== undefined && args.slug.trim() && args.slug.trim() !== currentBaselineSlug) {
                const requestedSlug = generateCleanSlug(args.slug.trim())
                if (requestedSlug !== currentBaselineSlug) {
                  const slugClash = await dbPosts
                    .prepare('SELECT id FROM posts WHERE slug = ? AND id != ? LIMIT 1')
                    .bind(requestedSlug, targetId)
                    .first<{ id: string }>()
                  if (slugClash) {
                    if (isPostPublishRevision) {
                      return formatFriendlyToolResult(
                        {
                          success: false,
                          message:
                            'Slug URL yang diusulkan sudah digunakan oleh artikel lain. Gunakan slug yang unik atau pertahankan slug artikel terbit saat ini agar indeks SEO tetap terjaga.'
                        },
                        true
                      )
                    }
                    finalSlug = `${requestedSlug}-${crypto.randomUUID().slice(0, 6)}`
                  } else {
                    finalSlug = requestedSlug
                  }
                }
              }

              let verifiedFeaturedImage: string | null = baseline.featured_image ?? existing.featured_image ?? null
              if (args.featured_image !== undefined) {
                if (args.featured_image && args.featured_image.trim()) {
                  const featuredImgCheck = await verifyAndNormalizeArticleFeaturedImage(
                    dbMedia,
                    args.featured_image,
                    activeSession.user.userId,
                    activeSession.publicOrigin
                  )
                  if (!featuredImgCheck.ok) {
                    return formatFriendlyToolResult(
                      {
                        success: false,
                        message: featuredImgCheck.message
                      },
                      true
                    )
                  }
                  verifiedFeaturedImage = featuredImgCheck.normalizedUrl
                } else {
                  verifiedFeaturedImage = null
                }
              }

              const cleanExcerpt = args.excerpt !== undefined
                ? (args.excerpt ? stripHtml(args.excerpt) : null)
                : (baseline.excerpt ?? null)

              const cleanMetaTitle = args.meta_title !== undefined
                ? (args.meta_title ? stripHtml(args.meta_title) : null)
                : (baseline.meta_title ?? null)

              const cleanMetaDesc = args.meta_description !== undefined
                ? (args.meta_description ? stripHtml(args.meta_description) : null)
                : (baseline.meta_description ?? null)

              const cleanFocusKw = args.focus_keyword !== undefined
                ? (args.focus_keyword ? stripHtml(args.focus_keyword) : null)
                : (baseline.focus_keyword ?? null)

              let cleanSecondaryKws: string[] = []
              if (args.secondary_keywords !== undefined) {
                cleanSecondaryKws = normalizeSecondaryKeywords(args.secondary_keywords, stripHtml)
                if (cleanSecondaryKws.length > MAX_SECONDARY_KEYWORDS) {
                  return formatFriendlyToolResult(
                    {
                      success: false,
                      message: `Maksimal ${MAX_SECONDARY_KEYWORDS} kata kunci turunan (secondary_keywords) per artikel. Silakan pilih maksimal ${MAX_SECONDARY_KEYWORDS} kata kunci yang paling relevan.`
                    },
                    true
                  )
                }
              } else if (baseline.secondary_keywords) {
                try {
                  const parsed = typeof baseline.secondary_keywords === 'string'
                    ? JSON.parse(baseline.secondary_keywords)
                    : baseline.secondary_keywords
                  cleanSecondaryKws = normalizeSecondaryKeywords(
                    Array.isArray(parsed) ? parsed : [],
                    stripHtml
                  ).slice(0, MAX_SECONDARY_KEYWORDS)
                } catch {
                  cleanSecondaryKws = []
                }
              }

              const cleanFeaturedAlt = args.featured_image_alt !== undefined
                ? (args.featured_image_alt ? stripHtml(args.featured_image_alt) : null)
                : (baseline.featured_image_alt ?? null)

              const cleanFeaturedCaption = args.featured_image_caption !== undefined
                ? (args.featured_image_caption ? stripHtml(args.featured_image_caption) : null)
                : (baseline.featured_image_caption ?? null)

              let categoryId: string | null = baseline.category_id ?? null
              let categoryName: string | null = existing.category_name
              let categorySlug: string | null = existing.category_slug

              if (args.category_id !== undefined) {
                if (args.category_id && args.category_id.trim()) {
                  const rawCat = args.category_id.trim()
                  const catCheck = await dbPosts
                    .prepare(
                      `SELECT id, name, slug, type FROM categories
                       WHERE (id = ? OR LOWER(slug) = LOWER(?) OR LOWER(name) = LOWER(?))
                         AND (type = 'article' OR type IS NULL)
                       LIMIT 1`
                    )
                    .bind(rawCat, rawCat, rawCat)
                    .first<{ id: string; name: string; slug: string; type: string }>()
                  if (!catCheck) {
                    return formatFriendlyToolResult(
                      {
                        success: false,
                        message: 'Kategori yang dipilih tidak valid untuk artikel. Gunakan list_article_categories_and_tags untuk melihat kategori yang sah.'
                      },
                      true
                    )
                  }
                  categoryId = catCheck.id
                  categoryName = catCheck.name
                  categorySlug = catCheck.slug
                } else {
                  categoryId = null
                  categoryName = null
                  categorySlug = null
                }
              }

              const hasOriginalAngle = args.has_original_angle !== undefined
                ? Boolean(args.has_original_angle)
                : Boolean(baseline.geo_original_angle)

              const isComprehensive = args.is_comprehensive !== undefined
                ? Boolean(args.is_comprehensive)
                : Boolean(baseline.geo_comprehensive)

              const analysis = analyzeArticleSeoGeo({
                title: cleanTitle,
                content: cleanContent,
                focus_keyword: cleanFocusKw || '',
                meta_title: cleanMetaTitle || '',
                meta_description: cleanMetaDesc || cleanExcerpt || '',
                target_words: activeSession.user.targetMinWords,
                featured_image: verifiedFeaturedImage,
                featured_image_alt: cleanFeaturedAlt,
                secondary_keywords: cleanSecondaryKws,
                has_original_angle: hasOriginalAngle,
                is_comprehensive: isComprehensive
              })

              // =========================================================================
              // CABANG 1: ZERO-DOWNTIME STAGED REVISION (UNTUK ARTIKEL SUDAH TERBIT)
              // =========================================================================
              if (isPostPublishRevision) {
                let resolvedRevTagIds: string[] = []
                if (args.tag_ids !== undefined || args.tags !== undefined) {
                  const rawTagList: string[] = [
                    ...(args.tag_ids || []),
                    ...(Array.isArray(args.tags)
                      ? args.tags
                      : typeof args.tags === 'string'
                      ? args.tags.split(',')
                      : [])
                  ]
                    .map((t) => String(t).trim())
                    .filter(Boolean)
                  const uniqueTagInputs = Array.from(new Set(rawTagList)).slice(0, 30)
                  if (uniqueTagInputs.length > 0) {
                    const tagLookups = await dbPosts.batch(
                      uniqueTagInputs.map((tagIdentifier) =>
                        dbPosts
                          .prepare(
                            `SELECT id FROM tags
                             WHERE id = ? OR LOWER(slug) = LOWER(?) OR LOWER(name) = LOWER(?)
                             LIMIT 1`
                          )
                          .bind(tagIdentifier, tagIdentifier, tagIdentifier)
                      )
                    )
                    for (const res of tagLookups) {
                      const firstTag = (res.results || [])[0] as { id?: string } | undefined
                      if (firstTag?.id && !resolvedRevTagIds.includes(firstTag.id)) {
                        resolvedRevTagIds.push(firstTag.id)
                      }
                    }
                  }
                } else if (activeRev && activeRev.tag_ids) {
                  try {
                    const parsed = typeof activeRev.tag_ids === 'string'
                      ? JSON.parse(activeRev.tag_ids)
                      : activeRev.tag_ids
                    if (Array.isArray(parsed)) {
                      resolvedRevTagIds = parsed.filter((x: any) => typeof x === 'string' && x.trim().length > 0)
                    }
                  } catch {
                    resolvedRevTagIds = []
                  }
                } else {
                  const liveTagsRes = await dbPosts
                    .prepare('SELECT tag_id FROM post_tags WHERE post_id = ?')
                    .bind(targetId)
                    .all<{ tag_id: string }>()
                  resolvedRevTagIds = (liveTagsRes.results || [])
                    .map((t) => t.tag_id)
                    .filter(Boolean)
                }

                // Anti-Bypass: Tugas pembaruan dari Redaksi ('revision_requested' / initiated_by = 'editor')
                // wajib tetap berstatus 'revision_requested' agar tidak hilang dari pantauan Editor.
                const isEditorialTask = Boolean(
                  activeRev &&
                    (activeRev.status === 'revision_requested' ||
                      activeRev.initiated_by === 'editor' ||
                      Boolean(activeRev.requested_by))
                )
                const targetRevStatus = isEditorialTask ? 'revision_requested' : 'draft'

                const finalWriterSummary =
                  args.writer_summary !== undefined
                    ? args.writer_summary
                      ? stripHtml(args.writer_summary).slice(0, 1000)
                      : null
                    : (activeRev?.writer_summary || null)

                const secondaryKwJson = cleanSecondaryKws.length > 0 ? JSON.stringify(cleanSecondaryKws) : null
                const tagIdsJson = JSON.stringify(resolvedRevTagIds)

                let finalRevisionId = activeRev ? String(activeRev.id) : crypto.randomUUID()
                let nextRevVersion = 1

                if (activeRev) {
                  const currentRevVersion = Number(activeRev.version) || 1
                  nextRevVersion = currentRevVersion + 1
                  const updRes = await dbPosts
                    .prepare(
                      `UPDATE post_revisions SET
                        title = ?, slug = ?, excerpt = ?, content = ?,
                        featured_image = ?, featured_image_alt = ?, featured_image_caption = ?,
                        meta_title = ?, meta_description = ?, focus_keyword = ?, secondary_keywords = ?,
                        seo_score = ?, geo_score = ?, geo_original_angle = ?, geo_comprehensive = ?,
                        word_count = ?, reading_time_minutes = ?, category_id = ?, tag_ids = ?,
                        status = ?, writer_summary = ?,
                        updated_at = CURRENT_TIMESTAMP, version = COALESCE(version, 1) + 1
                       WHERE id = ? AND version = ? AND status IN ('draft', 'revision_requested')`
                    )
                    .bind(
                      cleanTitle,
                      finalSlug,
                      cleanExcerpt || cleanMetaDesc,
                      cleanContent,
                      verifiedFeaturedImage,
                      cleanFeaturedAlt,
                      cleanFeaturedCaption,
                      cleanMetaTitle,
                      cleanMetaDesc,
                      cleanFocusKw,
                      secondaryKwJson,
                      analysis.seo.score,
                      analysis.geo.score,
                      hasOriginalAngle ? 1 : 0,
                      isComprehensive ? 1 : 0,
                      analysis.seo.wordCount,
                      analysis.seo.readingTime,
                      categoryId,
                      tagIdsJson,
                      targetRevStatus,
                      finalWriterSummary,
                      finalRevisionId,
                      currentRevVersion
                    )
                    .run()

                  if (!updRes.meta?.changes) {
                    return formatFriendlyToolResult(
                      {
                        success: false,
                        message:
                          'Gagal menyimpan draf pembaruan karena status atau versi revisi baru saja berubah di sesi lain. Panggil get_draft_article_detail kembali.'
                      },
                      true
                    )
                  }
                } else {
                  await dbPosts
                    .prepare(
                      `INSERT INTO post_revisions (
                        id, post_id, title, slug, excerpt, content,
                        featured_image, featured_image_alt, featured_image_caption,
                        meta_title, meta_description, focus_keyword, secondary_keywords,
                        seo_score, geo_score, geo_original_angle, geo_comprehensive,
                        word_count, reading_time_minutes, category_id, tag_ids,
                        status, initiated_by, writer_summary, editor_notes,
                        base_version, version
                      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', 'writer', ?, NULL, ?, 1)`
                    )
                    .bind(
                      finalRevisionId,
                      targetId,
                      cleanTitle,
                      finalSlug,
                      cleanExcerpt || cleanMetaDesc,
                      cleanContent,
                      verifiedFeaturedImage,
                      cleanFeaturedAlt,
                      cleanFeaturedCaption,
                      cleanMetaTitle,
                      cleanMetaDesc,
                      cleanFocusKw,
                      secondaryKwJson,
                      analysis.seo.score,
                      analysis.geo.score,
                      hasOriginalAngle ? 1 : 0,
                      isComprehensive ? 1 : 0,
                      analysis.seo.wordCount,
                      analysis.seo.readingTime,
                      categoryId,
                      tagIdsJson,
                      finalWriterSummary,
                      Number(existing.version) || 1
                    )
                    .run()
                }

                return formatFriendlyToolResult({
                  success: true,
                  message: activeRev
                    ? 'Draf pembaruan pasca-terbit (Staged Revision) berhasil diperbarui. Artikel yang sedang tayang di publik tetap aman dan tidak terganggu. Silakan tinjau dan klik "Ajukan Pembaruan" di dasbor penulis ketika sudah siap dikurasi Redaksi.'
                    : 'Draf pembaruan pasca-terbit (Staged Revision) baru berhasil dibuat. Artikel yang sedang tayang di publik tetap aman dan tidak terganggu. Silakan tinjau dan klik "Ajukan Pembaruan" di dasbor penulis ketika sudah siap dikurasi Redaksi.',
                  data: {
                    post_id: targetId,
                    id: targetId,
                    revision_id: finalRevisionId,
                    edit_mode: 'post_publish_revision',
                    slug: finalSlug,
                    live_slug: existing.slug,
                    title: cleanTitle,
                    post_status: 'published',
                    revision_status: targetRevStatus,
                    writer_summary: finalWriterSummary,
                    editor_notes: activeRev?.editor_notes || null,
                    version: nextRevVersion,
                    seo_score: analysis.seo.score,
                    geo_score: analysis.geo.score,
                    word_count: analysis.seo.wordCount,
                    reading_time_minutes: analysis.seo.readingTime,
                    is_club_85_achieved: analysis.is_club_85_achieved,
                    summary_verdict: analysis.summary_verdict,
                    actionable_recommendations: analysis.actionable_recommendations
                  }
                })
              }

              // =========================================================================
              // CABANG 2: PENYUNTINGAN DRAF PRA-TERBIT ('draft' / 'revision')
              // =========================================================================
              // Pertahankan status 'revision' jika artikel memang sedang dalam status revisi pra-terbit dari Editor
              const preservedPrePublishStatus = existing.status === 'revision' ? 'revision' : 'draft'
              const stmts: D1PreparedStatement[] = []
              stmts.push(
                dbPosts
                  .prepare(
                    `UPDATE posts SET
                      slug = ?, title = ?, excerpt = ?, content = ?,
                      featured_image = ?, featured_image_alt = ?, featured_image_caption = ?,
                      meta_title = ?, meta_description = ?, focus_keyword = ?, secondary_keywords = ?,
                      seo_score = ?, geo_score = ?, geo_original_angle = ?, geo_comprehensive = ?,
                      word_count = ?, reading_time_minutes = ?,
                      category_id = ?, category_name = ?, category_slug = ?,
                      status = CASE WHEN status = 'revision' THEN 'revision' ELSE 'draft' END,
                      version = COALESCE(version, 1) + 1,
                      updated_at = CURRENT_TIMESTAMP
                     WHERE id = ? AND author_id = ? AND status IN ('draft', 'revision')`
                  )
                  .bind(
                    finalSlug,
                    cleanTitle,
                    cleanExcerpt || cleanMetaDesc,
                    cleanContent,
                    verifiedFeaturedImage,
                    cleanFeaturedAlt,
                    cleanFeaturedCaption,
                    cleanMetaTitle,
                    cleanMetaDesc,
                    cleanFocusKw,
                    cleanSecondaryKws.length > 0 ? JSON.stringify(cleanSecondaryKws) : null,
                    analysis.seo.score,
                    analysis.geo.score,
                    hasOriginalAngle ? 1 : 0,
                    isComprehensive ? 1 : 0,
                    analysis.seo.wordCount,
                    analysis.seo.readingTime,
                    categoryId,
                    categoryName,
                    categorySlug,
                    targetId,
                    activeSession.user.userId
                  )
              )

              if (args.tag_ids !== undefined || args.tags !== undefined) {
                const rawTagList: string[] = [
                  ...(args.tag_ids || []),
                  ...(Array.isArray(args.tags)
                    ? args.tags
                    : typeof args.tags === 'string'
                    ? args.tags.split(',')
                    : [])
                ]
                  .map((t) => String(t).trim())
                  .filter(Boolean)
                stmts.push(dbPosts.prepare('DELETE FROM post_tags WHERE post_id = ?').bind(targetId))
                for (const tagIdentifier of Array.from(new Set(rawTagList)).slice(0, 30)) {
                  stmts.push(
                    dbPosts
                      .prepare(
                        `INSERT OR IGNORE INTO post_tags (post_id, tag_id)
                         SELECT ?, id FROM tags
                         WHERE id = ? OR LOWER(slug) = LOWER(?) OR LOWER(name) = LOWER(?)
                         LIMIT 1`
                      )
                      .bind(targetId, tagIdentifier, tagIdentifier, tagIdentifier)
                  )
                }
              }

              const batchRes = await dbPosts.batch(stmts)
              if (!batchRes[0]?.meta?.changes) {
                return formatFriendlyToolResult(
                  {
                    success: false,
                    message:
                      'Gagal memperbarui artikel karena status artikel telah berubah atau sedang dalam proses kurasi.'
                  },
                  true
                )
              }

              return formatFriendlyToolResult({
                success: true,
                message:
                  preservedPrePublishStatus === 'revision'
                    ? 'Perbaikan artikel pra-terbit berhasil disimpan. Silakan ajukan kembali ke Redaksi melalui dasbor penulis.'
                    : 'Draf artikel berhasil diperbarui.',
                data: {
                  post_id: targetId,
                  id: targetId,
                  edit_mode: 'direct_draft',
                  slug: finalSlug,
                  title: cleanTitle,
                  status: preservedPrePublishStatus,
                  version: Number(existing.version || 1) + 1,
                  seo_score: analysis.seo.score,
                  geo_score: analysis.geo.score,
                  word_count: analysis.seo.wordCount,
                  reading_time_minutes: analysis.seo.readingTime,
                  is_club_85_achieved: analysis.is_club_85_achieved,
                  summary_verdict: analysis.summary_verdict,
                  actionable_recommendations: analysis.actionable_recommendations
                }
              })
            } catch {
              return formatFriendlyToolResult(
                {
                  success: false,
                  message: 'Terjadi kendala saat memperbarui artikel.'
                },
                true
              )
            }
          }
        )

        // Tool: Ambil Isi & Detail Draf Artikel / Draf Pembaruan Pasca-Terbit Lengkap
        server.registerTool(
          'get_draft_article_detail',
          {
            title: 'Lihat Detail & Isi Lengkap Artikel / Draf Pembaruan',
            description:
              'Mengambil isi naskah lengkap (HTML), judul, metadata SEO/GEO, kategori, tag, catatan kurasi/revisi Editor, dan status draf pembaruan pasca-terbit (post_revisions) dari sebuah artikel milik akun Anda berdasarkan ID maupun slug.',
            inputSchema: z.object({
              post_id: z.string().optional().describe('ID atau slug artikel yang ingin dibaca'),
              id: z.string().optional().describe('Alias untuk post_id'),
              slug: z.string().optional().describe('Slug artikel yang ingin dibaca (alternatif dari post_id)'),
              token: z
                .string()
                .optional()
                .describe('Token autentikasi MCP Asisten Guru Anda (ag_writer_...) jika belum ada di header')
            })
          },
          async ({ post_id, id, slug, token }) => {
            const lookupKey = (post_id || id || slug || '').trim()
            if (!lookupKey) {
              return formatFriendlyToolResult(
                {
                  success: false,
                  message: 'Parameter post_id, id, atau slug wajib diisi untuk melihat detail artikel.'
                },
                true
              )
            }
            const activeSession = await resolveActiveSession(token)
            if (!activeSession) {
              return formatFriendlyToolResult(
                {
                  success: false,
                  message:
                    'Akses ditolak: Membaca artikel memerlukan token MCP akun Asisten Guru Anda. Silakan hubungkan akun Anda atau sertakan token akun Anda (ag_writer_...).'
                },
                true
              )
            }
            if (!activeSession.effective.canWriteArticles || activeSession.user.userId === 'super_admin') {
              return formatFriendlyToolResult(
                {
                  success: false,
                  message: 'Akses ditolak: Akun Anda tidak memiliki izin untuk mengakses naskah artikel.'
                },
                true
              )
            }

            try {
              const dbPosts = env.DB_POSTS || env.DB
              const row = await findPostForMcpByIdOrSlug(
                dbPosts,
                lookupKey,
                activeSession.user.userId
              )

              if (!row) {
                return formatFriendlyToolResult(
                  {
                    success: false,
                    message: 'Artikel tidak ditemukan.'
                  },
                  true
                )
              }

              // Anti-IDOR (Rule #3)
              if (row.author_id !== activeSession.user.userId) {
                return formatFriendlyToolResult(
                  {
                    success: false,
                    message: 'Akses ditolak. Anda hanya diizinkan membaca artikel milik akun Anda sendiri.'
                  },
                  true
                )
              }

              const resolvedPostId = String(row.id)
              const isPublished = row.status === 'published'
              const activeRev = isPublished
                ? await getActivePostRevisionForMcp(dbPosts, resolvedPostId)
                : null

              const workingSource = isPublished && activeRev ? activeRev : row

              // Resolusi nama & slug kategori jika draf pembaruan pasca-terbit mengubah category_id
              let resolvedCategoryName: string | null = row.category_name
              let resolvedCategorySlug: string | null = row.category_slug
              if (isPublished && activeRev) {
                if (activeRev.category_id && activeRev.category_id !== row.category_id) {
                  const catRow = await dbPosts
                    .prepare('SELECT name, slug FROM categories WHERE id = ?')
                    .bind(activeRev.category_id)
                    .first<{ name: string; slug: string }>()
                  if (catRow) {
                    resolvedCategoryName = catRow.name
                    resolvedCategorySlug = catRow.slug
                  }
                } else if (!activeRev.category_id) {
                  resolvedCategoryName = null
                  resolvedCategorySlug = null
                }
              }

              // Ambil tag artikel (dari post_revisions.tag_ids jika ada revisi aktif, atau dari post_tags)
              let resolvedTags: Array<{ id: string; name: string; slug: string }> = []
              if (isPublished && activeRev && activeRev.tag_ids) {
                try {
                  const parsedTagIds = typeof activeRev.tag_ids === 'string'
                    ? JSON.parse(activeRev.tag_ids)
                    : activeRev.tag_ids
                  if (Array.isArray(parsedTagIds) && parsedTagIds.length > 0) {
                    const revTagRows = await dbPosts
                      .prepare(
                        'SELECT id, name, slug FROM tags WHERE id IN (SELECT value FROM json_each(?))'
                      )
                      .bind(JSON.stringify(parsedTagIds))
                      .all()
                    resolvedTags = (revTagRows.results || []).map((t: any) => ({
                      id: t.id,
                      name: t.name,
                      slug: t.slug
                    }))
                  }
                } catch {
                  resolvedTags = []
                }
              } else {
                const tagRows = await dbPosts
                  .prepare(
                    `SELECT t.id, t.name, t.slug
                     FROM post_tags pt
                     JOIN tags t ON pt.tag_id = t.id
                     WHERE pt.post_id = ?`
                  )
                  .bind(resolvedPostId)
                  .all()
                resolvedTags = (tagRows.results || []).map((t: any) => ({
                  id: t.id,
                  name: t.name,
                  slug: t.slug
                }))
              }

              let secondaryKeywords: string[] = []
              try {
                if (workingSource.secondary_keywords) {
                  const parsed = typeof workingSource.secondary_keywords === 'string'
                    ? JSON.parse(workingSource.secondary_keywords)
                    : workingSource.secondary_keywords
                  if (Array.isArray(parsed)) secondaryKeywords = parsed.filter(Boolean)
                }
              } catch {}

              const canEditViaMcp = isPublished
                ? !activeRev || activeRev.status === 'draft' || activeRev.status === 'revision_requested'
                : row.status === 'draft' || row.status === 'revision'

              const editMode = isPublished
                ? canEditViaMcp
                  ? 'post_publish_revision'
                  : 'locked_in_review'
                : canEditViaMcp
                ? 'direct_draft'
                : 'locked_in_review'

              return formatFriendlyToolResult({
                success: true,
                data: {
                  id: resolvedPostId,
                  post_id: resolvedPostId,
                  title: workingSource.title,
                  slug: workingSource.slug,
                  excerpt: workingSource.excerpt,
                  content: workingSource.content,
                  category_id: workingSource.category_id,
                  category_name: resolvedCategoryName,
                  category_slug: resolvedCategorySlug,
                  tags: resolvedTags,
                  featured_image: workingSource.featured_image,
                  featured_image_alt: workingSource.featured_image_alt,
                  featured_image_caption: workingSource.featured_image_caption,
                  meta_title: workingSource.meta_title,
                  meta_description: workingSource.meta_description,
                  focus_keyword: workingSource.focus_keyword,
                  secondary_keywords: secondaryKeywords,
                  has_original_angle: Boolean(workingSource.geo_original_angle),
                  is_comprehensive: Boolean(workingSource.geo_comprehensive),
                  seo_score: workingSource.seo_score,
                  geo_score: workingSource.geo_score,
                  word_count: workingSource.word_count,
                  reading_time_minutes: workingSource.reading_time_minutes,
                  status: row.status,
                  edit_mode: editMode,
                  working_copy_source: isPublished
                    ? activeRev
                      ? 'post_revisions'
                      : 'live_post'
                    : 'posts',
                  can_edit_via_mcp: canEditViaMcp,
                  curation_notes: activeRev?.editor_notes || row.curation_notes || null,
                  editor_notes: activeRev?.editor_notes || row.curation_notes || null,
                  writer_summary: activeRev?.writer_summary || null,
                  active_revision: activeRev
                    ? {
                        revision_id: activeRev.id,
                        status: activeRev.status,
                        initiated_by: activeRev.initiated_by,
                        editor_notes: activeRev.editor_notes || null,
                        writer_summary: activeRev.writer_summary || null,
                        base_version: Number(activeRev.base_version) || 1,
                        version: Number(activeRev.version) || 1,
                        created_at: activeRev.created_at,
                        updated_at: activeRev.updated_at
                      }
                    : null,
                  live_article_snapshot: isPublished
                    ? {
                        title: row.title,
                        slug: row.slug,
                        seo_score: row.seo_score,
                        geo_score: row.geo_score,
                        word_count: row.word_count,
                        version: row.version,
                        published_at: row.published_at || null,
                        updated_at: row.updated_at
                      }
                    : null,
                  version: workingSource.version,
                  created_at: row.created_at,
                  updated_at: workingSource.updated_at || row.updated_at
                }
              })
            } catch {
              return formatFriendlyToolResult(
                {
                  success: false,
                  message: 'Terjadi kendala saat membaca detail artikel.'
                },
                true
              )
            }
          }
        )

        // Tool: Lihat Daftar Artikel & Draf Pembaruan Milik Sendiri
        server.registerTool(
          'get_my_article_drafts',
          {
            title: 'Lihat Daftar Artikel & Draf Pembaruan Saya',
            description:
              'Menampilkan daftar artikel milik akun penulis ini (baik draf pra-terbit maupun artikel yang sudah tayang beserta status draf pembaruan pasca-terbit / catatan revisi dari Editor).',
            inputSchema: z.object({
              limit: z.coerce.number().int().min(1).max(50).optional().default(15),
              status_filter: z
                .enum(['all', 'draft', 'revision', 'pending_review', 'published', 'has_revision'])
                .optional()
                .default('all')
                .describe('Filter status artikel: "all" (semua), "draft", "revision" (perlu revisi pra-terbit atau pasca-terbit), "pending_review", "published", atau "has_revision" (artikel terbit yang memiliki draf pembaruan aktif)'),
              token: z
                .string()
                .optional()
                .describe('Token autentikasi MCP Asisten Guru Anda (ag_writer_...) jika belum ada di header')
            })
          },
          async ({ limit, status_filter, token }) => {
            const activeSession = await resolveActiveSession(token)
            if (!activeSession) {
              return formatFriendlyToolResult(
                {
                  success: false,
                  message:
                    'Akses ditolak: Melihat daftar artikel memerlukan token MCP akun Asisten Guru Anda. Silakan hubungkan akun Anda atau sertakan token akun Anda (ag_writer_...).'
                },
                true
              )
            }
            if (!activeSession.effective.canWriteArticles) {
              return formatFriendlyToolResult(
                {
                  success: false,
                  message: 'Akses ditolak: Akun Anda belum disetujui sebagai Penulis (writer).'
                },
                true
              )
            }

            try {
              const dbPosts = env.DB_POSTS || env.DB
              const safeLimit = Math.min(50, Math.max(1, limit || 15))
              const filterVal = status_filter || 'all'

              let sql = `SELECT id, title, slug, status, seo_score, geo_score, word_count,
                                category_id, category_name, focus_keyword, excerpt,
                                meta_title, meta_description, featured_image, version,
                                curation_notes, published_at, created_at, updated_at
                         FROM posts
                         WHERE author_id = ?`
              const bindParams: any[] = [activeSession.user.userId]

              if (filterVal === 'draft' || filterVal === 'published') {
                sql += ' AND status = ?'
                bindParams.push(filterVal)
              } else if (filterVal === 'pending_review') {
                sql += " AND (status = 'pending_review' OR (status = 'published' AND EXISTS (SELECT 1 FROM post_revisions pr WHERE pr.post_id = posts.id AND pr.status = 'pending_review')))"
              } else if (filterVal === 'revision') {
                sql += " AND (status = 'revision' OR (status = 'published' AND EXISTS (SELECT 1 FROM post_revisions pr WHERE pr.post_id = posts.id AND pr.status = 'revision_requested')))"
              } else if (filterVal === 'has_revision') {
                sql += " AND (status = 'published' AND EXISTS (SELECT 1 FROM post_revisions pr WHERE pr.post_id = posts.id AND pr.status IN ('draft', 'pending_review', 'revision_requested')))"
              }

              sql += ' ORDER BY updated_at DESC LIMIT ?'
              bindParams.push(safeLimit)

              const rows = await dbPosts
                .prepare(sql)
                .bind(...bindParams)
                .all()

              const rawList = (rows.results || []) as Record<string, any>[]
              const revByPost = new Map<string, any>()

              if (rawList.length > 0) {
                try {
                  const postIds = rawList.map((r) => r.id).filter(Boolean)
                  const revRows = await dbPosts
                    .prepare(
                      `SELECT id, post_id, title, slug, seo_score, geo_score, word_count,
                              status, initiated_by, requested_by, writer_summary, editor_notes,
                              version, updated_at
                       FROM post_revisions
                       WHERE post_id IN (SELECT value FROM json_each(?))
                         AND status IN ('draft', 'pending_review', 'revision_requested')
                       ORDER BY updated_at DESC`
                    )
                    .bind(JSON.stringify(postIds))
                    .all<any>()

                  for (const rev of revRows.results || []) {
                    if (!revByPost.has(rev.post_id)) {
                      revByPost.set(rev.post_id, rev)
                    }
                  }
                } catch {
                  // Graceful fallback jika tabel post_revisions belum tersedia
                }
              }

              const sanitizedDrafts = rawList.map((d) => {
                const rev = revByPost.get(d.id)
                const isPublished = d.status === 'published'
                const canEditViaMcp = isPublished
                  ? !rev || rev.status === 'draft' || rev.status === 'revision_requested'
                  : d.status === 'draft' || d.status === 'revision'

                const editMode = isPublished
                  ? canEditViaMcp
                    ? 'post_publish_revision'
                    : 'locked_in_review'
                  : canEditViaMcp
                  ? 'direct_draft'
                  : 'locked_in_review'

                const cleanPostNotes = d.curation_notes
                  ? stripHtml(String(d.curation_notes)).slice(0, 500)
                  : null
                const cleanRevNotes = rev?.editor_notes
                  ? stripHtml(String(rev.editor_notes)).slice(0, 500)
                  : null
                const cleanRevSummary = rev?.writer_summary
                  ? stripHtml(String(rev.writer_summary)).slice(0, 500)
                  : null

                return {
                  ...d,
                  post_id: d.id,
                  can_edit_via_mcp: canEditViaMcp,
                  edit_mode: editMode,
                  title: d.title ? stripHtml(String(d.title)).slice(0, 255) : '',
                  curation_notes: cleanRevNotes || cleanPostNotes,
                  has_active_revision: Boolean(rev),
                  active_revision_id: rev?.id || null,
                  active_revision_status: rev?.status || null,
                  active_revision_initiated_by: rev?.initiated_by || null,
                  active_revision_notes: cleanRevNotes,
                  active_revision_summary: cleanRevSummary,
                  active_revision_updated_at: rev?.updated_at || null,
                  active_revision: rev
                    ? {
                        revision_id: rev.id,
                        status: rev.status,
                        initiated_by: rev.initiated_by,
                        title: rev.title ? stripHtml(String(rev.title)).slice(0, 255) : '',
                        slug: rev.slug,
                        seo_score: rev.seo_score,
                        geo_score: rev.geo_score,
                        word_count: rev.word_count,
                        editor_notes: cleanRevNotes,
                        writer_summary: cleanRevSummary,
                        version: rev.version,
                        updated_at: rev.updated_at
                      }
                    : null
                }
              })

              return formatFriendlyToolResult({
                success: true,
                total_returned: sanitizedDrafts.length,
                drafts: sanitizedDrafts
              })
            } catch {
              return formatFriendlyToolResult(
                {
                  success: false,
                  message: 'Gagal memuat daftar artikel Anda.'
                },
                true
              )
            }
          }
        )
      }

      // =========================================================================
      // 3. DOMAIN SELLER: PRODUK DIGITAL, ASET R2 & SOP MITRA SELLER
      // =========================================================================
      if (portalDomain === 'seller' || session?.effective.canCreateProducts) {
        // MCP Resource: SOP Mitra Seller
        server.registerResource(
          'seller-sop-guidelines',
          'cms://guidelines/seller-sop',
          {
            title: 'SOP Mitra Kreator & Produk Digital Asisten Guru',
            description:
              'Standar Operasional Mitra Seller meliputi kebijakan harga minimal, rasio cover 4:3, format berkas arsip .zip beserta README, serta aturan HKI.',
            mimeType: 'application/json'
          },
          async (uri) => {
            const minPrice = await getMinPaidProductPrice(env)
            return {
              contents: [
                {
                  uri: uri.href,
                  mimeType: 'application/json',
                  text: JSON.stringify(getSellerSopDocument(minPrice), null, 2)
                }
              ]
            }
          }
        )

        // Tool: Ambil SOP Seller & Kebijakan Harga Terbaru
        server.registerTool(
          'get_seller_sop_and_guidelines',
          {
            title: 'Baca SOP Mitra Kreator & Standar Produk Digital',
            description:
              'WAJIB dipanggil sebelum mengunggah draf produk digital. Mengambil panduan standar kualitas visual (rasio cover 4:3), syarat pengemasan berkas .zip + README, serta batas harga minimum produk berbayar terbaru dari sistem.',
            inputSchema: z.object({})
          },
          async () => {
            const minPrice = await getMinPaidProductPrice(env)
            return formatFriendlyToolResult({
              success: true,
              seller_sop: getSellerSopDocument(minPrice)
            })
          }
        )

        // Tool: Daftar Kategori Produk Digital
        server.registerTool(
          'list_product_categories',
          {
            title: 'Daftar Kategori Produk Digital',
            description: 'Mengambil daftar kategori resmi untuk produk digital di katalog marketplace.',
            inputSchema: z.object({})
          },
          async () => {
            try {
              const dbProducts = env.DB_PRODUCTS || env.DB
              const cats = await dbProducts
                .prepare(
                  `SELECT id, name, slug, description
                   FROM categories
                   WHERE type = 'product'
                   ORDER BY name ASC LIMIT 100`
                )
                .all()

              return formatFriendlyToolResult({
                success: true,
                categories: cats.results || []
              })
            } catch {
              return formatFriendlyToolResult(
                {
                  success: false,
                  message: 'Gagal memuat daftar kategori produk.'
                },
                true
              )
            }
          }
        )

        // Tool: Upload Media Gambar Sampul / Berkas ZIP Produk
        server.registerTool(
          'upload_product_media',
          {
            title: 'Unggah Gambar Sampul atau Berkas ZIP Produk Digital',
            description:
              'Mengunggah gambar sampul/detail produk (asset_type="image": JPG/PNG/WEBP rasio 4:3, maks 5MB) atau berkas materi utama produk (asset_type="product_zip": wajib arsip .zip, maks 10MB via Base64 MCP; untuk berkas 10MB-50MB unggah melalui dasbor web mitra.asisten-guru.id). Mengembalikan r2_key yang sah milik akun seller.',
            inputSchema: z.object({
              asset_type: z
                .enum(['image', 'product_zip'])
                .describe('Pilih "image" untuk gambar sampul/detail, atau "product_zip" untuk berkas arsip materi .zip'),
              file_base64: z
                .string()
                .min(10)
                .max(MAX_ZIP_BASE64_LEN, 'Ukuran encoding Base64 berkas melebihi batas maksimal 10MB via MCP.')
                .describe('Konten berkas dalam encoding Base64'),
              file_name: z.string().min(3).max(120).describe('Nama berkas beserta ekstensi (.jpg/.png/.webp atau .zip)'),
              alt_text: z.string().max(255).optional().describe('Alt text khusus untuk gambar produk'),
              token: z
                .string()
                .optional()
                .describe('Token autentikasi MCP Seller Anda (ag_seller_...) jika belum ada di header')
            })
          },
          async ({ asset_type, file_base64, file_name, alt_text, token }) => {
            const activeSession = await resolveActiveSession(token)
            if (!activeSession) {
              return formatFriendlyToolResult(
                {
                  success: false,
                  message:
                    'Akses ditolak: Mengunggah berkas produk memerlukan token MCP akun Seller Asisten Guru Anda. Silakan hubungkan akun Anda atau sertakan token akun Anda (ag_seller_...).'
                },
                true
              )
            }
            if (!activeSession.effective.canCreateProducts) {
              return formatFriendlyToolResult(
                {
                  success: false,
                  message: 'Akses ditolak: Akun Anda belum disetujui sebagai Mitra Penjual (seller).'
                },
                true
              )
            }

            try {
              const maxAllowedBase64 =
                asset_type === 'image' ? MAX_PRODUCT_IMAGE_BASE64_LEN : MAX_ZIP_BASE64_LEN
              if (file_base64.length > maxAllowedBase64) {
                return formatFriendlyToolResult(
                  {
                    success: false,
                    message:
                      asset_type === 'image'
                        ? 'Ukuran gambar produk melebihi batas maksimal 5MB.'
                        : 'Ukuran arsip .zip via MCP maksimal 10MB (untuk berkas 10MB-50MB silakan unggah melalui dasbor mitra.asisten-guru.id).'
                  },
                  true
                )
              }

              const dbMedia = env.DB_MEDIA || env.DB
              const recentUploads = await dbMedia
                .prepare(
                  "SELECT COUNT(*) as total FROM media WHERE uploaded_by = ? AND datetime(created_at) >= datetime('now', '-1 day')"
                )
                .bind(activeSession.user.userId)
                .first<{ total: number }>()

              if ((recentUploads?.total || 0) >= MAX_MEDIA_UPLOADS_PER_24H) {
                return formatFriendlyToolResult(
                  {
                    success: false,
                    message: `Anda telah mencapai batas maksimal ${MAX_MEDIA_UPLOADS_PER_24H} unggahan media dalam 24 jam terakhir.`
                  },
                  true
                )
              }

              let buffer: ArrayBuffer
              try {
                buffer = decodeBase64ToArrayBuffer(file_base64)
              } catch {
                return formatFriendlyToolResult(
                  {
                    success: false,
                    message: 'Format Base64 berkas tidak valid.'
                  },
                  true
                )
              }

              const cleanFileName = file_name.replace(/[^a-zA-Z0-9.\-_]/g, '')

              if (asset_type === 'image') {
                const extIndex = file_name.lastIndexOf('.')
                const ext = extIndex >= 0 ? file_name.substring(extIndex).toLowerCase() : ''
                if (!['.jpg', '.jpeg', '.png', '.webp'].includes(ext)) {
                  return formatFriendlyToolResult(
                    {
                      success: false,
                      message: 'Gambar produk hanya menerima ekstensi .jpg, .jpeg, .png, atau .webp.'
                    },
                    true
                  )
                }

                if (buffer.byteLength > MAX_PRODUCT_IMAGE_BYTES) {
                  return formatFriendlyToolResult(
                    {
                      success: false,
                      message: 'Ukuran gambar produk melebihi batas maksimal 5MB.'
                    },
                    true
                  )
                }

                if (!isSafeImage(buffer)) {
                  return formatFriendlyToolResult(
                    {
                      success: false,
                      message: 'Berkas gambar tidak valid atau mengalami kerusakan.'
                    },
                    true
                  )
                }

                const detectedMime = getContentTypeFromMagicBytes(buffer)
                if (!detectedMime) {
                  return formatFriendlyToolResult(
                    {
                      success: false,
                      message: 'Tipe gambar tidak didukung.'
                    },
                    true
                  )
                }

                const r2Key = `${crypto.randomUUID()}-${cleanFileName}`
                await env.R2.put(r2Key, buffer, {
                  httpMetadata: { contentType: detectedMime }
                })

                await dbMedia
                  .prepare(
                    `INSERT INTO media (id, r2_key, file_name, alt_text, mime_type, size_bytes, uploaded_by)
                     VALUES (?, ?, ?, ?, ?, ?, ?)`
                  )
                  .bind(
                    crypto.randomUUID(),
                    r2Key,
                    cleanFileName,
                    alt_text ? stripHtml(alt_text) : null,
                    detectedMime,
                    buffer.byteLength,
                    activeSession.user.userId
                  )
                  .run()

                return formatFriendlyToolResult({
                  success: true,
                  message: 'Gambar produk berhasil diunggah.',
                  data: {
                    asset_type: 'image',
                    r2_key: r2Key,
                    url: `${activeSession.publicOrigin}/api/media/${r2Key}`,
                    size_bytes: buffer.byteLength
                  }
                })
              } else {
                // asset_type === 'product_zip'
                if (!file_name.toLowerCase().endsWith('.zip')) {
                  return formatFriendlyToolResult(
                    {
                      success: false,
                      message:
                        'Seluruh materi produk digital wajib dikemas dalam format arsip .zip agar rapi dan dapat ditinjau oleh kurator.'
                    },
                    true
                  )
                }

                if (buffer.byteLength > MAX_ZIP_BYTES) {
                  return formatFriendlyToolResult(
                    {
                      success: false,
                      message:
                        'Ukuran arsip .zip via MCP maksimal 10MB (untuk berkas 10MB-50MB silakan unggah melalui dasbor mitra.asisten-guru.id).'
                    },
                    true
                  )
                }

                const headerView = new Uint8Array(buffer.slice(0, 4))
                const headerHex = Array.from(headerView)
                  .map((b) => b.toString(16).padStart(2, '0'))
                  .join('')
                  .toUpperCase()
                const isZip =
                  headerHex.startsWith('504B0304') ||
                  headerHex.startsWith('504B0506') ||
                  headerHex.startsWith('504B0708')

                if (!isZip) {
                  return formatFriendlyToolResult(
                    {
                      success: false,
                      message: 'Berkas yang diunggah bukan arsip ZIP yang sah atau berkas rusak.'
                    },
                    true
                  )
                }

                // HARDENING: Pemindaian Malware & Integritas Struktur ZIP sebelum disimpan ke R2
                const malwareReport = scanMainFileBuffer(buffer, cleanFileName)
                if (!malwareReport.isClean) {
                  return formatFriendlyToolResult(
                    {
                      success: false,
                      message:
                        'Berkas arsip .zip ditolak karena terdeteksi mengandung skrip atau program berbahaya.'
                    },
                    true
                  )
                }

                const archiveInfo = parseZipBuffer(buffer)
                const hasCriticalThreat = (archiveInfo.threats || []).some(
                  (t) =>
                    t.severity === 'critical' ||
                    t.type === 'cloaked_executable' ||
                    t.type === 'path_traversal' ||
                    t.type === 'unicode_spoof' ||
                    t.type === 'script'
                )
                if (hasCriticalThreat) {
                  return formatFriendlyToolResult(
                    {
                      success: false,
                      message:
                        'Berkas arsip .zip ditolak karena berisi struktur path berbahaya atau menyamarkan program eksekusi (.exe/.bat/.ps1).'
                    },
                    true
                  )
                }

                if (!archiveInfo.entries || archiveInfo.entries.length === 0) {
                  return formatFriendlyToolResult(
                    {
                      success: false,
                      message: 'Berkas arsip .zip tidak boleh kosong.'
                    },
                    true
                  )
                }

                const r2Key = `products/${crypto.randomUUID()}-${cleanFileName}`
                await env.R2.put(r2Key, buffer, {
                  httpMetadata: { contentType: 'application/zip' }
                })

                await dbMedia
                  .prepare(
                    `INSERT INTO media (id, r2_key, file_name, mime_type, size_bytes, uploaded_by)
                     VALUES (?, ?, ?, 'application/zip', ?, ?)`
                  )
                  .bind(crypto.randomUUID(), r2Key, cleanFileName, buffer.byteLength, activeSession.user.userId)
                  .run()

                return formatFriendlyToolResult({
                  success: true,
                  message: 'Berkas arsip .zip produk berhasil diunggah.',
                  data: {
                    asset_type: 'product_zip',
                    file_r2_key: r2Key,
                    size_bytes: buffer.byteLength
                  }
                })
              }
            } catch {
              return formatFriendlyToolResult(
                {
                  success: false,
                  message: 'Terjadi kendala saat mengunggah berkas produk.'
                },
                true
              )
            }
          }
        )

        // Tool: Buat Draf Produk Digital Baru
        server.registerTool(
          'create_draft_product',
          {
            title: 'Unggah Draf Produk Digital Baru',
            description:
              'Membuat draf produk digital baru di Marketplace Asisten Guru. Status produk otomatis dikunci ke "draft" dan terikat ke akun toko Anda.',
            inputSchema: z.object({
              title: z.string().trim().min(5).max(255).describe('Judul produk digital'),
              description: z
                .string()
                .min(20)
                .max(50000)
                .describe('Deskripsi lengkap produk dalam format HTML bersih (maks 50.000 karakter)'),
              price: z
                .number()
                .int()
                .min(0)
                .describe('Harga jual final dalam Rupiah (Rp 0 untuk gratis, atau >= batas minimum harga produk berbayar)'),
              original_price: z
                .number()
                .int()
                .min(0)
                .optional()
                .nullable()
                .describe('Harga coret sebelum diskon (opsional)'),
              category_id: z.string().max(100).optional().describe('ID kategori produk dari list_product_categories'),
              cover_image_key: z
                .string()
                .max(255)
                .optional()
                .describe('r2_key gambar sampul rasio 4:3 dari upload_product_media'),
              cover_image_alt: z.string().max(255).optional().describe('Alt text gambar sampul'),
              detail_image_1_key: z.string().max(255).optional(),
              detail_image_1_alt: z.string().max(255).optional(),
              detail_image_2_key: z.string().max(255).optional(),
              detail_image_2_alt: z.string().max(255).optional(),
              detail_image_3_key: z.string().max(255).optional(),
              detail_image_3_alt: z.string().max(255).optional(),
              file_r2_key: z
                .string()
                .regex(/^products\/[a-zA-Z0-9.\-_]+$/, 'Format file_r2_key harus diawali "products/"')
                .optional()
                .describe('file_r2_key berkas arsip .zip dari upload_product_media'),
              meta_title: z.string().max(100).optional().describe('Meta title SEO (maks 100 karakter)'),
              meta_description: z.string().max(160).optional().describe('Meta description SEO (maks 160 karakter)'),
              token: z
                .string()
                .optional()
                .describe('Token autentikasi MCP Seller Anda (ag_seller_...) jika belum ada di header')
            })
          },
          async (args) => {
            const activeSession = await resolveActiveSession(args.token)
            if (!activeSession) {
              return formatFriendlyToolResult(
                {
                  success: false,
                  message:
                    'Akses ditolak: Membuat draf produk memerlukan token MCP akun Seller Asisten Guru Anda. Silakan hubungkan akun Anda atau sertakan token akun Anda (ag_seller_...).'
                },
                true
              )
            }
            if (!activeSession.effective.canCreateProducts || activeSession.user.userId === 'super_admin') {
              return formatFriendlyToolResult(
                {
                  success: false,
                  message: 'Akses ditolak. Token Anda tidak memiliki izin untuk membuat draf produk.'
                },
                true
              )
            }

            try {
              const dbProducts = env.DB_PRODUCTS || env.DB
              const dbMedia = env.DB_MEDIA || env.DB

              // Batasi jumlah maksimal draf produk aktif (status='draft') per pengguna (Anti-Storage Leak)
              const draftCount = await dbProducts
                .prepare(
                  "SELECT COUNT(*) as total FROM products WHERE author_id = ? AND status = 'draft'"
                )
                .bind(activeSession.user.userId)
                .first<{ total: number }>()

              if ((draftCount?.total || 0) >= MAX_ACTIVE_DRAFTS_PER_USER) {
                return formatFriendlyToolResult(
                  {
                    success: false,
                    message: `Anda telah mencapai batas maksimal ${MAX_ACTIVE_DRAFTS_PER_USER} draf produk aktif. Silakan gunakan update_draft_product untuk memperbarui draf yang ada atau ajukan kurasi di dasbor.`
                  },
                  true
                )
              }

              // Fix #7: Hanya aktifkan seller_status='approved' untuk Admin/Manager saat benar-benar membuat produk
              if (
                (activeSession.user.isRoleAdmin || activeSession.user.isRoleManager) &&
                activeSession.user.sellerStatus !== 'approved'
              ) {
                await env.DB.prepare(
                  "UPDATE users SET seller_status = 'approved', seller_approved_at = COALESCE(seller_approved_at, CURRENT_TIMESTAMP) WHERE id = ?"
                )
                  .bind(activeSession.user.userId)
                  .run()
                  .catch(() => {})
              }

              // Validasi batas harga & logika bisnis diskon (price vs original_price)
              if (args.price > MAX_PRODUCT_PRICE_IDR) {
                return formatFriendlyToolResult(
                  {
                    success: false,
                    message: `Harga produk maksimal Rp ${MAX_PRODUCT_PRICE_IDR.toLocaleString('id-ID')}.`
                  },
                  true
                )
              }

              if (args.price > 0) {
                const minPrice = await getMinPaidProductPrice(env)
                if (args.price < minPrice) {
                  return formatFriendlyToolResult(
                    {
                      success: false,
                      message: `Harga produk berbayar minimal Rp ${minPrice.toLocaleString('id-ID')} (atau atur Rp 0 jika produk gratis).`
                    },
                    true
                  )
                }
              }

              const normalizedOriginalPrice =
                args.original_price && args.original_price > 0 ? args.original_price : null

              if (args.price === 0 && normalizedOriginalPrice !== null) {
                return formatFriendlyToolResult(
                  {
                    success: false,
                    message:
                      'Produk gratis (Rp 0) tidak diperbolehkan menggunakan harga coret (original_price).'
                  },
                  true
                )
              }

              if (normalizedOriginalPrice !== null) {
                if (normalizedOriginalPrice > MAX_PRODUCT_PRICE_IDR) {
                  return formatFriendlyToolResult(
                    {
                      success: false,
                      message: `Harga coret (original_price) maksimal Rp ${MAX_PRODUCT_PRICE_IDR.toLocaleString('id-ID')}.`
                    },
                    true
                  )
                }
                if (normalizedOriginalPrice <= args.price) {
                  return formatFriendlyToolResult(
                    {
                      success: false,
                      message:
                        'Harga coret (original_price) harus lebih besar daripada harga jual final (price).'
                    },
                    true
                  )
                }
              }

              // Validasi kategori produk (mendukung ID, slug, maupun nama kategori)
              let resolvedProdCategoryId: string | null = null
              if (args.category_id && args.category_id.trim()) {
                const rawCat = args.category_id.trim()
                const catCheck = await dbProducts
                  .prepare(
                    `SELECT id, type FROM categories
                     WHERE (id = ? OR LOWER(slug) = LOWER(?) OR LOWER(name) = LOWER(?))
                       AND type = 'product'
                     LIMIT 1`
                  )
                  .bind(rawCat, rawCat, rawCat)
                  .first<{ id: string; type: string }>()
                if (!catCheck) {
                  return formatFriendlyToolResult(
                    {
                      success: false,
                      message:
                        'Kategori yang dipilih tidak valid untuk produk digital. Gunakan list_product_categories untuk melihat kategori yang sah.'
                    },
                    true
                  )
                }
                resolvedProdCategoryId = catCheck.id
              }

              // Anti-IDOR & Cross-Type Media Verification:
              // Pastikan gambar adalah image/* dan berkas utama adalah application/zip milik user ini
              const imageKeysToVerify = [
                args.cover_image_key,
                args.detail_image_1_key,
                args.detail_image_2_key,
                args.detail_image_3_key
              ].filter(Boolean) as string[]

              for (const imgKey of imageKeysToVerify) {
                if (imgKey.includes('..') || imgKey.startsWith('products/')) {
                  return formatFriendlyToolResult(
                    {
                      success: false,
                      message: `Kunci gambar (${imgKey}) tidak valid untuk sampul/galeri produk.`
                    },
                    true
                  )
                }
                const mediaRec = await dbMedia
                  .prepare('SELECT uploaded_by, mime_type FROM media WHERE r2_key = ?')
                  .bind(imgKey)
                  .first<{ uploaded_by: string | null; mime_type: string | null }>()
                if (
                  !mediaRec ||
                  mediaRec.uploaded_by !== activeSession.user.userId ||
                  !mediaRec.mime_type ||
                  !mediaRec.mime_type.startsWith('image/')
                ) {
                  return formatFriendlyToolResult(
                    {
                      success: false,
                      message: `Berkas gambar (${imgKey}) tidak ditemukan, bukan tipe gambar, atau bukan milik akun Anda.`
                    },
                    true
                  )
                }
              }

              if (args.file_r2_key) {
                if (args.file_r2_key.includes('..') || !args.file_r2_key.startsWith('products/')) {
                  return formatFriendlyToolResult(
                    {
                      success: false,
                      message: 'Format file_r2_key tidak valid.'
                    },
                    true
                  )
                }
                const zipRec = await dbMedia
                  .prepare('SELECT uploaded_by, mime_type FROM media WHERE r2_key = ?')
                  .bind(args.file_r2_key)
                  .first<{ uploaded_by: string | null; mime_type: string | null }>()
                const validZipMimes = ['application/zip', 'application/x-zip-compressed', 'application/octet-stream']
                if (
                  !zipRec ||
                  zipRec.uploaded_by !== activeSession.user.userId ||
                  !validZipMimes.includes(zipRec.mime_type || '')
                ) {
                  return formatFriendlyToolResult(
                    {
                      success: false,
                      message:
                        'Berkas arsip .zip produk tidak ditemukan atau bukan milik akun Anda.'
                    },
                    true
                  )
                }
              }

              if (/data:\s*(?:image|text|application)\//i.test(args.description)) {
                return formatFriendlyToolResult(
                  {
                    success: false,
                    message:
                      'Deskripsi produk mengandung data Base64/inline URI (data:image/). Harap unggah gambar terlebih dahulu menggunakan tool upload_product_media.'
                  },
                  true
                )
              }

              const cleanTitle = stripHtml(args.title)
              const cleanDesc = sanitizeMcpHtml(args.description)

              if (cleanTitle.length < 5 || stripHtml(cleanDesc).length < 15) {
                return formatFriendlyToolResult(
                  {
                    success: false,
                    message:
                      'Judul atau deskripsi produk terlalu pendek setelah pembersihan tag HTML.'
                  },
                  true
                )
              }

              const baseSlug = generateCleanSlug(cleanTitle)
              const existingProdSlugsRes = await dbProducts
                .prepare('SELECT slug FROM products WHERE slug = ? OR (slug >= ? AND slug < ?) LIMIT 50')
                .bind(baseSlug, `${baseSlug}-`, `${baseSlug}.`)
                .all<{ slug: string }>()
              const takenProdSlugs = new Set((existingProdSlugsRes.results || []).map((r) => r.slug))

              let productSlug = baseSlug
              let attempt = 1
              while (takenProdSlugs.has(productSlug) && attempt <= 30) {
                attempt++
                productSlug = `${baseSlug}-${attempt}`
              }
              if (takenProdSlugs.has(productSlug)) {
                productSlug = `${baseSlug}-${crypto.randomUUID().slice(0, 6)}`
              }

              const productId = crypto.randomUUID()

              // GUARDRAIL MUTLAK: status selalu dikunci ke 'draft' + catat product_price_history secara atomik
              // Dilengkapi retry otomatis jika terjadi tabrakan UNIQUE constraint slug produk pada milidetik yang sama
              let savedProduct = false
              for (let insertTry = 0; insertTry < 4; insertTry++) {
                const candidateSlug =
                  insertTry === 0
                    ? productSlug
                    : `${baseSlug}-${crypto.randomUUID().slice(0, 6)}`
                try {
                  await dbProducts.batch([
                    dbProducts
                      .prepare(
                        `INSERT INTO products (
                          id, slug, title, description, price, original_price,
                          cover_image_key, cover_image_alt,
                          detail_image_1_key, detail_image_1_alt,
                          detail_image_2_key, detail_image_2_alt,
                          detail_image_3_key, detail_image_3_alt,
                          file_r2_key, status, author_id, category_id, meta_title, meta_description
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?, ?, ?)`
                      )
                      .bind(
                        productId,
                        candidateSlug,
                        cleanTitle,
                        cleanDesc,
                        args.price,
                        normalizedOriginalPrice,
                        args.cover_image_key || null,
                        args.cover_image_alt ? stripHtml(args.cover_image_alt) : null,
                        args.detail_image_1_key || null,
                        args.detail_image_1_alt ? stripHtml(args.detail_image_1_alt) : null,
                        args.detail_image_2_key || null,
                        args.detail_image_2_alt ? stripHtml(args.detail_image_2_alt) : null,
                        args.detail_image_3_key || null,
                        args.detail_image_3_alt ? stripHtml(args.detail_image_3_alt) : null,
                        args.file_r2_key || null,
                        activeSession.user.userId,
                        resolvedProdCategoryId,
                        args.meta_title ? stripHtml(args.meta_title) : null,
                        args.meta_description ? stripHtml(args.meta_description) : null
                      ),
                    dbProducts
                      .prepare(
                        `INSERT INTO product_price_history (id, product_id, price, original_price, changed_by, change_reason)
                         VALUES (?, ?, ?, ?, ?, ?)`
                      )
                      .bind(
                        crypto.randomUUID(),
                        productId,
                        args.price,
                        normalizedOriginalPrice,
                        activeSession.user.userId,
                        'Harga awal draf produk via MCP'
                      )
                  ])
                  productSlug = candidateSlug
                  savedProduct = true
                  break
                } catch (batchErr: any) {
                  const errMsg = String(
                    batchErr?.message || batchErr?.cause?.message || batchErr || ''
                  ).toLowerCase()
                  if (
                    errMsg.includes('unique') ||
                    errMsg.includes('constraint') ||
                    errMsg.includes('slug')
                  ) {
                    continue
                  }
                  throw batchErr
                }
              }

              if (!savedProduct) {
                throw new Error('Product slug collision retry exhausted')
              }

              return formatFriendlyToolResult({
                success: true,
                message: 'Draf produk digital berhasil disimpan.',
                data: {
                  product_id: productId,
                  id: productId,
                  title: cleanTitle,
                  slug: productSlug,
                  price: args.price,
                  status: 'draft',
                  author_id: activeSession.user.userId
                }
              })
            } catch {
              return formatFriendlyToolResult(
                {
                  success: false,
                  message: 'Terjadi kendala saat menyimpan draf produk digital.'
                },
                true
              )
            }
          }
        )

        // Tool: Perbarui Draf Produk Milik Sendiri
        server.registerTool(
          'update_draft_product',
          {
            title: 'Perbarui Draf Produk Digital',
            description:
              'Memperbarui draf produk digital milik akun toko Anda. Mendukung pembaruan penuh (description), pembaruan parsial terarah (find_text/replace_text, replacements, append_description, prepend_description), maupun pengubahan harga, kategori, gambar, atau berkas materi .zip. Hanya produk berstatus "draft" atau "needs_revision" yang dapat disunting.',
            inputSchema: z.object({
              product_id: z.string().optional().describe('ID atau slug draf produk yang akan diperbarui'),
              id: z.string().optional().describe('Alias untuk product_id'),
              target_slug: z.string().optional().describe('Slug draf produk yang akan diperbarui (alternatif dari product_id)'),
              title: z.string().trim().min(5).max(255).optional().describe('Judul produk digital (opsional)'),
              slug: z.string().trim().max(200).optional().describe('Slug URL baru untuk draf produk (opsional)'),
              description: z.string().min(20).max(50000).optional().describe('Deskripsi lengkap produk dalam format HTML jika ingin mengganti keseluruhan deskripsi (opsional)'),
              find_text: z.string().optional().describe('Potongan teks atau HTML spesifik pada deskripsi lama yang ingin diganti'),
              replace_text: z.string().optional().describe('Potongan teks atau HTML pengganti untuk find_text'),
              replacements: z
                .array(
                  z.object({
                    find: z.string().min(1).describe('Teks/HTML lama yang dicari'),
                    replace: z.string().describe('Teks/HTML baru pengganti')
                  })
                )
                .max(30)
                .optional()
                .describe('Daftar pasangan {find, replace} untuk menyunting beberapa bagian deskripsi sekaligus'),
              append_description: z.string().max(25000).optional().describe('Potongan HTML yang akan ditambahkan di bagian akhir deskripsi produk'),
              prepend_description: z.string().max(25000).optional().describe('Potongan HTML yang akan disisipkan di bagian awal deskripsi produk'),
              price: z.number().int().min(0).optional().describe('Harga jual final dalam Rupiah (opsional)'),
              original_price: z.number().int().min(0).optional().nullable().describe('Harga coret sebelum diskon (opsional)'),
              category_id: z.string().max(100).optional().nullable().describe('ID, slug, atau nama kategori produk yang valid'),
              cover_image_key: z.string().max(255).optional().nullable(),
              cover_image_alt: z.string().max(255).optional().nullable(),
              detail_image_1_key: z.string().max(255).optional().nullable(),
              detail_image_1_alt: z.string().max(255).optional().nullable(),
              detail_image_2_key: z.string().max(255).optional().nullable(),
              detail_image_2_alt: z.string().max(255).optional().nullable(),
              detail_image_3_key: z.string().max(255).optional().nullable(),
              detail_image_3_alt: z.string().max(255).optional().nullable(),
              file_r2_key: z
                .string()
                .regex(/^products\/[a-zA-Z0-9.\-_]+$/)
                .optional()
                .nullable()
                .describe('Kunci R2 berkas arsip .zip hasil upload_product_media'),
              meta_title: z.string().max(100).optional().nullable(),
              meta_description: z.string().max(160).optional().nullable(),
              token: z
                .string()
                .optional()
                .describe('Token autentikasi MCP Seller Anda (ag_seller_...) jika belum ada di header')
            })
          },
          async (args) => {
            const lookupKey = (args.product_id || args.id || args.target_slug || '').trim()
            if (!lookupKey) {
              return formatFriendlyToolResult(
                { success: false, message: 'Parameter product_id (atau id / target_slug) wajib disertakan untuk memperbarui produk.' },
                true
              )
            }

            const activeSession = await resolveActiveSession(args.token)
            if (!activeSession) {
              return formatFriendlyToolResult(
                {
                  success: false,
                  message:
                    'Akses ditolak: Memperbarui draf produk memerlukan token MCP akun Seller Asisten Guru Anda. Silakan hubungkan akun Anda atau sertakan token akun Anda (ag_seller_...).'
                },
                true
              )
            }
            if (!activeSession.effective.canCreateProducts || activeSession.user.userId === 'super_admin') {
              return formatFriendlyToolResult({ success: false, message: 'Akses ditolak.' }, true)
            }

            try {
              const dbProducts = env.DB_PRODUCTS || env.DB
              const dbMedia = env.DB_MEDIA || env.DB

              const existing = await dbProducts
                .prepare(
                  `SELECT id, author_id, status, slug, title, description, price, original_price,
                          category_id, cover_image_key, cover_image_alt,
                          detail_image_1_key, detail_image_1_alt,
                          detail_image_2_key, detail_image_2_alt,
                          detail_image_3_key, detail_image_3_alt,
                          file_r2_key, meta_title, meta_description
                   FROM products
                   WHERE id = ? OR slug = ?
                   ORDER BY CASE WHEN author_id = ? THEN 0 ELSE 1 END
                   LIMIT 1`
                )
                .bind(lookupKey, lookupKey, activeSession.user.userId)
                .first<any>()

              if (!existing) {
                return formatFriendlyToolResult(
                  { success: false, message: 'Draf produk tidak ditemukan. Gunakan get_my_product_drafts untuk melihat daftar ID/slug draf produk Anda.' },
                  true
                )
              }

              const targetId = String(existing.id)

              // Anti-IDOR (Rule #3)
              if (existing.author_id !== activeSession.user.userId) {
                return formatFriendlyToolResult(
                  {
                    success: false,
                    message: 'Akses ditolak. Anda hanya diizinkan menyunting draf produk milik toko Anda sendiri.'
                  },
                  true
                )
              }

              // Anti-Curation Guard
              if (existing.status !== 'draft' && existing.status !== 'needs_revision') {
                return formatFriendlyToolResult(
                  {
                    success: false,
                    message: `Produk sedang berstatus "${existing.status}" dan tidak dapat disunting melalui MCP.`
                  },
                  true
                )
              }

              const finalPrice = args.price !== undefined ? args.price : existing.price

              if (finalPrice > MAX_PRODUCT_PRICE_IDR) {
                return formatFriendlyToolResult(
                  {
                    success: false,
                    message: `Harga produk maksimal Rp ${MAX_PRODUCT_PRICE_IDR.toLocaleString('id-ID')}.`
                  },
                  true
                )
              }

              if (finalPrice > 0) {
                const minPrice = await getMinPaidProductPrice(env)
                if (finalPrice < minPrice) {
                  return formatFriendlyToolResult(
                    {
                      success: false,
                      message: `Harga produk berbayar minimal Rp ${minPrice.toLocaleString('id-ID')}.`
                    },
                    true
                  )
                }
              }

              let normalizedOriginalPrice: number | null = null
              if (args.original_price !== undefined) {
                normalizedOriginalPrice = args.original_price && args.original_price > 0 ? args.original_price : null
              } else {
                normalizedOriginalPrice = existing.original_price && existing.original_price > 0 ? existing.original_price : null
              }

              if (finalPrice === 0 && normalizedOriginalPrice !== null) {
                return formatFriendlyToolResult(
                  {
                    success: false,
                    message:
                      'Produk gratis (Rp 0) tidak diperbolehkan menggunakan harga coret (original_price).'
                  },
                  true
                )
              }

              if (normalizedOriginalPrice !== null) {
                if (normalizedOriginalPrice > MAX_PRODUCT_PRICE_IDR) {
                  return formatFriendlyToolResult(
                    {
                      success: false,
                      message: `Harga coret (original_price) maksimal Rp ${MAX_PRODUCT_PRICE_IDR.toLocaleString('id-ID')}.`
                    },
                    true
                  )
                }
                if (normalizedOriginalPrice <= finalPrice) {
                  return formatFriendlyToolResult(
                    {
                      success: false,
                      message:
                        'Harga coret (original_price) harus lebih besar daripada harga jual final (price).'
                    },
                    true
                  )
                }
              }

              let finalCategoryId: string | null = existing.category_id
              if (args.category_id !== undefined) {
                if (args.category_id && args.category_id.trim()) {
                  const rawCat = args.category_id.trim()
                  const catCheck = await dbProducts
                    .prepare(
                      `SELECT id, type FROM categories
                       WHERE (id = ? OR LOWER(slug) = LOWER(?) OR LOWER(name) = LOWER(?))
                         AND type = 'product'
                       LIMIT 1`
                    )
                    .bind(rawCat, rawCat, rawCat)
                    .first<{ id: string; type: string }>()
                  if (!catCheck) {
                    return formatFriendlyToolResult(
                      {
                        success: false,
                        message: 'Kategori yang dipilih tidak valid untuk produk digital. Gunakan list_product_categories untuk melihat kategori yang sah.'
                      },
                      true
                    )
                  }
                  finalCategoryId = catCheck.id
                } else {
                  finalCategoryId = null
                }
              }

              const imageKeysToVerify = [
                args.cover_image_key,
                args.detail_image_1_key,
                args.detail_image_2_key,
                args.detail_image_3_key
              ].filter(Boolean) as string[]

              for (const imgKey of imageKeysToVerify) {
                if (imgKey.includes('..') || imgKey.startsWith('products/')) {
                  return formatFriendlyToolResult(
                    {
                      success: false,
                      message: `Kunci gambar (${imgKey}) tidak valid untuk sampul/galeri produk.`
                    },
                    true
                  )
                }
                const mediaRec = await dbMedia
                  .prepare('SELECT uploaded_by, mime_type FROM media WHERE r2_key = ?')
                  .bind(imgKey)
                  .first<{ uploaded_by: string | null; mime_type: string | null }>()
                if (
                  !mediaRec ||
                  mediaRec.uploaded_by !== activeSession.user.userId ||
                  !mediaRec.mime_type ||
                  !mediaRec.mime_type.startsWith('image/')
                ) {
                  return formatFriendlyToolResult(
                    {
                      success: false,
                      message: `Berkas gambar (${imgKey}) tidak valid atau bukan milik akun Anda.`
                    },
                    true
                  )
                }
              }

              let finalFileR2Key: string | null = existing.file_r2_key
              if (args.file_r2_key !== undefined) {
                if (args.file_r2_key && args.file_r2_key.trim()) {
                  const trimmedKey = args.file_r2_key.trim()
                  if (trimmedKey.includes('..') || !trimmedKey.startsWith('products/')) {
                    return formatFriendlyToolResult(
                      {
                        success: false,
                        message: 'Format file_r2_key tidak valid.'
                      },
                      true
                    )
                  }
                  const zipRec = await dbMedia
                    .prepare('SELECT uploaded_by, mime_type FROM media WHERE r2_key = ?')
                    .bind(trimmedKey)
                    .first<{ uploaded_by: string | null; mime_type: string | null }>()
                  const validZipMimes = ['application/zip', 'application/x-zip-compressed', 'application/octet-stream']
                  if (
                    !zipRec ||
                    zipRec.uploaded_by !== activeSession.user.userId ||
                    !validZipMimes.includes(zipRec.mime_type || '')
                  ) {
                    return formatFriendlyToolResult(
                      {
                        success: false,
                        message: 'Berkas arsip .zip produk tidak valid atau bukan milik akun Anda.'
                      },
                      true
                    )
                  }
                  finalFileR2Key = trimmedKey
                } else {
                  finalFileR2Key = null
                }
              }

              let workingDesc = args.description !== undefined ? args.description : (existing.description || '')

              if (args.find_text !== undefined && args.find_text.length > 0 && args.replace_text !== undefined) {
                if (!workingDesc.includes(args.find_text)) {
                  return formatFriendlyToolResult(
                    {
                      success: false,
                      message:
                        'Teks yang dicari (find_text) tidak ditemukan di dalam deskripsi produk saat ini. Panggil get_draft_product_detail terlebih dahulu untuk memastikan teks sesuai.'
                    },
                    true
                  )
                }
                workingDesc = workingDesc.split(args.find_text).join(args.replace_text)
              }

              if (args.replacements && args.replacements.length > 0) {
                for (const item of args.replacements) {
                  if (!workingDesc.includes(item.find)) {
                    return formatFriendlyToolResult(
                      {
                        success: false,
                        message: `Bagian teks "${item.find.slice(0, 80)}" tidak ditemukan di dalam deskripsi produk saat ini.`
                      },
                      true
                    )
                  }
                  workingDesc = workingDesc.split(item.find).join(item.replace)
                }
              }

              if (args.prepend_description) {
                workingDesc = `${args.prepend_description}\n${workingDesc}`
              }

              if (args.append_description) {
                workingDesc = `${workingDesc}\n${args.append_description}`
              }

              if (workingDesc && /data:\s*(?:image|text|application)\//i.test(workingDesc)) {
                return formatFriendlyToolResult(
                  {
                    success: false,
                    message:
                      'Deskripsi produk mengandung data Base64/inline URI (data:image/). Harap unggah gambar terlebih dahulu menggunakan tool upload_product_media.'
                  },
                  true
                )
              }

              const rawTitle = args.title !== undefined ? args.title : (existing.title || '')
              const cleanTitle = stripHtml(rawTitle)
              const cleanDesc =
                args.description !== undefined ||
                args.find_text !== undefined ||
                (args.replacements && args.replacements.length > 0) ||
                args.prepend_description !== undefined ||
                args.append_description !== undefined
                  ? sanitizeMcpHtml(workingDesc)
                  : (existing.description || '')

              if (cleanTitle.length < 5 || stripHtml(cleanDesc).length < 15) {
                return formatFriendlyToolResult(
                  {
                    success: false,
                    message:
                      'Judul atau deskripsi produk terlalu pendek setelah pembersihan tag HTML.'
                  },
                  true
                )
              }

              let finalProdSlug = String(existing.slug)
              if (args.slug !== undefined && args.slug.trim() && args.slug.trim() !== existing.slug) {
                const requestedSlug = generateCleanSlug(args.slug.trim())
                if (requestedSlug !== existing.slug) {
                  const slugClash = await dbProducts
                    .prepare('SELECT id FROM products WHERE slug = ? AND id != ? LIMIT 1')
                    .bind(requestedSlug, targetId)
                    .first<{ id: string }>()
                  finalProdSlug = slugClash
                    ? `${requestedSlug}-${crypto.randomUUID().slice(0, 6)}`
                    : requestedSlug
                }
              }

              const finalCoverKey = args.cover_image_key !== undefined ? args.cover_image_key : existing.cover_image_key
              const finalCoverAlt = args.cover_image_alt !== undefined ? (args.cover_image_alt ? stripHtml(args.cover_image_alt) : null) : existing.cover_image_alt
              const finalDetail1Key = args.detail_image_1_key !== undefined ? args.detail_image_1_key : existing.detail_image_1_key
              const finalDetail1Alt = args.detail_image_1_alt !== undefined ? (args.detail_image_1_alt ? stripHtml(args.detail_image_1_alt) : null) : existing.detail_image_1_alt
              const finalDetail2Key = args.detail_image_2_key !== undefined ? args.detail_image_2_key : existing.detail_image_2_key
              const finalDetail2Alt = args.detail_image_2_alt !== undefined ? (args.detail_image_2_alt ? stripHtml(args.detail_image_2_alt) : null) : existing.detail_image_2_alt
              const finalDetail3Key = args.detail_image_3_key !== undefined ? args.detail_image_3_key : existing.detail_image_3_key
              const finalDetail3Alt = args.detail_image_3_alt !== undefined ? (args.detail_image_3_alt ? stripHtml(args.detail_image_3_alt) : null) : existing.detail_image_3_alt
              const finalMetaTitle = args.meta_title !== undefined ? (args.meta_title ? stripHtml(args.meta_title) : null) : existing.meta_title
              const finalMetaDesc = args.meta_description !== undefined ? (args.meta_description ? stripHtml(args.meta_description) : null) : existing.meta_description

              const stmts: D1PreparedStatement[] = [
                dbProducts
                  .prepare(
                    `UPDATE products SET
                      slug = ?, title = ?, description = ?, price = ?, original_price = ?,
                      cover_image_key = ?, cover_image_alt = ?,
                      detail_image_1_key = ?, detail_image_1_alt = ?,
                      detail_image_2_key = ?, detail_image_2_alt = ?,
                      detail_image_3_key = ?, detail_image_3_alt = ?,
                      file_r2_key = ?, category_id = ?,
                      meta_title = ?, meta_description = ?,
                      status = 'draft',
                      updated_at = CURRENT_TIMESTAMP
                     WHERE id = ? AND author_id = ? AND status IN ('draft', 'needs_revision')`
                  )
                  .bind(
                    finalProdSlug,
                    cleanTitle,
                    cleanDesc,
                    finalPrice,
                    normalizedOriginalPrice,
                    finalCoverKey,
                    finalCoverAlt,
                    finalDetail1Key,
                    finalDetail1Alt,
                    finalDetail2Key,
                    finalDetail2Alt,
                    finalDetail3Key,
                    finalDetail3Alt,
                    finalFileR2Key,
                    finalCategoryId,
                    finalMetaTitle,
                    finalMetaDesc,
                    targetId,
                    activeSession.user.userId
                  )
              ]

              if (
                existing.price !== finalPrice ||
                (existing.original_price ?? null) !== normalizedOriginalPrice
              ) {
                stmts.push(
                  dbProducts
                    .prepare(
                      `DELETE FROM product_price_history
                       WHERE product_id = ?
                         AND change_reason IN ('Harga awal draf produk via MCP', 'Perubahan harga draf produk via MCP')`
                    )
                    .bind(targetId),
                  dbProducts
                    .prepare(
                      `INSERT INTO product_price_history (id, product_id, price, original_price, changed_by, change_reason)
                       VALUES (?, ?, ?, ?, ?, ?)`
                    )
                    .bind(
                      crypto.randomUUID(),
                      targetId,
                      finalPrice,
                      normalizedOriginalPrice,
                      activeSession.user.userId,
                      'Perubahan harga draf produk via MCP'
                    )
                )
              }

              const batchRes = await dbProducts.batch(stmts)
              if (!batchRes[0]?.meta?.changes) {
                return formatFriendlyToolResult(
                  {
                    success: false,
                    message:
                      'Gagal memperbarui produk karena status produk telah berubah atau sedang dalam proses kurasi.'
                  },
                  true
                )
              }

              return formatFriendlyToolResult({
                success: true,
                message: 'Draf produk digital berhasil diperbarui.',
                data: {
                  product_id: targetId,
                  id: targetId,
                  slug: finalProdSlug,
                  title: cleanTitle,
                  price: finalPrice,
                  original_price: normalizedOriginalPrice,
                  has_main_file: Boolean(finalFileR2Key),
                  status: 'draft'
                }
              })
            } catch {
              return formatFriendlyToolResult(
                {
                  success: false,
                  message: 'Terjadi kendala saat memperbarui draf produk.'
                },
                true
              )
            }
          }
        )

        // Tool: Ambil Detail Lengkap Draf Produk Digital
        server.registerTool(
          'get_draft_product_detail',
          {
            title: 'Lihat Detail & Berkas Draf Produk Digital',
            description:
              'Mengambil informasi lengkap draf produk digital termasuk judul, deskripsi, harga, kategori, gambar sampul, gambar detail, kunci berkas materi .zip, serta catatan kurasi/revisi berdasarkan ID maupun slug.',
            inputSchema: z.object({
              product_id: z.string().optional().describe('ID atau slug draf produk yang ingin dibaca'),
              id: z.string().optional().describe('Alias untuk product_id'),
              slug: z.string().optional().describe('Slug draf produk yang ingin dibaca (alternatif dari product_id)'),
              token: z
                .string()
                .optional()
                .describe('Token autentikasi MCP Seller Anda (ag_seller_...) jika belum ada di header')
            })
          },
          async ({ product_id, id, slug, token }) => {
            const lookupKey = (product_id || id || slug || '').trim()
            if (!lookupKey) {
              return formatFriendlyToolResult(
                {
                  success: false,
                  message: 'Parameter product_id, id, atau slug wajib diisi untuk melihat detail draf produk.'
                },
                true
              )
            }
            const activeSession = await resolveActiveSession(token)
            if (!activeSession) {
              return formatFriendlyToolResult(
                {
                  success: false,
                  message:
                    'Akses ditolak: Membaca draf produk memerlukan token MCP akun Seller Asisten Guru Anda. Silakan hubungkan akun Anda atau sertakan token akun Anda (ag_seller_...).'
                },
                true
              )
            }
            if (!activeSession.effective.canCreateProducts || activeSession.user.userId === 'super_admin') {
              return formatFriendlyToolResult({ success: false, message: 'Akses ditolak.' }, true)
            }

            try {
              const dbProducts = env.DB_PRODUCTS || env.DB
              const row = await dbProducts
                .prepare(
                  `SELECT p.id, p.slug, p.title, p.description, p.price, p.original_price,
                          p.cover_image_key, p.cover_image_alt,
                          p.detail_image_1_key, p.detail_image_1_alt,
                          p.detail_image_2_key, p.detail_image_2_alt,
                          p.detail_image_3_key, p.detail_image_3_alt,
                          p.file_r2_key, p.status, p.author_id, p.category_id,
                          p.meta_title, p.meta_description,
                          p.review_notes, p.created_at, p.updated_at,
                          c.name as category_name, c.slug as category_slug
                   FROM products p
                   LEFT JOIN categories c ON p.category_id = c.id
                   WHERE p.id = ? OR p.slug = ?
                   ORDER BY CASE WHEN p.author_id = ? THEN 0 ELSE 1 END
                   LIMIT 1`
                )
                .bind(lookupKey, lookupKey, activeSession.user.userId)
                .first<any>()

              if (!row) {
                return formatFriendlyToolResult(
                  { success: false, message: 'Draf produk tidak ditemukan.' },
                  true
                )
              }

              // Anti-IDOR (Rule #3)
              if (row.author_id !== activeSession.user.userId) {
                return formatFriendlyToolResult(
                  {
                    success: false,
                    message: 'Akses ditolak. Anda hanya diizinkan membaca draf produk milik akun toko Anda sendiri.'
                  },
                  true
                )
              }

              return formatFriendlyToolResult({
                success: true,
                data: {
                  id: row.id,
                  product_id: row.id,
                  title: row.title,
                  slug: row.slug,
                  description: row.description,
                  price: row.price,
                  original_price: row.original_price,
                  category_id: row.category_id,
                  category_name: row.category_name,
                  category_slug: row.category_slug,
                  cover_image_key: row.cover_image_key,
                  cover_image_alt: row.cover_image_alt,
                  cover_image_url: row.cover_image_key ? `${activeSession.publicOrigin}/api/media/${row.cover_image_key}` : null,
                  detail_images: [
                    row.detail_image_1_key ? { key: row.detail_image_1_key, alt: row.detail_image_1_alt, url: `${activeSession.publicOrigin}/api/media/${row.detail_image_1_key}` } : null,
                    row.detail_image_2_key ? { key: row.detail_image_2_key, alt: row.detail_image_2_alt, url: `${activeSession.publicOrigin}/api/media/${row.detail_image_2_key}` } : null,
                    row.detail_image_3_key ? { key: row.detail_image_3_key, alt: row.detail_image_3_alt, url: `${activeSession.publicOrigin}/api/media/${row.detail_image_3_key}` } : null
                  ].filter(Boolean),
                  file_r2_key: row.file_r2_key,
                  has_main_file: Boolean(row.file_r2_key),
                  meta_title: row.meta_title,
                  meta_description: row.meta_description,
                  status: row.status,
                  can_edit_via_mcp: row.status === 'draft' || row.status === 'needs_revision',
                  review_notes: row.review_notes,
                  curation_notes: row.review_notes,
                  created_at: row.created_at,
                  updated_at: row.updated_at
                }
              })
            } catch {
              return formatFriendlyToolResult(
                { success: false, message: 'Terjadi kendala saat membaca detail draf produk.' },
                true
              )
            }
          }
        )

        // Tool: Lihat Daftar Draf Produk Milik Sendiri
        server.registerTool(
          'get_my_product_drafts',
          {
            title: 'Lihat Daftar Draf Produk Saya',
            description: 'Menampilkan daftar draf produk digital milik akun toko Anda beserta ID (product_id), slug, harga, status, dan catatan kurasi.',
            inputSchema: z.object({
              limit: z.number().int().min(1).max(50).optional().default(15),
              token: z
                .string()
                .optional()
                .describe('Token autentikasi MCP Seller Anda (ag_seller_...) jika belum ada di header')
            })
          },
          async ({ limit, token }) => {
            const activeSession = await resolveActiveSession(token)
            if (!activeSession) {
              return formatFriendlyToolResult(
                {
                  success: false,
                  message:
                    'Akses ditolak: Melihat draf produk memerlukan token MCP akun Seller Asisten Guru Anda. Silakan hubungkan akun Anda atau sertakan token akun Anda (ag_seller_...).'
                },
                true
              )
            }
            if (!activeSession.effective.canCreateProducts) {
              return formatFriendlyToolResult({ success: false, message: 'Akses ditolak.' }, true)
            }

            try {
              const dbProducts = env.DB_PRODUCTS || env.DB
              const rows = await dbProducts
                .prepare(
                  `SELECT id, title, slug, price, original_price, category_id, status,
                          cover_image_key, file_r2_key, meta_title, meta_description,
                          review_notes, created_at, updated_at
                   FROM products
                   WHERE author_id = ?
                   ORDER BY updated_at DESC
                   LIMIT ?`
                )
                .bind(activeSession.user.userId, Math.min(50, Math.max(1, limit || 15)))
                .all()

              const sanitizedDrafts = ((rows.results || []) as Record<string, any>[]).map((d) => ({
                ...d,
                product_id: d.id,
                can_edit_via_mcp: d.status === 'draft' || d.status === 'needs_revision',
                title: d.title ? stripHtml(String(d.title)).slice(0, 255) : '',
                rejection_reason: d.review_notes
                  ? stripHtml(String(d.review_notes)).slice(0, 500)
                  : null,
                review_notes: d.review_notes
                  ? stripHtml(String(d.review_notes)).slice(0, 500)
                  : null
              }))

              return formatFriendlyToolResult({
                success: true,
                total_returned: sanitizedDrafts.length,
                drafts: sanitizedDrafts
              })
            } catch {
              return formatFriendlyToolResult(
                {
                  success: false,
                  message: 'Gagal memuat daftar draf produk Anda.'
                },
                true
              )
            }
          }
        )
      }

      return server
    },
    {
      route: '/mcp',
      corsOptions: false,
      allowedOriginHostnames: [
        'asisten-guru.id',
        'seo.asisten-guru.id',
        'mitra.asisten-guru.id',
        'asisten-guru.my.id',
        'cms.asisten-guru.my.id',
        'mitra.asisten-guru.my.id',
        'claude.ai',
        'chatgpt.com',
        'chat.openai.com',
        'platform.openai.com',
        'localhost',
        '127.0.0.1',
        '[::1]'
      ],
      allowedHostnames: [
        'cms.asisten-guru.my.id',
        'asisten-guru.id',
        'asisten-guru.my.id',
        'mitra.asisten-guru.id',
        'mitra.asisten-guru.my.id',
        'seo.asisten-guru.id',
        'localhost',
        '127.0.0.1'
      ]
    }
  )
}
