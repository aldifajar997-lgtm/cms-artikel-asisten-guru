import { Hono, Context } from 'hono'
import { z } from 'zod'
import { sign, verify } from 'hono/jwt'
import { zValidator } from '@hono/zod-validator'
import { Bindings, Variables } from '../types'
import { authMiddleware, requirePermission } from '../middlewares/auth'
import { HTTPException } from 'hono/http-exception'
import xss from 'xss'
import { getPagination } from '../utils/pagination'
import { rateLimit } from '../middlewares/rate-limit'
import { lookupSlugHistory, recordSlugHistory } from '../services/notification'
import {
  MAX_SECONDARY_KEYWORDS,
  findUnauthorizedNewExternalImages
} from '../utils/content-guard'

const ALLOWED_IFRAME_HOSTS = [
  'www.youtube.com',
  'youtube.com',
  'www.youtube-nocookie.com',
  'youtube-nocookie.com',
  'player.vimeo.com',
  'vimeo.com',
  'open.spotify.com',
  'w.soundcloud.com',
  'docs.google.com',
  'drive.google.com'
]

const customWhiteList = { ...(xss as any).getDefaultWhiteList() }
Object.keys(customWhiteList).forEach((tag) => {
  customWhiteList[tag].push('style', 'class')
})
customWhiteList.iframe = ['src', 'allow', 'allowfullscreen', 'frameborder', 'scrolling', 'style', 'class']
customWhiteList.video = ['src', 'width', 'height', 'controls', 'autoplay', 'loop', 'muted', 'style', 'class']
customWhiteList.audio = ['src', 'controls', 'style', 'class']
customWhiteList.source = ['src', 'type']

export const sanitizeRichContent = (html: string): string => {
  if (!html) return '';
  // Normalisasi URL media & tautan: hilangkan host editor seo.asisten-guru.id, hilangkan skema www, dan jadikan URL absolut resmi
  const normalized = html
    .replace(/https?:\/\/www\.asisten-guru\.id(?=\/|"|'|\s|$)/gi, 'https://asisten-guru.id')
    .replace(/https?:\/\/www\.asisten-guru\.my\.id(?=\/|"|'|\s|$)/gi, 'https://asisten-guru.my.id')
    .replace(/https:\/\/seo\.asisten-guru\.id\/api\/media\//gi, 'https://cms.asisten-guru.my.id/api/media/')
    .replace(/https:\/\/seo\.asisten-guru\.id\/media\//gi, 'https://cms.asisten-guru.my.id/api/media/')
    .replace(/https?:\/\/seo\.asisten-guru\.id\/(?:blog|artikel)\//gi, 'https://asisten-guru.id/blog/')
    .replace(/https?:\/\/asisten-guru\.id\/artikel\//gi, 'https://asisten-guru.id/blog/')
    .replace(/href=["']\/(?:blog|artikel)\/([^"']+)["']/gi, 'href="https://asisten-guru.id/blog/$1"');

  return xss(normalized, {
    whiteList: customWhiteList,
    stripIgnoreTag: true,
    stripIgnoreTagBody: ['script', 'style'],
    css: false,
    onIgnoreTagAttr: (tag, name, value) => {
      // Pertahankan atribut data-* secara aman (misal: data-align, data-size dari SunEditor)
      if (name.startsWith('data-')) {
        return `${name}="${(xss as any).escapeAttrValue(value)}"`
      }
    },
    onTagAttr: (tag, name, value) => {
      if (tag === 'img' && name === 'src') {
        const trimmedSrc = value.trim()
        if (/^\s*(?:javascript|data|vbscript|file):/i.test(trimmedSrc) || trimmedSrc.includes('..')) {
          return ''
        }
        if (trimmedSrc.startsWith('/') || trimmedSrc.startsWith('./')) {
          return `${name}="${(xss as any).escapeAttrValue(trimmedSrc)}"`
        }
        try {
          const u = new URL(trimmedSrc)
          if (u.protocol === 'https:' || u.protocol === 'http:') {
            return `${name}="${(xss as any).escapeAttrValue(trimmedSrc)}"`
          }
        } catch {}
        return ''
      }
      if (tag === 'iframe' && name === 'src') {
        try {
          const u = new URL(value)
          if (u.protocol === 'https:' && ALLOWED_IFRAME_HOSTS.includes(u.hostname.toLowerCase())) {
            return `${name}="${(xss as any).escapeAttrValue(value)}"`
          }
        } catch {}
        // Hapus attribute src jika host tidak diizinkan (Audit #3)
        return ''
      }
      if ((tag === 'video' || tag === 'audio' || tag === 'source') && name === 'src') {
        try {
          if (value.startsWith('/') || value.startsWith('./')) {
            return `${name}="${(xss as any).escapeAttrValue(value)}"`
          }
          const u = new URL(value)
          if (u.protocol === 'https:' || u.protocol === 'http:') {
            return `${name}="${(xss as any).escapeAttrValue(value)}"`
          }
        } catch {}
        return ''
      }
      if (name === 'style') {
        const cleanStyle = value.replace(/javascript\s*:/gi, '').replace(/expression\s*\(/gi, '').replace(/vbscript\s*:/gi, '')
        return `${name}="${(xss as any).escapeAttrValue(cleanStyle)}"`
      }
    }
  })
}

const cleanText = (val: string) => xss(val, { whiteList: {}, stripIgnoreTag: true, stripIgnoreTagBody: ['script'] })

const posts = new Hono<{ Bindings: Bindings; Variables: Variables }>()

const slugRegex = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

async function invalidatePostListAndCategoryCaches(kv: any) {
  try {
    const listPromises: Promise<any>[] = []
    const postList = await kv.list({ prefix: 'cache:posts_list:' })
    // Batasi penghapusan hingga 50 key pertama agar tidak melebihi kuota subrequest dan delete KV
    for (const key of postList.keys.slice(0, 50)) {
      listPromises.push(kv.delete(key.name))
    }
    const catList = await kv.list({ prefix: 'cache:categories_list:' })
    for (const key of catList.keys.slice(0, 20)) {
      listPromises.push(kv.delete(key.name))
    }
    await Promise.all(listPromises)
  } catch (err) {
    console.error('Failed to invalidate post list and category caches:', err)
  }
}

// --- PUBLIC ROUTES ---

posts.get('/', async (c) => {
  const dbPosts = c.env.DB_POSTS || c.env.DB
  const { limit, offset } = getPagination(c, 10, 50)
  const categoryId = c.req.query('category_id')
  const searchQuery = c.req.query('q')
  const cursor = c.req.query('cursor')
  const sort = c.req.query('sort')
  const authorIdParam = c.req.query('author_id')
  const tagSlug = c.req.query('tag')

  // Batasi input pencarian maksimal 50 karakter untuk mencegah Cache Key Poisoning
  const safeSearchQueryRaw = searchQuery ? searchQuery.substring(0, 50) : null;
  // Sanitasi slug tag untuk mencegah Cache Key Poisoning via tag (120 sesuai schema tags)
  const safeTagSlug = tagSlug ? tagSlug.substring(0, 120).replace(/[^a-z0-9-]/g, '') : null;

  // Normalisasi Cache Key untuk mencegah Cache Key Poisoning (Storage Exhaustion Attack)
  const cacheKey = `cache:posts_list:${limit}:${offset}:${categoryId || 'any'}:${authorIdParam || 'any'}:${safeTagSlug || 'any'}:${sort || 'newest'}:${safeSearchQueryRaw || 'none'}:${cursor || 'none'}`

  const cachedData = await c.env.KV.get(cacheKey, 'json')
  if (cachedData) {
    return c.json(cachedData, 200, {
      'Cache-Control': 'public, max-age=180, stale-while-revalidate=300'
    })
  }

  // Hapus p.seo_score untuk mencegah kebocoran strategi SEO ke publik
  let baseQuery = "SELECT p.id, p.slug, p.title, p.excerpt, p.featured_image, p.featured_image_alt, p.meta_title, p.meta_description, p.reading_time_minutes, p.view_count, p.author_id, p.category_id, p.published_at, p.author_name, p.author_avatar_url, p.category_name, p.category_slug, (SELECT json_group_array(json_object('id', t.id, 'name', t.name, 'slug', t.slug)) FROM post_tags pt_sub JOIN tags t ON pt_sub.tag_id = t.id WHERE pt_sub.post_id = p.id) as tags_json FROM posts p"
  let whereClauses = ["p.status = 'published'"]
  const params: any[] = []

  if (safeSearchQueryRaw) {
    // Sanitasi FTS5 untuk menghindari error query syntax
    const safeQuery = safeSearchQueryRaw.replace(/[^a-zA-Z0-9 ]/g, '').trim()
    if (safeQuery.length > 0) {
      baseQuery += " JOIN posts_search ps ON p.id = ps.id"
      whereClauses.push("posts_search MATCH ?")
      params.push(`"${safeQuery}"*`)
    }
  }

  if (categoryId) {
    whereClauses.push("(p.category_id = ? OR p.category_id IN (SELECT id FROM categories WHERE parent_id = ?))")
    params.push(categoryId, categoryId)
  }

  if (authorIdParam) {
    whereClauses.push("p.author_id = ?")
    params.push(authorIdParam)
  }

  if (safeTagSlug) {
    baseQuery += " JOIN post_tags pt_filter ON p.id = pt_filter.post_id JOIN tags t_filter ON pt_filter.tag_id = t_filter.id"
    whereClauses.push("t_filter.slug = ?")
    params.push(safeTagSlug)
  }

  // Cursor Pagination (Keyset) lebih diprioritaskan daripada Offset
  if (cursor) {
    if (sort === 'popular') {
      whereClauses.push("p.view_count < ?")
    } else {
      whereClauses.push("p.published_at < ?")
    }
    params.push(cursor)
  }

  let finalQuery = `${baseQuery} WHERE ${whereClauses.join(' AND ')}`

  if (sort === 'popular') {
    finalQuery += ' ORDER BY p.view_count DESC, p.published_at DESC LIMIT ?'
  } else {
    finalQuery += ' ORDER BY p.published_at DESC LIMIT ?'
  }

  params.push(limit)

  if (!cursor) {
    finalQuery += " OFFSET ?"
    params.push(offset)
  }

  const results = await dbPosts.prepare(finalQuery).bind(...params).all()

  const formatted = results.results.map((r: any) => ({
    ...r,
    published_at: r.published_at || null
  }))

  const nextCursor = formatted.length === limit ? (sort === 'popular' ? formatted[formatted.length - 1].view_count : formatted[formatted.length - 1].published_at) : null

  const responseData = { data: formatted, limit, offset, next_cursor: nextCursor }

  c.executionCtx.waitUntil(c.env.KV.put(cacheKey, JSON.stringify(responseData), { expirationTtl: 180 }))

  return c.json(responseData, 200, {
    'Cache-Control': 'public, max-age=180, stale-while-revalidate=300'
  })
})

posts.get('/:slug', async (c) => {
  const dbPosts = c.env.DB_POSTS || c.env.DB
  const slug = c.req.param('slug')
  const tz = c.req.query('timezone') || 'Asia/Jakarta'

  const cacheKey = `cache:post_slug:${slug}`
  const cachedData = await c.env.KV.get(cacheKey, 'json')
  if (cachedData) {
    return c.json(cachedData, 200, {
      'Cache-Control': 'public, max-age=180, stale-while-revalidate=300'
    })
  }

  // Sertakan focus_keyword, secondary_keywords, dan word_count untuk konsumsi meta SEO & GEO oleh Hub
  const post = await dbPosts.prepare(
    "SELECT p.id, p.slug, p.title, p.excerpt, p.content, p.featured_image, p.featured_image_alt, p.featured_image_caption, p.meta_title, p.meta_description, p.focus_keyword, p.secondary_keywords, p.word_count, p.reading_time_minutes, p.view_count, p.author_id, p.category_id, p.status, p.published_at, p.created_at, p.updated_at, p.author_name, p.author_avatar_url, p.category_name, p.category_slug FROM posts p WHERE p.slug = ? AND p.status = 'published'"
  ).bind(slug).first()

  if (!post) {
    const history = await lookupSlugHistory(c.env, 'post', slug)

    if (history && history.reference_id) {
      const realPost = await dbPosts.prepare("SELECT slug FROM posts WHERE id = ? AND status = 'published'").bind(history.reference_id).first<{ slug: string }>()
      if (realPost) {
         return c.json({ is_redirect: true, new_slug: realPost.slug }, 200)
      }
    }
    throw new HTTPException(404, { message: 'Artikel tidak ditemukan.' })
  }

  let parsedSecondary: any[] = []
  if ((post as any).secondary_keywords) {
    try {
      parsedSecondary = typeof (post as any).secondary_keywords === 'string'
        ? JSON.parse((post as any).secondary_keywords)
        : (post as any).secondary_keywords
    } catch { }
  }

  const formatted = {
    ...post,
    secondary_keywords: parsedSecondary,
    published_at: (post as any).published_at || null,
    created_at: (post as any).created_at || null,
    updated_at: (post as any).updated_at || null
  }

  // Ambil tags untuk post ini
  const tags = await dbPosts.prepare(
    'SELECT t.id, t.slug, t.name FROM post_tags pt JOIN tags t ON pt.tag_id = t.id WHERE pt.post_id = ?'
  ).bind(post.id).all()

  const responseData = { ...formatted, tags: tags.results }

  c.executionCtx.waitUntil(c.env.KV.put(cacheKey, JSON.stringify(responseData), { expirationTtl: 3600 }))

  return c.json(responseData, 200, {
    'Cache-Control': 'public, max-age=180, stale-while-revalidate=300'
  })
})

posts.get('/preview/:identifier', rateLimit(100, 60, 'preview_posts'), async (c) => {
  const dbPosts = c.env.DB_POSTS || c.env.DB
  const identifier = c.req.param('identifier')
  const token = c.req.query('token')

  if (!token) throw new HTTPException(401, { message: 'Token pratinjau tidak valid atau tidak ditemukan.' })

  let payload: any;
  try {
    payload = await verify(token, c.env.JWT_SECRET, 'HS256')
    if (!payload || payload.type !== 'preview') {
      throw new Error('Invalid token type')
    }
  } catch (e) {
    throw new HTTPException(401, { message: 'Sesi pratinjau kedaluwarsa atau tidak valid.' })
  }

  // Ambil post berdasarkan payload.postId jika mode pratinjau revisi (karena slug revisi mungkin sudah diubah),
  // atau berdasarkan identifier (id/slug) untuk pratinjau reguler.
  const post = payload.useRevision
    ? await dbPosts.prepare(
        "SELECT p.id, p.slug, p.title, p.excerpt, p.content, p.featured_image, p.featured_image_alt, p.featured_image_caption, p.meta_title, p.meta_description, p.focus_keyword, p.secondary_keywords, p.seo_score, p.geo_score, p.geo_original_angle, p.geo_comprehensive, p.word_count, p.reading_time_minutes, p.view_count, p.author_id, p.category_id, p.status, p.published_at, p.created_at, p.updated_at, p.author_name, p.author_avatar_url, p.category_name, p.category_slug FROM posts p WHERE p.id = ?"
      ).bind(payload.postId).first<any>()
    : await dbPosts.prepare(
        "SELECT p.id, p.slug, p.title, p.excerpt, p.content, p.featured_image, p.featured_image_alt, p.featured_image_caption, p.meta_title, p.meta_description, p.focus_keyword, p.secondary_keywords, p.seo_score, p.geo_score, p.geo_original_angle, p.geo_comprehensive, p.word_count, p.reading_time_minutes, p.view_count, p.author_id, p.category_id, p.status, p.published_at, p.created_at, p.updated_at, p.author_name, p.author_avatar_url, p.category_name, p.category_slug FROM posts p WHERE p.id = ? OR p.slug = ?"
      ).bind(identifier, identifier).first<any>()

  if (!post) throw new HTTPException(404, { message: 'Artikel tidak ditemukan.' })

  // Verify that the token corresponds to THIS post
  if (post.id !== payload.postId) {
     throw new HTTPException(401, { message: 'Token tidak cocok dengan artikel ini.' })
  }

  let effectivePost: any = { ...post, is_revision_preview: false, revision_status: null }
  let tagsResult: any[] = []

  // Jika pratinjau diminta untuk draf pembaruan pasca-terbit (useRevision = true)
  if (payload.useRevision) {
    try {
      const activeRev = await dbPosts.prepare(
        "SELECT id, title, slug, excerpt, content, featured_image, featured_image_alt, featured_image_caption, meta_title, meta_description, focus_keyword, secondary_keywords, seo_score, geo_score, geo_original_angle, geo_comprehensive, word_count, reading_time_minutes, category_id, tag_ids, status, updated_at FROM post_revisions WHERE post_id = ? AND status IN ('draft', 'pending_review', 'revision_requested') ORDER BY updated_at DESC LIMIT 1"
      ).bind(post.id).first<any>()

      // Pastikan identifier pada URL cocok dengan id/slug artikel live ATAU slug revisi aktif
      if (identifier !== post.id && identifier !== post.slug && (!activeRev || identifier !== activeRev.slug)) {
        throw new HTTPException(401, { message: 'Token tidak cocok dengan artikel ini.' })
      }

      if (activeRev) {
        let revCatName = post.category_name
        let revCatSlug = post.category_slug
        if (activeRev.category_id && activeRev.category_id !== post.category_id) {
          const catRow = await dbPosts.prepare('SELECT name, slug FROM categories WHERE id = ?').bind(activeRev.category_id).first<{ name: string; slug: string }>()
          if (catRow) {
            revCatName = catRow.name
            revCatSlug = catRow.slug
          }
        } else if (!activeRev.category_id) {
          revCatName = null
          revCatSlug = null
        }

        effectivePost = {
          ...effectivePost,
          title: activeRev.title ?? post.title,
          slug: activeRev.slug ?? post.slug,
          excerpt: activeRev.excerpt ?? null,
          content: activeRev.content ?? null,
          featured_image: activeRev.featured_image ?? null,
          featured_image_alt: activeRev.featured_image_alt ?? null,
          featured_image_caption: activeRev.featured_image_caption ?? null,
          meta_title: activeRev.meta_title ?? null,
          meta_description: activeRev.meta_description ?? null,
          focus_keyword: activeRev.focus_keyword ?? null,
          secondary_keywords: activeRev.secondary_keywords ?? null,
          seo_score: activeRev.seo_score ?? post.seo_score,
          geo_score: activeRev.geo_score ?? post.geo_score,
          geo_original_angle: activeRev.geo_original_angle ?? post.geo_original_angle,
          geo_comprehensive: activeRev.geo_comprehensive ?? post.geo_comprehensive,
          word_count: activeRev.word_count ?? post.word_count,
          reading_time_minutes: activeRev.reading_time_minutes ?? post.reading_time_minutes,
          category_id: activeRev.category_id ?? null,
          category_name: revCatName,
          category_slug: revCatSlug,
          updated_at: activeRev.updated_at || post.updated_at,
          is_revision_preview: true,
          revision_status: activeRev.status
        }

        if (activeRev.tag_ids) {
          try {
            const parsedTagIds = JSON.parse(activeRev.tag_ids)
            if (Array.isArray(parsedTagIds) && parsedTagIds.length > 0) {
              const revTags = await dbPosts.prepare(
                'SELECT id, slug, name FROM tags WHERE id IN (SELECT value FROM json_each(?))'
              ).bind(JSON.stringify(parsedTagIds)).all()
              tagsResult = revTags.results || []
            }
          } catch {}
        }
      }
    } catch (revErr) {
      if (revErr instanceof HTTPException) throw revErr
      console.warn('[Preview Revision] Gagal memuat draf pembaruan:', revErr)
    }
  }

  if (!effectivePost.is_revision_preview) {
    const tags = await dbPosts.prepare(
      'SELECT t.id, t.slug, t.name FROM post_tags pt JOIN tags t ON pt.tag_id = t.id WHERE pt.post_id = ?'
    ).bind(post.id).all()
    tagsResult = tags.results || []
  }

  let parsedSecondary = []
  if (effectivePost.secondary_keywords) {
    try { parsedSecondary = typeof effectivePost.secondary_keywords === 'string' ? JSON.parse(effectivePost.secondary_keywords) : effectivePost.secondary_keywords } catch { }
  }

  const formatted = {
    ...effectivePost,
    secondary_keywords: parsedSecondary,
    published_at: effectivePost.published_at || null,
    created_at: effectivePost.created_at || null,
    updated_at: effectivePost.updated_at || null
  }

  return c.json({ ...formatted, tags: tagsResult }, 200, {
    'Cache-Control': 'no-store'
  })
})

posts.post('/:slug/view', rateLimit(1, 60, (c) => `post_view_${c.req.param('slug')}`), async (c) => {
  const dbPosts = c.env.DB_POSTS || c.env.DB
  const slug = c.req.param('slug')

  // Eksekusi increment secara non-blocking di background worker (waitUntil)
  // Dilindungi try-catch agar write-lock contention tidak melempar 500 error ke browser
  c.executionCtx.waitUntil((async () => {
    try {
      await dbPosts.prepare(
        "UPDATE posts SET view_count = COALESCE(view_count, 0) + 1 WHERE slug = ? AND status = 'published'"
      ).bind(slug).run()
    } catch (err) {
      console.error('Failed to increment view count for', slug, err)
    }
  })())

  return c.json({ message: 'View count bertambah.' }, 200, {
    'Cache-Control': 'no-store'
  })
})

// --- PROTECTED ROUTES (Requires Auth) ---

posts.use('*', authMiddleware)

// Helper untuk mengekstrak R2 media keys dari konten HTML dan featured image artikel
export function extractMediaKeys(content: string | null, featuredImage: string | null): string[] {
  const keys: string[] = []
  if (featuredImage) {
    const match = featuredImage.match(/\/api\/media\/([a-zA-Z0-9.\-_\/]+?)(?=["'\s>)]|$)/)
    if (match && match[1]) {
      keys.push(match[1].replace(/\/+$/, ''))
    } else if (!featuredImage.includes('/') && !featuredImage.includes(':')) {
      keys.push(featuredImage)
    }
  }
  if (content) {
    const regex = /\/api\/media\/([a-zA-Z0-9.\-_\/]+?)(?=["'\s>)]|$)/g
    let match;
    while ((match = regex.exec(content)) !== null) {
      if (match[1]) keys.push(match[1].replace(/\/+$/, ''))
    }
  }
  return [...new Set(keys)]
}

// Helper untuk membersihkan berkas media R2 yang tidak lagi digunakan oleh naskah mana pun, draf pembaruan aktif, atau produk
export async function cleanupOrphanedMediaKeys(env: any, candidateKeys: string[], excludePostId?: string, excludeProductId?: string, excludeRevisionId?: string) {
  if (!candidateKeys || candidateKeys.length === 0) return
  const uniqueCandidateKeys = Array.from(new Set(candidateKeys.filter(Boolean)))
  const dbPosts = env.DB_POSTS || env.DB
  const dbProducts = env.DB_PRODUCTS || env.DB
  const dbTransactions = env.DB_TRANSACTIONS || env.DB
  for (const orphanKey of uniqueCandidateKeys) {
    try {
      // Proteksi mutlak berkas transaksi pembelian (purchased_file_r2_key)
      if (orphanKey.startsWith('products/')) {
        const inSales = await dbTransactions.prepare(
          'SELECT 1 FROM sale_transactions WHERE purchased_file_r2_key = ? LIMIT 1'
        ).bind(orphanKey).first().catch(() => null)
        if (inSales) continue
      }

      let inOtherPostsStmt = 'SELECT id FROM posts WHERE (content LIKE ? OR featured_image LIKE ?) LIMIT 1'
      let inOtherPostsParams: any[] = [`%${orphanKey}%`, `%${orphanKey}%`]
      if (excludePostId) {
        inOtherPostsStmt = 'SELECT id FROM posts WHERE id != ? AND (content LIKE ? OR featured_image LIKE ?) LIMIT 1'
        inOtherPostsParams = [excludePostId, `%${orphanKey}%`, `%${orphanKey}%`]
      }

      let inActiveRevStmt = "SELECT id FROM post_revisions WHERE status IN ('draft', 'pending_review', 'revision_requested') AND (content LIKE ? OR featured_image LIKE ?) LIMIT 1"
      let inActiveRevParams: any[] = [`%${orphanKey}%`, `%${orphanKey}%`]
      if (excludeRevisionId) {
        inActiveRevStmt = "SELECT id FROM post_revisions WHERE id != ? AND status IN ('draft', 'pending_review', 'revision_requested') AND (content LIKE ? OR featured_image LIKE ?) LIMIT 1"
        inActiveRevParams = [excludeRevisionId, `%${orphanKey}%`, `%${orphanKey}%`]
      }

      let inProductsStmt = 'SELECT id FROM products WHERE (file_r2_key = ? OR cover_image_key = ? OR detail_image_1_key = ? OR detail_image_2_key = ? OR detail_image_3_key = ?) LIMIT 1'
      let inProductsParams: any[] = [orphanKey, orphanKey, orphanKey, orphanKey, orphanKey]
      if (excludeProductId) {
        inProductsStmt = 'SELECT id FROM products WHERE id != ? AND (file_r2_key = ? OR cover_image_key = ? OR detail_image_1_key = ? OR detail_image_2_key = ? OR detail_image_3_key = ?) LIMIT 1'
        inProductsParams = [excludeProductId, orphanKey, orphanKey, orphanKey, orphanKey, orphanKey]
      }

      const inOtherPosts = await dbPosts.prepare(inOtherPostsStmt).bind(...inOtherPostsParams).first()
      const inActiveRevisions = await dbPosts.prepare(inActiveRevStmt).bind(...inActiveRevParams).first().catch(() => null)
      const inProducts = await dbProducts.prepare(inProductsStmt).bind(...inProductsParams).first()

      if (!inOtherPosts && !inActiveRevisions && !inProducts) {
        const dbMedia = env.DB_MEDIA || env.DB
        await env.R2.delete(orphanKey).catch(() => {})
        await dbMedia.prepare('DELETE FROM media WHERE r2_key = ?').bind(orphanKey).run().catch(() => {})
        console.log('[Orphan Media Cleanup] Berhasil memusnahkan media orphan:', orphanKey)
      }
    } catch (cleanErr) {
      console.warn('[Orphan Media Cleanup] Gagal membersihkan media:', orphanKey, cleanErr)
    }
  }
}

const stripHtml = (val: string) => val ? val.replace(/<[^>]*>?/gm, '').trim() : val;

function getUserRole(user: any): 'super_admin' | 'admin' | 'editor' | 'writer' | 'other' {
  if (user.role === 'super_admin' || user.id === 'super_admin') return 'super_admin'
  const roleName = String(user.role || '').toLowerCase()
  if (roleName.includes('super admin') || roleName.includes('super_admin') || roleName.includes('role-super-admin')) return 'super_admin'
  if (roleName.includes('admin') || roleName.includes('role-admin')) return 'admin'
  if (roleName.includes('editor') || roleName.includes('role-editor')) return 'editor'
  if (roleName.includes('writer') || roleName.includes('penulis') || roleName.includes('role-writer')) return 'writer'
  return 'other'
}

function canPublishPost(user: any): boolean {
  const role = getUserRole(user)
  if (role === 'super_admin' || role === 'admin' || role === 'editor') return true
  const permissions = user.permissions || []
  return permissions.includes('edit_any_post') || permissions.includes('publish_post')
}

const REVISION_SELECT_COLUMNS = `
  id, post_id, title, slug, excerpt, content, featured_image, featured_image_alt, featured_image_caption,
  meta_title, meta_description, focus_keyword, secondary_keywords, seo_score, geo_score,
  geo_original_angle, geo_comprehensive, word_count, reading_time_minutes, category_id, tag_ids,
  status, initiated_by, writer_summary, editor_notes, requested_by, reviewed_by, reviewed_at,
  base_version, version, created_at, updated_at
`

function formatRevisionRecord(rev: any) {
  if (!rev) return null
  let parsedSecondary: string[] = []
  if (rev.secondary_keywords) {
    try {
      const p = typeof rev.secondary_keywords === 'string' ? JSON.parse(rev.secondary_keywords) : rev.secondary_keywords
      if (Array.isArray(p)) parsedSecondary = p.filter(Boolean)
    } catch {}
  }
  let parsedTagIds: string[] = []
  if (rev.tag_ids) {
    try {
      const p = typeof rev.tag_ids === 'string' ? JSON.parse(rev.tag_ids) : rev.tag_ids
      if (Array.isArray(p)) parsedTagIds = p.filter((x: any) => typeof x === 'string' && x.trim().length > 0)
    } catch {}
  }
  return {
    ...rev,
    secondary_keywords: parsedSecondary,
    tag_ids: parsedTagIds,
    geo_original_angle: Number(rev.geo_original_angle) || 0,
    geo_comprehensive: Number(rev.geo_comprehensive) || 0,
    version: Number(rev.version) || 1,
    base_version: Number(rev.base_version) || 1
  }
}

function canViewRevision(rev: any, postAuthorId: string | null | undefined, user: any): boolean {
  if (!rev) return false
  const role = getUserRole(user)
  if (role === 'super_admin' || role === 'admin') return true
  if (role === 'editor') {
    // Tugas pembaruan yang diminta oleh Redaksi selalu terlihat oleh Editor
    if (rev.initiated_by === 'editor' || rev.requested_by) return true
    // Editor tidak dapat mengintip draf pembaruan pribadi milik penulis lain yang belum diajukan
    if (postAuthorId !== user.id && rev.status === 'draft') return false
    return true
  }
  return postAuthorId === user.id
}

async function getActivePostRevision(dbPosts: D1Database, postId: string): Promise<any | null> {
  try {
    const rev = await dbPosts.prepare(
      `SELECT ${REVISION_SELECT_COLUMNS} FROM post_revisions WHERE post_id = ? AND status IN ('draft', 'pending_review', 'revision_requested') ORDER BY updated_at DESC LIMIT 1`
    ).bind(postId).first<any>()
    return rev || null
  } catch {
    return null
  }
}

async function getPostRevisionHistory(dbPosts: D1Database, postId: string, limit = 5): Promise<any[]> {
  try {
    const res = await dbPosts.prepare(
      `SELECT id, post_id, status, initiated_by, writer_summary, editor_notes, requested_by, reviewed_by, reviewed_at, created_at, updated_at
       FROM post_revisions
       WHERE post_id = ? AND status IN ('approved', 'rejected')
       ORDER BY updated_at DESC
       LIMIT ?`
    ).bind(postId, limit).all<any>()
    return res.results || []
  } catch {
    return []
  }
}

const postSchema = z.object({
  title: z.string().trim().min(1).max(255).transform(stripHtml),
  slug: z.string().trim().min(1).max(255).regex(slugRegex, 'Slug hanya boleh berisi huruf kecil, angka, dan tanda hubung').transform(stripHtml),
  excerpt: z.string().max(500).optional().transform(v => v ? stripHtml(v) : v),
  content: z.string().max(250000, 'Konten artikel maksimal 250.000 karakter').optional().refine((val) => !val || !val.includes('data:image/'), {
    message: "Artikel mengandung gambar copy-paste (Base64). Harap hapus gambar tersebut dan gunakan fitur 'Insert Image' di editor untuk mengunggahnya."
  }),
  featured_image: z.string().max(500).optional(),
  featured_image_alt: z.string().max(255).optional().transform(v => v ? stripHtml(v) : v),
  featured_image_caption: z.string().max(255).optional().transform(v => v ? stripHtml(v) : v),
  meta_title: z.string().max(70).optional().transform(v => v ? stripHtml(v) : v),
  meta_description: z.string().max(160).optional().transform(v => v ? stripHtml(v) : v),
  focus_keyword: z.string().max(100).optional().transform(v => v ? stripHtml(v) : v),
  secondary_keywords: z.array(z.string().max(100).transform(stripHtml)).max(MAX_SECONDARY_KEYWORDS, `Maksimal ${MAX_SECONDARY_KEYWORDS} kata kunci turunan (secondary keywords) per artikel.`).optional(),
  seo_score: z.number().min(0).max(100).optional(),
  geo_score: z.number().min(0).max(100).optional(),
  geo_original_angle: z.number().min(0).max(1).optional(),
  geo_comprehensive: z.number().min(0).max(1).optional(),
  word_count: z.number().min(0).max(100000).optional(),
  reading_time_minutes: z.number().min(0).max(1000).optional(),
  category_id: z.string().max(100).optional(),
  status: z.enum(['draft', 'pending_review', 'published', 'revision']).default('draft'),
  curation_notes: z.string().max(2000, 'Catatan kurasi maksimal 2000 karakter.').optional().nullable().transform(v => v ? stripHtml(v) : v),
  version: z.number().int().min(1).optional(),
  tag_ids: z.array(z.string().max(100)).max(50, 'Maksimal 50 tag per artikel.').optional(),
  session_media_keys: z.array(z.string().max(255).regex(/^[a-zA-Z0-9.\-_]+$/, 'Format key media tidak valid')).max(50).optional()
}).superRefine((data, ctx) => {
  if (data.status === 'published' || data.status === 'pending_review') {
    const rawContentLength = data.content ? stripHtml(data.content).length : 0;
    if (rawContentLength < 50) {
      ctx.addIssue({ 
        code: z.ZodIssueCode.custom, 
        message: data.status === 'published' 
          ? 'Artikel yang dipublikasikan harus memiliki konten minimal 50 karakter.' 
          : 'Artikel yang diajukan untuk kurasi harus memiliki konten minimal 50 karakter.', 
        path: ['content'] 
      })
    }
  }
})

const isSafeFeaturedImageUrl = (val: string | null | undefined): boolean => {
  if (!val || !val.trim()) return true
  const trimmed = val.trim()
  if (/^\s*(javascript|data|vbscript|file):/i.test(trimmed) || trimmed.includes('..')) return false
  if (trimmed.startsWith('/api/media/') || /^[a-zA-Z0-9.\-_]+$/.test(trimmed)) return true
  try {
    const u = new URL(trimmed)
    return u.protocol === 'https:' || u.protocol === 'http:'
  } catch {
    return false
  }
}

const revisionBaseShape = {
  title: z.string().trim().min(1, 'Judul artikel wajib diisi.').max(255).transform(stripHtml),
  slug: z.string().trim().min(1).max(255).regex(slugRegex, 'Slug hanya boleh berisi huruf kecil, angka, dan tanda hubung').transform(stripHtml),
  excerpt: z.string().max(500).optional().nullable().transform(v => v ? stripHtml(v) : v),
  content: z.string().max(250000, 'Konten artikel maksimal 250.000 karakter').optional().nullable().refine((val) => !val || !val.includes('data:image/'), {
    message: "Artikel mengandung gambar copy-paste (Base64). Harap hapus gambar tersebut dan gunakan fitur 'Insert Image' di editor untuk mengunggahnya."
  }),
  featured_image: z.string().max(500).optional().nullable().refine(isSafeFeaturedImageUrl, {
    message: 'Format URL gambar sampul tidak valid atau tidak diizinkan.'
  }),
  featured_image_alt: z.string().max(255).optional().nullable().transform(v => v ? stripHtml(v) : v),
  featured_image_caption: z.string().max(255).optional().nullable().transform(v => v ? stripHtml(v) : v),
  meta_title: z.string().max(70).optional().nullable().transform(v => v ? stripHtml(v) : v),
  meta_description: z.string().max(160).optional().nullable().transform(v => v ? stripHtml(v) : v),
  focus_keyword: z.string().max(100).optional().nullable().transform(v => v ? stripHtml(v) : v),
  secondary_keywords: z.array(z.string().max(100).transform(stripHtml)).max(MAX_SECONDARY_KEYWORDS, `Maksimal ${MAX_SECONDARY_KEYWORDS} kata kunci turunan (secondary keywords) per artikel.`).optional(),
  seo_score: z.number().min(0).max(100).optional(),
  geo_score: z.number().min(0).max(100).optional(),
  geo_original_angle: z.number().min(0).max(1).optional(),
  geo_comprehensive: z.number().min(0).max(1).optional(),
  word_count: z.number().min(0).max(100000).optional(),
  reading_time_minutes: z.number().min(0).max(1000).optional(),
  category_id: z.string().max(100).optional().nullable(),
  status: z.enum(['draft', 'pending_review', 'revision_requested']).default('draft'),
  writer_summary: z.string().max(1000, 'Ringkasan perubahan maksimal 1000 karakter.').optional().nullable().transform(v => v ? stripHtml(v) : v),
  editor_notes: z.string().max(2000, 'Catatan redaksi maksimal 2000 karakter.').optional().nullable().transform(v => v ? stripHtml(v) : v),
  version: z.number().int().min(1).optional(),
  tag_ids: z.array(z.string().max(100)).max(50, 'Maksimal 50 tag per artikel.').optional(),
  session_media_keys: z.array(z.string().max(255).regex(/^[a-zA-Z0-9.\-_]+$/, 'Format key media tidak valid')).max(50).optional()
}

const revisionUpsertSchema = z.object(revisionBaseShape).superRefine((data, ctx) => {
  if (data.status === 'pending_review') {
    const rawContentLength = data.content ? stripHtml(data.content).length : 0
    if (rawContentLength < 50) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Pembaruan artikel yang diajukan untuk kurasi harus memiliki konten minimal 50 karakter.',
        path: ['content']
      })
    }
  }
})

const revisionApproveSchema = z.object(revisionBaseShape).partial()

const revisionRequestSchema = z.object({
  editor_notes: z.string().trim().min(5, 'Catatan instruksi pembaruan minimal 5 karakter.').max(2000, 'Catatan instruksi maksimal 2000 karakter.').transform(stripHtml)
})

const revisionRejectSchema = z.object({
  editor_notes: z.string().trim().max(2000, 'Catatan penolakan maksimal 2000 karakter.').optional().nullable().transform(v => v ? stripHtml(v) : v)
})

const revisionWithdrawSchema = z.object({
  action: z.enum(['to_draft', 'discard']).default('to_draft')
})

const unpublishRevisionSchema = z.object({
  curation_notes: z.string().trim().min(5, 'Alasan penarikan artikel untuk revisi minimal 5 karakter.').max(2000, 'Catatan maksimal 2000 karakter.').transform(stripHtml)
})

posts.get('/admin/stats', requirePermission('view_dashboard'), async (c) => {
  const dbPosts = c.env.DB_POSTS || c.env.DB
  const user = c.get('user')
  const userRole = getUserRole(user)

  let query = `
    SELECT 
      COUNT(*) as total_articles,
      COALESCE(SUM(word_count), 0) as total_words,
      COALESCE(ROUND(AVG(seo_score)), 0) as avg_score,
      COALESCE(ROUND(AVG(geo_score)), 0) as avg_geo_score,
      COALESCE(SUM(view_count), 0) as total_views,
      COALESCE(SUM(CASE WHEN status = 'published' THEN 1 ELSE 0 END), 0) as published_count,
      COALESCE(SUM(CASE WHEN status = 'pending_review' THEN 1 ELSE 0 END), 0) as pending_curation_count,
      COALESCE(SUM(CASE WHEN status = 'revision' THEN 1 ELSE 0 END), 0) as revision_count,
      COALESCE(SUM(CASE WHEN status = 'draft' THEN 1 ELSE 0 END), 0) as draft_count
    FROM posts
  `
  const params: any[] = []

  if (userRole === 'super_admin' || userRole === 'admin') {
    // Admin & Super Admin melihat semua statistik artikel
  } else if (userRole === 'editor') {
    // Editor hanya melihat statistik artikel yang diajukan penulis atau artikel miliknya sendiri
    query += " WHERE (status != 'draft' OR author_id = ?)"
    params.push(user.id)
  } else {
    // Penulis hanya melihat statistik artikel buatannya sendiri
    query += ' WHERE author_id = ?'
    params.push(user.id)
  }

  const result: any = await dbPosts.prepare(query).bind(...params).first() || {}

  // Hitung antrean pembaruan pasca-terbit (post_revisions aktif pada artikel published)
  let pendingRevisionCount = 0
  let requestedRevisionCount = 0
  try {
    let revStatsQuery = `
      SELECT
        COALESCE(SUM(CASE WHEN pr.status = 'pending_review' THEN 1 ELSE 0 END), 0) as pending_revision_count,
        COALESCE(SUM(CASE WHEN pr.status = 'revision_requested' THEN 1 ELSE 0 END), 0) as requested_revision_count
      FROM post_revisions pr
      JOIN posts p ON p.id = pr.post_id
      WHERE p.status = 'published' AND pr.status IN ('pending_review', 'revision_requested')
    `
    const revParams: any[] = []
    if (userRole !== 'super_admin' && userRole !== 'admin' && userRole !== 'editor') {
      revStatsQuery += ' AND p.author_id = ?'
      revParams.push(user.id)
    }
    const revStats = await dbPosts.prepare(revStatsQuery).bind(...revParams).first<any>()
    pendingRevisionCount = Number(revStats?.pending_revision_count) || 0
    requestedRevisionCount = Number(revStats?.requested_revision_count) || 0
  } catch {
    // Graceful fallback jika tabel post_revisions belum dimigrasi
  }

  return c.json({
    data: {
      ...result,
      pending_revision_count: pendingRevisionCount,
      requested_revision_count: requestedRevisionCount,
      pending_curation_count: (Number(result.pending_curation_count) || 0) + pendingRevisionCount,
      revision_count: (Number(result.revision_count) || 0) + requestedRevisionCount
    }
  })
})

posts.get('/admin/preview-token/:id', requirePermission('edit_post'), async (c) => {
  const dbPosts = c.env.DB_POSTS || c.env.DB
  const targetId = c.req.param('id')
  const useRevision = c.req.query('revision') === '1' || c.req.query('revision') === 'true'
  const user = c.get('user')
  const userRole = getUserRole(user)

  const existing = await dbPosts.prepare('SELECT author_id, status FROM posts WHERE id = ?').bind(targetId).first<any>()
  if (!existing) throw new HTTPException(404, { message: 'Artikel tidak ditemukan.' })

  if (userRole === 'super_admin' || userRole === 'admin') {
    // Akses preview penuh
  } else if (userRole === 'editor') {
    if (existing.author_id !== user.id && existing.status === 'draft') {
      throw new HTTPException(403, { message: 'Anda tidak berhak melihat preview draf yang belum diajukan untuk kurasi.' })
    }
    if (useRevision && existing.author_id !== user.id) {
      const activeRev = await getActivePostRevision(dbPosts, targetId!)
      if (activeRev && activeRev.status === 'draft') {
        throw new HTTPException(403, { message: 'Anda tidak berhak melihat pratinjau draf pembaruan pribadi yang belum diajukan penulis.' })
      }
    }
  } else {
    if (existing.author_id !== user.id) {
      throw new HTTPException(403, { message: 'Anda tidak berhak melihat preview artikel ini.' })
    }
  }

  // Buat JWT khusus preview valid 15 menit
  const token = await sign({
    postId: targetId,
    type: 'preview',
    useRevision: Boolean(useRevision),
    exp: Math.floor(Date.now() / 1000) + 15 * 60
  }, c.env.JWT_SECRET)

  return c.json({ data: token })
})

posts.get('/admin/all', requirePermission('view_dashboard'), async (c) => {
  const dbPosts = c.env.DB_POSTS || c.env.DB
  const user = c.get('user')
  const userRole = getUserRole(user)
  const { limit, offset } = getPagination(c, 50, 100)

  const search = c.req.query('search')
  const categoryId = c.req.query('category_id')
  const status = c.req.query('status')
  const sort = c.req.query('sort')

  let query = "SELECT posts.id, posts.slug, posts.title, posts.excerpt, posts.content, posts.featured_image, posts.featured_image_alt, posts.featured_image_caption, posts.meta_title, posts.meta_description, posts.focus_keyword, posts.secondary_keywords, posts.seo_score, posts.geo_score, posts.geo_original_angle, posts.geo_comprehensive, posts.word_count, posts.reading_time_minutes, posts.view_count, posts.author_id, posts.category_id, posts.status, posts.curation_notes, posts.version, posts.published_at, posts.created_at, posts.updated_at, posts.author_name, (CASE WHEN EXISTS (SELECT 1 FROM post_tags WHERE post_id = posts.id) THEN (SELECT json_group_array(tag_id) FROM post_tags WHERE post_id = posts.id AND tag_id IS NOT NULL) ELSE '[]' END) as tag_ids FROM posts"
  const params: any[] = []
  const conditions: string[] = []

  // Scoping Visibilitas Berdasarkan Peran
  if (userRole === 'super_admin' || userRole === 'admin') {
    // Admin & Super Admin: Melihat seluruh artikel tanpa filter
  } else if (userRole === 'editor') {
    // Editor: HANYA bisa melihat artikel yang diajukan oleh penulis (status != 'draft') ATAU artikel miliknya sendiri
    conditions.push("(posts.status != 'draft' OR posts.author_id = ?)")
    params.push(user.id)
  } else {
    // Penulis / Writer: HANYA melihat artikel miliknya sendiri
    conditions.push('posts.author_id = ?')
    params.push(user.id)
  }

  if (search) {
    conditions.push('(posts.title LIKE ? OR posts.focus_keyword LIKE ? OR posts.excerpt LIKE ?)')
    const searchPattern = `%${search}%`
    params.push(searchPattern, searchPattern, searchPattern)
  }

  if (categoryId && categoryId !== 'all') {
    conditions.push('(posts.category_id = ? OR posts.category_id IN (SELECT id FROM categories WHERE parent_id = ?))')
    params.push(categoryId, categoryId)
  }

  // Simpan kondisi & parameter dasar sebelum filter status (untuk fallback aman tanpa mismatch parameter)
  const baseConditions = [...conditions]
  const baseParams = [...params]

  if (status && status !== 'all') {
    if (status === 'pending_review') {
      conditions.push("(posts.status = 'pending_review' OR (posts.status = 'published' AND EXISTS (SELECT 1 FROM post_revisions pr WHERE pr.post_id = posts.id AND pr.status = 'pending_review')))")
    } else if (status === 'revision') {
      conditions.push("(posts.status = 'revision' OR (posts.status = 'published' AND EXISTS (SELECT 1 FROM post_revisions pr WHERE pr.post_id = posts.id AND pr.status = 'revision_requested')))")
    } else if (status === 'has_revision') {
      if (userRole === 'editor') {
        conditions.push("(posts.status = 'published' AND EXISTS (SELECT 1 FROM post_revisions pr WHERE pr.post_id = posts.id AND (pr.status IN ('pending_review', 'revision_requested') OR pr.initiated_by = 'editor' OR pr.requested_by IS NOT NULL OR (pr.status = 'draft' AND posts.author_id = ?))))")
        params.push(user.id)
      } else {
        conditions.push("(posts.status = 'published' AND EXISTS (SELECT 1 FROM post_revisions pr WHERE pr.post_id = posts.id AND pr.status IN ('draft', 'pending_review', 'revision_requested')))")
      }
    } else if (status === 'draft' || status === 'published') {
      conditions.push('posts.status = ?')
      params.push(status)
    }
  }

  if (conditions.length > 0) {
    query += ' WHERE ' + conditions.join(' AND ')
  }

  if (sort === 'oldest') {
    query += ' ORDER BY posts.created_at ASC'
  } else if (sort === 'score') {
    query += ' ORDER BY posts.seo_score DESC'
  } else if (sort === 'words') {
    query += ' ORDER BY posts.word_count DESC'
  } else if (sort === 'popular') {
    query += ' ORDER BY posts.view_count DESC'
  } else {
    query += ' ORDER BY posts.updated_at DESC, posts.created_at DESC'
  }

  query += ' LIMIT ? OFFSET ?'
  params.push(limit, offset)

  let rows: any[] = []
  try {
    const results = await dbPosts.prepare(query).bind(...params).all()
    rows = results.results || []
  } catch (queryErr: any) {
    // Fallback aman jika tabel post_revisions belum tersedia dan user memfilter status kurasi/revisi
    if (String(queryErr?.message || '').includes('post_revisions')) {
      if (status === 'has_revision') {
        rows = []
      } else {
        const fallbackConds = [...baseConditions]
        const fallbackParams = [...baseParams]
        if (status && ['draft', 'pending_review', 'published', 'revision'].includes(status)) {
          fallbackConds.push('posts.status = ?')
          fallbackParams.push(status)
        }
        let fallbackSql = "SELECT posts.id, posts.slug, posts.title, posts.excerpt, posts.content, posts.featured_image, posts.featured_image_alt, posts.featured_image_caption, posts.meta_title, posts.meta_description, posts.focus_keyword, posts.secondary_keywords, posts.seo_score, posts.geo_score, posts.geo_original_angle, posts.geo_comprehensive, posts.word_count, posts.reading_time_minutes, posts.view_count, posts.author_id, posts.category_id, posts.status, posts.curation_notes, posts.version, posts.published_at, posts.created_at, posts.updated_at, posts.author_name, (CASE WHEN EXISTS (SELECT 1 FROM post_tags WHERE post_id = posts.id) THEN (SELECT json_group_array(tag_id) FROM post_tags WHERE post_id = posts.id AND tag_id IS NOT NULL) ELSE '[]' END) as tag_ids FROM posts"
        if (fallbackConds.length > 0) fallbackSql += ' WHERE ' + fallbackConds.join(' AND ')
        fallbackSql += ' ORDER BY posts.created_at DESC LIMIT ? OFFSET ?'
        fallbackParams.push(limit, offset)
        const fallbackRes = await dbPosts.prepare(fallbackSql).bind(...fallbackParams).all()
        rows = fallbackRes.results || []
      }
    } else {
      throw queryErr
    }
  }

  // Lampirkan ringkasan revisi aktif (zero-downtime post-publish revision) per artikel
  if (rows.length > 0) {
    try {
      const postIds = rows.map((r: any) => r.id).filter(Boolean)
      const revRows = await dbPosts.prepare(
        `SELECT id, post_id, status, initiated_by, requested_by, writer_summary, editor_notes, updated_at
         FROM post_revisions
         WHERE post_id IN (SELECT value FROM json_each(?))
           AND status IN ('draft', 'pending_review', 'revision_requested')
         ORDER BY updated_at DESC`
      ).bind(JSON.stringify(postIds)).all<any>()

      const revByPost = new Map<string, any>()
      for (const rev of (revRows.results || [])) {
        if (!revByPost.has(rev.post_id)) {
          revByPost.set(rev.post_id, rev)
        }
      }

      rows = rows.map((row: any) => {
        const rev = revByPost.get(row.id)
        if (rev && canViewRevision(rev, row.author_id, user)) {
          return {
            ...row,
            active_revision_id: rev.id,
            active_revision_status: rev.status,
            active_revision_initiated_by: rev.initiated_by,
            active_revision_notes: rev.editor_notes || null,
            active_revision_summary: rev.writer_summary || null,
            active_revision_updated_at: rev.updated_at || null
          }
        }
        return {
          ...row,
          active_revision_id: null,
          active_revision_status: null,
          active_revision_initiated_by: null,
          active_revision_notes: null,
          active_revision_summary: null,
          active_revision_updated_at: null
        }
      })
    } catch {
      // Abaikan jika tabel post_revisions belum tersedia
    }
  }

  return c.json({ data: rows, limit, offset })
})

posts.get('/admin/:id', requirePermission('edit_post'), async (c) => {
  const dbPosts = c.env.DB_POSTS || c.env.DB
  const targetId = c.req.param('id')
  const user = c.get('user')
  const userRole = getUserRole(user)

  const query = `
    SELECT
      posts.id, posts.slug, posts.title, posts.excerpt, posts.content,
      posts.featured_image, posts.featured_image_alt, posts.featured_image_caption,
      posts.meta_title, posts.meta_description, posts.focus_keyword, posts.secondary_keywords,
      posts.seo_score, posts.geo_score, posts.geo_original_angle, posts.geo_comprehensive,
      posts.word_count, posts.reading_time_minutes, posts.view_count,
      posts.author_id, posts.author_name, posts.author_avatar_url,
      posts.category_id, posts.category_name, posts.category_slug,
      posts.status, posts.curation_notes, posts.version,
      posts.published_at, posts.created_at, posts.updated_at,
      (SELECT json_group_array(json_object('id', t.id, 'name', t.name, 'slug', t.slug))
       FROM post_tags pt JOIN tags t ON pt.tag_id = t.id WHERE pt.post_id = posts.id) as tags_json
    FROM posts
    WHERE posts.id = ?
  `

  const post = await dbPosts.prepare(query).bind(targetId).first<any>()

  if (!post) {
    throw new HTTPException(404, { message: 'Artikel tidak ditemukan.' })
  }

  // Otorisasi Akses Detail
  if (userRole === 'super_admin' || userRole === 'admin') {
    // Akses penuh
  } else if (userRole === 'editor') {
    // Editor dilarang melihat draf mentah penulis lain yang belum diajukan
    if (post.author_id !== user.id && post.status === 'draft') {
      throw new HTTPException(403, { message: 'Anda tidak dapat mengakses draf artikel yang belum diajukan oleh penulis untuk kurasi.' })
    }
  } else {
    // Penulis hanya boleh mengakses artikel miliknya sendiri
    if (post.author_id !== user.id) {
      throw new HTTPException(403, { message: 'Anda tidak berhak mengakses artikel ini.' })
    }
  }

  // Muat draf pembaruan aktif & riwayat revisi pasca-terbit (jika ada)
  const rawActiveRev = await getActivePostRevision(dbPosts, post.id)
  const visibleActiveRev = rawActiveRev && canViewRevision(rawActiveRev, post.author_id, user)
    ? formatRevisionRecord(rawActiveRev)
    : null
  const revisionHistory = await getPostRevisionHistory(dbPosts, post.id, 5)

  return c.json({
    data: {
      ...post,
      active_revision: visibleActiveRev,
      revision_history: revisionHistory
    }
  })
})

posts.post('/', requirePermission('create_post'), rateLimit(30, 60, 'post_write'), zValidator('json', postSchema), async (c) => {
  const dbPosts = c.env.DB_POSTS || c.env.DB
  const user = c.get('user')
  const body = c.req.valid('json')

  // Enforce pengetatan publikasi: Penulis DILARANG langsung mempublikasikan artikel
  if (body.status === 'published' && !canPublishPost(user)) {
    throw new HTTPException(403, { 
      message: 'Penulis tidak diizinkan menerbitkan artikel secara langsung. Silakan ajukan artikel untuk dikurasi oleh Editor.' 
    })
  }

  // Naskah baru tidak boleh langsung berstatus 'revision'
  if (body.status === 'revision') {
    throw new HTTPException(400, {
      message: 'Artikel baru tidak dapat langsung berstatus revisi. Simpan sebagai draf atau ajukan untuk dikurasi.'
    })
  }

  // Sanitasi HTML (Stored XSS Protection) dengan allowlist host iframe terpercaya (Audit #3)
  const cleanContent = body.content ? sanitizeRichContent(body.content) : null

  // Perketat penyematan gambar eksternal via HTML di UI CMS (hanya AI via MCP yang diizinkan menyematkan link gambar eksternal)
  if (findUnauthorizedNewExternalImages(cleanContent, []).length > 0) {
    throw new HTTPException(400, {
      message: 'Penyematan gambar melalui tautan eksternal tidak diizinkan melalui editor web. Silakan unggah gambar langsung menggunakan tombol Insert Image.'
    })
  }

  const id = crypto.randomUUID()
  const publishedAt = body.status === 'published' ? new Date().toISOString() : null
  const authorId = user.id

  // Ambil profil penulis untuk snapshot denormalisasi
  const authorInfo = await c.env.DB.prepare('SELECT name, avatar_url FROM users WHERE id = ?').bind(authorId).first<{ name: string, avatar_url: string }>()

  let categoryName: string | null = null
  let categorySlug: string | null = null
  if (body.category_id) {
    const catCheck = await dbPosts.prepare('SELECT name, slug, type FROM categories WHERE id = ?').bind(body.category_id).first<{ name: string, slug: string, type: string }>()
    if (!catCheck || (catCheck.type && catCheck.type !== 'article')) {
      throw new HTTPException(400, { message: 'Kategori yang dipilih tidak valid untuk artikel.' })
    }
    categoryName = catCheck.name
    categorySlug = catCheck.slug
  }

  try {
    const stmts = []
    stmts.push(
      dbPosts.prepare(`
        INSERT INTO posts (
          id, slug, title, excerpt, content, featured_image, featured_image_alt, featured_image_caption,
          meta_title, meta_description, focus_keyword, secondary_keywords, seo_score, geo_score, geo_original_angle, geo_comprehensive, word_count, reading_time_minutes,
          author_id, author_name, author_avatar_url, category_id, category_name, category_slug,
          status, curation_notes, published_at, version
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
      `).bind(
        id, body.slug, body.title, body.excerpt || null, cleanContent,
        body.featured_image || null, body.featured_image_alt || null, body.featured_image_caption || null,
        body.meta_title || null, body.meta_description || null,
        body.focus_keyword || null, body.secondary_keywords ? JSON.stringify(body.secondary_keywords) : null,
        body.seo_score || null, body.geo_score || null, body.geo_original_angle || 0, body.geo_comprehensive || 0, body.word_count || null, body.reading_time_minutes || null,
        authorId, authorInfo?.name || null, authorInfo?.avatar_url || null,
        body.category_id || null, categoryName, categorySlug,
        body.status, null, publishedAt
      )
    )

    if (body.tag_ids && body.tag_ids.length > 0) {
      const uniqueTagIds = Array.from(new Set(body.tag_ids.filter(Boolean)))
      const tagStmt = dbPosts.prepare('INSERT OR IGNORE INTO post_tags (post_id, tag_id) VALUES (?, ?)')
      uniqueTagIds.forEach(tagId => stmts.push(tagStmt.bind(id, tagId)))
    }

    await dbPosts.batch(stmts)

    // Pembersihan aktif berkas media orphan dari sesi penulisan yang tidak dipakai
    if (body.session_media_keys && body.session_media_keys.length > 0) {
      const activeKeys = new Set(extractMediaKeys(cleanContent, body.featured_image || null))
      const unusedSessionKeys = body.session_media_keys.filter((k: string) => !activeKeys.has(k))
      if (unusedSessionKeys.length > 0) {
        c.executionCtx.waitUntil(cleanupOrphanedMediaKeys(c.env, unusedSessionKeys, id))
      }
    }

    // Invalidasi cache KV
    c.executionCtx.waitUntil(invalidatePostListAndCategoryCaches(c.env.KV));

    return c.json({ message: 'Artikel berhasil disimpan.', id, version: 1 })
  } catch (error: any) {
    if (error.message && error.message.includes('FOREIGN KEY constraint failed')) {
      throw new HTTPException(400, { message: 'Kategori atau Tag yang dipilih tidak valid.' })
    }
    throw new HTTPException(400, { message: 'Gagal membuat artikel. Pastikan slug belum digunakan.' })
  }
})

posts.put('/:id', requirePermission('edit_post'), rateLimit(30, 60, 'post_write'), zValidator('json', postSchema), async (c) => {
  const dbPosts = c.env.DB_POSTS || c.env.DB
  const targetId = c.req.param('id')
  const user = c.get('user')
  const body = c.req.valid('json')
  const userRole = getUserRole(user)

  // Verifikasi Kepemilikan & Hak Akses
  const existing = await dbPosts.prepare('SELECT author_id, author_name, author_avatar_url, category_id, category_name, category_slug, slug, status, content, featured_image, published_at, curation_notes, version FROM posts WHERE id = ?').bind(targetId).first<any>()
  if (!existing) throw new HTTPException(404, { message: 'Artikel tidak ditemukan.' })

  // Pencegahan Race Condition: Optimistic Concurrency Control (OCC)
  const currentVersion = Number(existing.version) || 1
  if (body.version !== undefined && body.version !== null && body.version !== currentVersion) {
    throw new HTTPException(409, { 
      message: 'Naskah telah diperbarui oleh pengguna lain sejak terakhir Anda membukanya (Konflik Versi). Harap salin tulisan Anda dan muat ulang halaman agar suntingan pihak lain tidak tertimpa.' 
    })
  }

  if (userRole === 'super_admin' || userRole === 'admin') {
    // Akses penuh untuk Super Admin & Admin
  } else if (userRole === 'editor') {
    // Editor hanya boleh mengedit artikel miliknya ATAU artikel yang sudah diajukan oleh penulis (status != 'draft')
    if (existing.author_id !== user.id && existing.status === 'draft') {
      throw new HTTPException(403, { message: 'Artikel ini masih berstatus draf penulis dan belum diajukan untuk kurasi.' })
    }
    // Editor dilarang mengubah artikel penulis lain menjadi 'draft' karena akan mengunci akses Editor dan merusak antrean
    if (existing.author_id !== user.id && body.status === 'draft') {
      throw new HTTPException(400, { 
        message: 'Sebagai Editor, gunakan opsi "Minta Revisi" atau tetap simpan dalam antrean kurasi, bukan mengubah artikel penulis menjadi draf rahasia.' 
      })
    }
  } else {
    // Penulis: HANYA boleh mengedit artikel miliknya sendiri
    if (existing.author_id !== user.id) {
      throw new HTTPException(403, { message: 'Anda tidak berhak mengedit artikel milik orang lain.' })
    }
    // Penulis DILARANG mengubah status artikel ke 'published'
    if (body.status === 'published') {
      throw new HTTPException(403, { 
        message: 'Penulis tidak diizinkan menerbitkan artikel secara langsung. Silakan ajukan artikel untuk dikurasi oleh Editor.' 
      })
    }
    // Penulis DILARANG mengubah artikel yang sedang terbit secara sepihak (unpublish ke draft maupun pending_review)
    if (existing.status === 'published') {
      throw new HTTPException(403, { 
        message: 'Artikel yang telah dipublikasikan tidak dapat diubah statusnya atau ditarik kembali oleh penulis. Silakan hubungi Editor jika naskah perlu ditarik.' 
      })
    }
    // Penulis DILARANG menetapkan status 'revision' secara sepihak kecuali artikel memang sedang dalam status revisi
    if (body.status === 'revision' && existing.status !== 'revision') {
      throw new HTTPException(403, { 
        message: 'Status revisi hanya dapat ditetapkan oleh Editor atau Admin melalui proses kurasi.' 
      })
    }
  }

  // Sanitasi HTML (Stored XSS Protection) dengan allowlist host iframe terpercaya (Audit #3)
  const cleanContent = body.content ? sanitizeRichContent(body.content) : null

  // Perketat penyematan gambar eksternal baru via HTML di UI CMS (gambar eksternal yang sudah ada sebelumnya dari MCP tetap dipertahankan)
  if (findUnauthorizedNewExternalImages(cleanContent, [existing.content]).length > 0) {
    throw new HTTPException(400, {
      message: 'Penyematan gambar baru melalui tautan eksternal tidak diizinkan melalui editor web. Silakan unggah gambar langsung menggunakan tombol Insert Image.'
    })
  }
  const publishedAt = body.status === 'published' ? (existing.published_at || new Date().toISOString()) : (body.status === 'draft' ? null : existing.published_at)

  let categoryName = existing.category_name
  let categorySlug = existing.category_slug
  if (body.category_id !== undefined) {
    if (body.category_id) {
      const catCheck = await dbPosts.prepare('SELECT name, slug, type FROM categories WHERE id = ?').bind(body.category_id).first<{ name: string, slug: string, type: string }>()
      if (!catCheck || (catCheck.type && catCheck.type !== 'article')) {
        throw new HTTPException(400, { message: 'Kategori yang dipilih tidak valid untuk artikel.' })
      }
      categoryName = catCheck.name
      categorySlug = catCheck.slug
    } else {
      categoryName = null
      categorySlug = null
    }
  }

  let authorName = existing.author_name
  let authorAvatarUrl = existing.author_avatar_url
  if (!authorName && existing.author_id) {
    const authorInfo = await c.env.DB.prepare('SELECT name, avatar_url FROM users WHERE id = ?').bind(existing.author_id).first<{ name: string, avatar_url: string }>()
    if (authorInfo) {
      authorName = authorInfo.name
      authorAvatarUrl = authorInfo.avatar_url
    }
  }

  try {
    const stmts = []
    // Catatan kurasi HANYA dapat diubah oleh Editor atau Admin. Penulis dilarang memodifikasi catatan kurasi.
    let updatedCurationNotes = existing.curation_notes
    if (body.status === 'published') {
      updatedCurationNotes = null
    } else if (canPublishPost(user) && body.curation_notes !== undefined) {
      updatedCurationNotes = body.curation_notes ? stripHtml(body.curation_notes) : null
    }
    stmts.push(
      dbPosts.prepare(`
        UPDATE posts SET
          slug = ?, title = ?, excerpt = ?, content = ?, featured_image = ?,
          featured_image_alt = ?, featured_image_caption = ?,
          meta_title = ?, meta_description = ?, focus_keyword = ?, secondary_keywords = ?,
          seo_score = ?, geo_score = ?, geo_original_angle = ?, geo_comprehensive = ?, word_count = ?, reading_time_minutes = ?,
          category_id = ?, category_name = ?, category_slug = ?,
          author_name = COALESCE(?, author_name), author_avatar_url = COALESCE(?, author_avatar_url),
          status = ?, curation_notes = ?, updated_at = CURRENT_TIMESTAMP,
          published_at = ?, version = COALESCE(version, 1) + 1
        WHERE id = ? AND (version = ? OR ? IS NULL)
      `).bind(
        body.slug, body.title, body.excerpt || null, cleanContent, body.featured_image || null,
        body.featured_image_alt || null, body.featured_image_caption || null,
        body.meta_title || null, body.meta_description || null,
        body.focus_keyword || null, body.secondary_keywords ? JSON.stringify(body.secondary_keywords) : null,
        body.seo_score || null, body.geo_score || null, body.geo_original_angle || 0, body.geo_comprehensive || 0, body.word_count || null, body.reading_time_minutes || null,
        body.category_id || null, categoryName, categorySlug,
        authorName, authorAvatarUrl,
        body.status, updatedCurationNotes || null, publishedAt,
        targetId, currentVersion, body.version !== undefined ? currentVersion : null
      )
    )

    if (body.tag_ids !== undefined) {
      stmts.push(dbPosts.prepare('DELETE FROM post_tags WHERE post_id = ?').bind(targetId))
      if (body.tag_ids.length > 0) {
        const uniqueTagIds = Array.from(new Set(body.tag_ids.filter(Boolean)))
        const tagStmt = dbPosts.prepare('INSERT OR IGNORE INTO post_tags (post_id, tag_id) VALUES (?, ?)')
        uniqueTagIds.forEach(tagId => stmts.push(tagStmt.bind(targetId, tagId)))
      }
    }
    
    const batchResults = await dbPosts.batch(stmts)
    const updateResult: any = batchResults[0]

    // Jika terjadi benturan konkuren tepat di antara SELECT dan UPDATE
    if (body.version !== undefined && updateResult?.meta?.changes === 0) {
      throw new HTTPException(409, {
        message: 'Naskah telah diperbarui secara bersamaan oleh pengguna lain (Konflik Versi). Harap muat ulang halaman agar perubahan tidak tertimpa.'
      })
    }

    // Log history ke DB_LOGS jika slug berubah (Non-blocking via executionCtx)
    if (existing && existing.slug && body.slug && body.slug !== existing.slug) {
      c.executionCtx.waitUntil(recordSlugHistory(c.env, 'post', targetId, existing.slug, body.slug))
    }

    // Pembersihan aktif berkas media orphan dari sesi pengeditan maupun gambar lama yang diganti/dihapus
    const previousKeys = extractMediaKeys(existing.content, existing.featured_image)
    const candidateCleanupKeys = Array.from(new Set([...previousKeys, ...(body.session_media_keys || [])]))
    if (candidateCleanupKeys.length > 0) {
      const activeKeys = new Set(extractMediaKeys(cleanContent, body.featured_image || null))
      const unusedKeys = candidateCleanupKeys.filter((k: string) => !activeKeys.has(k))
      if (unusedKeys.length > 0) {
        c.executionCtx.waitUntil(cleanupOrphanedMediaKeys(c.env, unusedKeys, targetId))
      }
    }

    // Invalidasi cache KV
    if (existing && existing.slug) {
      c.executionCtx.waitUntil(c.env.KV.delete(`cache:post_slug:${existing.slug}`))
    }
    if (body.slug && body.slug !== existing?.slug) {
      c.executionCtx.waitUntil(c.env.KV.delete(`cache:post_slug:${body.slug}`))
    }
    c.executionCtx.waitUntil(invalidatePostListAndCategoryCaches(c.env.KV))

    return c.json({ message: 'Artikel berhasil diperbarui.', version: currentVersion + 1 })
  } catch (error: any) {
    if (error instanceof HTTPException) throw error
    if (error.message && error.message.includes('FOREIGN KEY constraint failed')) {
      throw new HTTPException(400, { message: 'Kategori atau Tag yang dipilih tidak valid.' })
    }
    throw new HTTPException(400, { message: 'Gagal memperbarui artikel. Pastikan slug belum digunakan.' })
  }
})

// ==============================================================================
// ALUR REVISI & PEMBARUAN ARTIKEL PASCA-TERBIT (ZERO-DOWNTIME STAGED REVISION)
// ==============================================================================

// 1. Ambil draf pembaruan aktif & riwayat revisi untuk satu artikel
posts.get('/:id/revision', requirePermission('edit_post'), async (c) => {
  const dbPosts = c.env.DB_POSTS || c.env.DB
  const targetId = c.req.param('id')
  const user = c.get('user')
  const userRole = getUserRole(user)

  const existing = await dbPosts.prepare(
    'SELECT id, author_id, status FROM posts WHERE id = ?'
  ).bind(targetId).first<any>()
  if (!existing) throw new HTTPException(404, { message: 'Artikel tidak ditemukan.' })

  if (userRole === 'super_admin' || userRole === 'admin') {
    // Akses penuh
  } else if (userRole === 'editor') {
    if (existing.author_id !== user.id && existing.status === 'draft') {
      throw new HTTPException(403, { message: 'Anda tidak dapat mengakses draf artikel yang belum diajukan.' })
    }
  } else {
    if (existing.author_id !== user.id) {
      throw new HTTPException(403, { message: 'Anda tidak berhak mengakses pembaruan artikel ini.' })
    }
  }

  const rawActiveRev = await getActivePostRevision(dbPosts, existing.id)
  const visibleActiveRev = rawActiveRev && canViewRevision(rawActiveRev, existing.author_id, user)
    ? formatRevisionRecord(rawActiveRev)
    : null
  const history = await getPostRevisionHistory(dbPosts, existing.id, 5)

  return c.json({
    data: visibleActiveRev,
    history
  })
})

// 2. Buat / Perbarui / Ajukan draf pembaruan pasca-terbit (Artikel live tetap tayang!)
posts.put('/:id/revision', requirePermission('edit_post'), rateLimit(30, 60, 'post_write'), zValidator('json', revisionUpsertSchema), async (c) => {
  const dbPosts = c.env.DB_POSTS || c.env.DB
  const targetId = c.req.param('id')
  const user = c.get('user')
  const body = c.req.valid('json')
  const userRole = getUserRole(user)
  const isEditorial = canPublishPost(user)

  const existingPost = await dbPosts.prepare(
    'SELECT id, author_id, slug, status, version, content FROM posts WHERE id = ?'
  ).bind(targetId).first<any>()
  if (!existingPost) throw new HTTPException(404, { message: 'Artikel tidak ditemukan.' })

  if (existingPost.status !== 'published') {
    throw new HTTPException(400, {
      message: 'Fitur draf pembaruan hanya berlaku untuk artikel yang sudah terbit. Untuk artikel draf/revisi, silakan simpan langsung pada naskah utama.'
    })
  }

  // Otorisasi & Anti-IDOR
  if (!isEditorial && existingPost.author_id !== user.id) {
    throw new HTTPException(403, { message: 'Anda tidak berhak mengajukan pembaruan untuk artikel milik orang lain.' })
  }

  // Validasi keunikan slug terhadap artikel lain
  const slugConflict = await dbPosts.prepare(
    'SELECT id FROM posts WHERE slug = ? AND id != ? LIMIT 1'
  ).bind(body.slug, targetId).first()
  if (slugConflict) {
    throw new HTTPException(400, { message: 'Slug tersebut sudah digunakan oleh artikel lain. Gunakan slug yang unik.' })
  }

  // Validasi kategori artikel
  if (body.category_id) {
    const catCheck = await dbPosts.prepare('SELECT id, type FROM categories WHERE id = ?').bind(body.category_id).first<{ id: string; type: string }>()
    if (!catCheck || (catCheck.type && catCheck.type !== 'article')) {
      throw new HTTPException(400, { message: 'Kategori yang dipilih tidak valid untuk artikel.' })
    }
  }

  const activeRev = await getActivePostRevision(dbPosts, targetId)

  // Jika Editor mencoba menyunting revisi pribadi milik penulis lain yang masih 'draft'
  if (userRole === 'editor' && existingPost.author_id !== user.id && activeRev && !canViewRevision(activeRev, existingPost.author_id, user)) {
    throw new HTTPException(403, { message: 'Draf pembaruan ini belum diajukan oleh penulis untuk dikurasi.' })
  }

  // Penulis dilarang menetapkan status 'revision_requested' kecuali memang sedang memperbaiki permintaan revisi dari Editor
  if (!isEditorial && body.status === 'revision_requested' && (!activeRev || activeRev.status !== 'revision_requested')) {
    throw new HTTPException(403, { message: 'Status instruksi pembaruan hanya dapat ditetapkan oleh Editor atau Admin.' })
  }

  // Anti-Bypass: Penulis dilarang menurunkan tugas pembaruan dari Redaksi menjadi 'draft' pribadi (mencegah menyembunyikan tugas dari Editor)
  if (!isEditorial && body.status === 'draft' && activeRev && (activeRev.status === 'revision_requested' || activeRev.initiated_by === 'editor' || Boolean(activeRev.requested_by))) {
    throw new HTTPException(403, {
      message: 'Permintaan pembaruan dari Redaksi tidak dapat diubah menjadi draf pribadi. Gunakan "Simpan Progres" atau kirimkan kembali untuk dikurasi.'
    })
  }

  // Editor dilarang mengubah draf pembaruan milik penulis lain menjadi 'draft' pribadi
  if (userRole === 'editor' && existingPost.author_id !== user.id && body.status === 'draft') {
    throw new HTTPException(400, {
      message: 'Sebagai Editor, gunakan "Kembalikan ke Penulis" atau "Simpan Evaluasi" pada antrean kurasi, bukan mengubahnya menjadi draf pribadi.'
    })
  }

  // OCC Check untuk revisi yang sudah ada
  if (activeRev && body.version !== undefined && body.version !== null) {
    const currentRevVersion = Number(activeRev.version) || 1
    if (body.version !== currentRevVersion) {
      throw new HTTPException(409, {
        message: 'Draf pembaruan telah diperbarui oleh pengguna lain sejak terakhir Anda membukanya. Harap salin suntingan Anda dan muat ulang halaman.'
      })
    }
  }

  const cleanContent = body.content ? sanitizeRichContent(body.content) : null
  if (findUnauthorizedNewExternalImages(cleanContent, [existingPost.content, activeRev?.content]).length > 0) {
    throw new HTTPException(400, {
      message: 'Penyematan gambar baru melalui tautan eksternal tidak diizinkan melalui editor web. Silakan unggah gambar langsung menggunakan tombol Insert Image.'
    })
  }
  const uniqueTagIds = body.tag_ids ? Array.from(new Set(body.tag_ids.filter(Boolean))) : (activeRev?.tag_ids ? JSON.parse(activeRev.tag_ids) : [])
  const secondaryKwJson = body.secondary_keywords ? JSON.stringify(body.secondary_keywords) : null
  const tagIdsJson = JSON.stringify(uniqueTagIds)

  // Penulis tidak boleh mengubah editor_notes
  const finalEditorNotes = isEditorial && body.editor_notes !== undefined
    ? (body.editor_notes || null)
    : (activeRev?.editor_notes || null)

  // Pertahankan writer_summary sebelumnya jika tidak dikirim ulang
  const finalWriterSummary = body.writer_summary !== undefined
    ? (body.writer_summary || null)
    : (activeRev?.writer_summary || null)

  try {
    if (activeRev) {
      const currentRevVersion = Number(activeRev.version) || 1
      const res = await dbPosts.prepare(`
        UPDATE post_revisions SET
          title = ?, slug = ?, excerpt = ?, content = ?,
          featured_image = ?, featured_image_alt = ?, featured_image_caption = ?,
          meta_title = ?, meta_description = ?, focus_keyword = ?, secondary_keywords = ?,
          seo_score = ?, geo_score = ?, geo_original_angle = ?, geo_comprehensive = ?,
          word_count = ?, reading_time_minutes = ?, category_id = ?, tag_ids = ?,
          status = ?, writer_summary = ?, editor_notes = ?,
          updated_at = CURRENT_TIMESTAMP, version = COALESCE(version, 1) + 1
        WHERE id = ? AND (version = ? OR ? IS NULL)
      `).bind(
        body.title, body.slug, body.excerpt || null, cleanContent,
        body.featured_image || null, body.featured_image_alt || null, body.featured_image_caption || null,
        body.meta_title || null, body.meta_description || null, body.focus_keyword || null, secondaryKwJson,
        body.seo_score ?? null, body.geo_score ?? null, body.geo_original_angle ?? 0, body.geo_comprehensive ?? 0,
        body.word_count ?? null, body.reading_time_minutes ?? null, body.category_id || null, tagIdsJson,
        body.status, finalWriterSummary, finalEditorNotes,
        activeRev.id, currentRevVersion, body.version !== undefined ? currentRevVersion : null
      ).run()

      if (body.version !== undefined && res.meta?.changes === 0) {
        throw new HTTPException(409, {
          message: 'Draf pembaruan telah diubah secara bersamaan oleh pengguna lain. Harap muat ulang halaman.'
        })
      }

      // Bersihkan media orphan dari revisi sebelumnya & sesi unggah (dengan melindungi live posts & revisi lain)
      const prevRevKeys = extractMediaKeys(activeRev.content, activeRev.featured_image)
      const candidateKeys = Array.from(new Set([...prevRevKeys, ...(body.session_media_keys || [])]))
      if (candidateKeys.length > 0) {
        const activeKeys = new Set(extractMediaKeys(cleanContent, body.featured_image || null))
        const unusedKeys = candidateKeys.filter((k) => !activeKeys.has(k))
        if (unusedKeys.length > 0) {
          c.executionCtx.waitUntil(cleanupOrphanedMediaKeys(c.env, unusedKeys, undefined, undefined, activeRev.id))
        }
      }

      const updated = await getActivePostRevision(dbPosts, targetId)
      return c.json({
        message: body.status === 'pending_review'
          ? 'Pembaruan artikel berhasil diajukan untuk dikurasi oleh Redaksi.'
          : 'Draf pembaruan artikel berhasil disimpan.',
        data: formatRevisionRecord(updated)
      })
    } else {
      const revId = crypto.randomUUID()
      const initiatedBy = isEditorial && existingPost.author_id !== user.id ? 'editor' : 'writer'
      await dbPosts.prepare(`
        INSERT INTO post_revisions (
          id, post_id, title, slug, excerpt, content,
          featured_image, featured_image_alt, featured_image_caption,
          meta_title, meta_description, focus_keyword, secondary_keywords,
          seo_score, geo_score, geo_original_angle, geo_comprehensive,
          word_count, reading_time_minutes, category_id, tag_ids,
          status, initiated_by, writer_summary, editor_notes,
          base_version, version
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
      `).bind(
        revId, targetId, body.title, body.slug, body.excerpt || null, cleanContent,
        body.featured_image || null, body.featured_image_alt || null, body.featured_image_caption || null,
        body.meta_title || null, body.meta_description || null, body.focus_keyword || null, secondaryKwJson,
        body.seo_score ?? null, body.geo_score ?? null, body.geo_original_angle ?? 0, body.geo_comprehensive ?? 0,
        body.word_count ?? null, body.reading_time_minutes ?? null, body.category_id || null, tagIdsJson,
        body.status, initiatedBy, finalWriterSummary, finalEditorNotes,
        Number(existingPost.version) || 1
      ).run()

      if (body.session_media_keys && body.session_media_keys.length > 0) {
        const activeKeys = new Set(extractMediaKeys(cleanContent, body.featured_image || null))
        const unusedKeys = body.session_media_keys.filter((k) => !activeKeys.has(k))
        if (unusedKeys.length > 0) {
          c.executionCtx.waitUntil(cleanupOrphanedMediaKeys(c.env, unusedKeys, undefined, undefined, revId))
        }
      }

      const created = await getActivePostRevision(dbPosts, targetId)
      return c.json({
        message: body.status === 'pending_review'
          ? 'Pembaruan artikel berhasil diajukan untuk dikurasi oleh Redaksi.'
          : 'Draf pembaruan artikel berhasil dibuat.',
        data: formatRevisionRecord(created)
      })
    }
  } catch (error: any) {
    if (error instanceof HTTPException) throw error
    if (String(error?.message || '').includes('UNIQUE constraint failed')) {
      throw new HTTPException(409, {
        message: 'Draf pembaruan untuk artikel ini baru saja dibuat di sesi lain. Harap muat ulang halaman agar perubahan Anda tidak bertabrakan.'
      })
    }
    console.error('[Revision Upsert Error]', error)
    throw new HTTPException(400, { message: 'Gagal menyimpan draf pembaruan artikel. Silakan periksa kembali isian Anda.' })
  }
})

// 3. Penulis menarik pengajuan pembaruan ke draf atau membuang draf pembaruan yang dibuat sendiri
posts.post('/:id/revision/withdraw', requirePermission('edit_post'), rateLimit(30, 60, 'post_write'), zValidator('json', revisionWithdrawSchema), async (c) => {
  const dbPosts = c.env.DB_POSTS || c.env.DB
  const targetId = c.req.param('id')
  const user = c.get('user')
  const { action } = c.req.valid('json')
  const userRole = getUserRole(user)

  const existingPost = await dbPosts.prepare(
    'SELECT id, author_id, status FROM posts WHERE id = ?'
  ).bind(targetId).first<any>()
  if (!existingPost) throw new HTTPException(404, { message: 'Artikel tidak ditemukan.' })

  if (userRole !== 'super_admin' && userRole !== 'admin' && existingPost.author_id !== user.id) {
    throw new HTTPException(403, { message: 'Anda tidak berhak menarik pembaruan artikel ini.' })
  }

  const activeRev = await getActivePostRevision(dbPosts, targetId)
  if (!activeRev) {
    throw new HTTPException(404, { message: 'Tidak ada draf pembaruan aktif untuk artikel ini.' })
  }

  if (action === 'discard') {
    // Penulis dilarang membuang tugas pembaruan yang diminta langsung oleh Editor/Admin
    if ((activeRev.initiated_by === 'editor' || Boolean(activeRev.requested_by)) && userRole !== 'super_admin' && userRole !== 'admin') {
      throw new HTTPException(403, {
        message: 'Permintaan pembaruan ini berasal dari Redaksi sehingga tidak dapat dibatalkan sepihak. Silakan lengkapi perbaikan atau hubungi Editor.'
      })
    }

    const revKeys = extractMediaKeys(activeRev.content, activeRev.featured_image)
    const delRes = await dbPosts.prepare(
      "DELETE FROM post_revisions WHERE id = ? AND status IN ('draft', 'pending_review', 'revision_requested')"
    ).bind(activeRev.id).run()
    if (!delRes.meta?.changes) {
      throw new HTTPException(409, { message: 'Status pembaruan telah berubah secara bersamaan. Harap muat ulang halaman.' })
    }
    if (revKeys.length > 0) {
      c.executionCtx.waitUntil(cleanupOrphanedMediaKeys(c.env, revKeys, undefined, undefined, activeRev.id))
    }
    return c.json({ message: 'Draf pembaruan berhasil dibatalkan. Artikel terbit tetap tidak berubah.' })
  }

  // action === 'to_draft': Tarik dari antrean kurasi kembali ke mode penyuntingan penulis
  if (activeRev.status !== 'pending_review') {
    throw new HTTPException(400, { message: 'Hanya pengajuan pembaruan yang sedang menunggu kurasi yang dapat ditarik kembali.' })
  }

  const nextStatus = activeRev.initiated_by === 'editor' || activeRev.requested_by || activeRev.editor_notes ? 'revision_requested' : 'draft'
  const updRes = await dbPosts.prepare(
    "UPDATE post_revisions SET status = ?, updated_at = CURRENT_TIMESTAMP, version = COALESCE(version, 1) + 1 WHERE id = ? AND status = 'pending_review'"
  ).bind(nextStatus, activeRev.id).run()
  if (!updRes.meta?.changes) {
    throw new HTTPException(409, { message: 'Pengajuan pembaruan telah diproses oleh Redaksi secara bersamaan. Harap muat ulang halaman.' })
  }

  const updated = await getActivePostRevision(dbPosts, targetId)
  return c.json({
    message: nextStatus === 'revision_requested'
      ? 'Pengajuan ditarik kembali ke mode perbaikan pembaruan.'
      : 'Pengajuan pembaruan berhasil ditarik kembali ke draf.',
    data: formatRevisionRecord(updated)
  })
})

// 4. Editor / Admin / Super Admin meminta pembaruan/revisi pasca-terbit ke Penulis (Artikel tetap LIVE!)
posts.post('/:id/revision/request', requirePermission('edit_post'), rateLimit(30, 60, 'post_write'), zValidator('json', revisionRequestSchema), async (c) => {
  const dbPosts = c.env.DB_POSTS || c.env.DB
  const targetId = c.req.param('id')
  const user = c.get('user')
  const { editor_notes } = c.req.valid('json')

  if (!canPublishPost(user)) {
    throw new HTTPException(403, { message: 'Hanya Editor, Admin, atau Super Admin yang dapat mengirimkan permintaan pembaruan artikel.' })
  }

  const existingPost = await dbPosts.prepare(`
    SELECT
      id, slug, title, excerpt, content, featured_image, featured_image_alt, featured_image_caption,
      meta_title, meta_description, focus_keyword, secondary_keywords, seo_score, geo_score,
      geo_original_angle, geo_comprehensive, word_count, reading_time_minutes, category_id,
      status, version
    FROM posts WHERE id = ?
  `).bind(targetId).first<any>()

  if (!existingPost) throw new HTTPException(404, { message: 'Artikel tidak ditemukan.' })
  if (existingPost.status !== 'published') {
    throw new HTTPException(400, { message: 'Permintaan pembaruan pasca-terbit hanya berlaku untuk artikel yang sedang terbit.' })
  }

  const activeRev = await getActivePostRevision(dbPosts, targetId)

  try {
    if (activeRev) {
      // Kembalikan draf pembaruan yang sedang berjalan ke penulis dengan catatan baru (pertahankan progres suntingan penulis)
      const updRes = await dbPosts.prepare(`
        UPDATE post_revisions SET
          status = 'revision_requested',
          editor_notes = ?,
          requested_by = ?,
          reviewed_by = ?,
          reviewed_at = CURRENT_TIMESTAMP,
          updated_at = CURRENT_TIMESTAMP,
          version = COALESCE(version, 1) + 1
        WHERE id = ? AND status IN ('draft', 'pending_review', 'revision_requested')
      `).bind(editor_notes, user.id, user.id, activeRev.id).run()
      if (!updRes.meta?.changes) {
        throw new HTTPException(409, { message: 'Status draf pembaruan baru saja berubah secara bersamaan. Harap muat ulang halaman.' })
      }
    } else {
      // Buat snapshot revisi baru dari konten live saat ini agar penulis dapat langsung menyunting tanpa menurunkan artikel
      const currentTags = await dbPosts.prepare('SELECT tag_id FROM post_tags WHERE post_id = ?').bind(targetId).all<any>()
      const tagIdsJson = JSON.stringify((currentTags.results || []).map((t: any) => t.tag_id).filter(Boolean))
      const revId = crypto.randomUUID()

      await dbPosts.prepare(`
        INSERT INTO post_revisions (
          id, post_id, title, slug, excerpt, content,
          featured_image, featured_image_alt, featured_image_caption,
          meta_title, meta_description, focus_keyword, secondary_keywords,
          seo_score, geo_score, geo_original_angle, geo_comprehensive,
          word_count, reading_time_minutes, category_id, tag_ids,
          status, initiated_by, writer_summary, editor_notes,
          requested_by, reviewed_by, reviewed_at, base_version, version
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'revision_requested', 'editor', NULL, ?, ?, ?, CURRENT_TIMESTAMP, ?, 1)
      `).bind(
        revId, targetId, existingPost.title, existingPost.slug, existingPost.excerpt || null, existingPost.content || null,
        existingPost.featured_image || null, existingPost.featured_image_alt || null, existingPost.featured_image_caption || null,
        existingPost.meta_title || null, existingPost.meta_description || null, existingPost.focus_keyword || null, existingPost.secondary_keywords || null,
        existingPost.seo_score ?? null, existingPost.geo_score ?? null, existingPost.geo_original_angle ?? 0, existingPost.geo_comprehensive ?? 0,
        existingPost.word_count ?? null, existingPost.reading_time_minutes ?? null, existingPost.category_id || null, tagIdsJson,
        editor_notes, user.id, user.id, Number(existingPost.version) || 1
      ).run()
    }
  } catch (error: any) {
    if (error instanceof HTTPException) throw error
    if (String(error?.message || '').includes('UNIQUE constraint failed')) {
      throw new HTTPException(409, { message: 'Permintaan pembaruan untuk artikel ini baru saja diproses di sesi lain. Harap muat ulang halaman.' })
    }
    console.error('[Revision Request Error]', error)
    throw new HTTPException(400, { message: 'Gagal mengirim permintaan pembaruan artikel. Silakan coba lagi.' })
  }

  const updated = await getActivePostRevision(dbPosts, targetId)
  return c.json({
    message: 'Permintaan pembaruan berhasil dikirim ke penulis. Artikel publik tetap aktif tayang.',
    data: formatRevisionRecord(updated)
  })
})

// 5. Editor / Admin / Super Admin menyetujui & menerbitkan draf pembaruan secara atomik ke artikel live
posts.post('/:id/revision/approve', requirePermission('edit_post'), rateLimit(30, 60, 'post_write'), zValidator('json', revisionApproveSchema), async (c) => {
  const dbPosts = c.env.DB_POSTS || c.env.DB
  const targetId = c.req.param('id')
  const user = c.get('user')
  const userRole = getUserRole(user)
  const overrides = c.req.valid('json')

  if (!canPublishPost(user)) {
    throw new HTTPException(403, { message: 'Hanya Editor, Admin, atau Super Admin yang dapat menyetujui dan menerbitkan pembaruan artikel.' })
  }

  const existingPost = await dbPosts.prepare(
    'SELECT id, author_id, author_name, author_avatar_url, category_id, category_name, category_slug, slug, status, content, featured_image, published_at, version FROM posts WHERE id = ?'
  ).bind(targetId).first<any>()
  if (!existingPost) throw new HTTPException(404, { message: 'Artikel tidak ditemukan.' })
  if (existingPost.status !== 'published') {
    throw new HTTPException(400, { message: 'Artikel ini tidak sedang dalam status terbit.' })
  }

  const activeRev = await getActivePostRevision(dbPosts, targetId)
  if (!activeRev) {
    throw new HTTPException(404, { message: 'Tidak ditemukan draf pembaruan aktif untuk disetujui.' })
  }
  if (userRole === 'editor' && existingPost.author_id !== user.id && activeRev.status === 'draft') {
    throw new HTTPException(403, { message: 'Draf pembaruan ini belum diajukan oleh penulis.' })
  }

  const currentRevVersion = Number(activeRev.version) || 1
  if (overrides.version !== undefined && overrides.version !== null && overrides.version !== currentRevVersion) {
    throw new HTTPException(409, {
      message: 'Draf pembaruan telah diubah oleh pengguna lain sejak terakhir Anda membukanya. Harap muat ulang halaman sebelum menyetujui.'
    })
  }

  const finalTitle = overrides.title ?? activeRev.title
  const finalSlug = overrides.slug ?? activeRev.slug
  const finalExcerpt = overrides.excerpt !== undefined ? overrides.excerpt : activeRev.excerpt
  const rawContent = overrides.content !== undefined ? overrides.content : activeRev.content
  const cleanContent = rawContent ? sanitizeRichContent(rawContent) : null

  if (findUnauthorizedNewExternalImages(cleanContent, [existingPost.content, activeRev.content]).length > 0) {
    throw new HTTPException(400, {
      message: 'Penyematan gambar baru melalui tautan eksternal tidak diizinkan melalui editor web. Silakan unggah gambar langsung menggunakan tombol Insert Image.'
    })
  }

  if (!finalTitle || !finalSlug) {
    throw new HTTPException(400, { message: 'Judul dan slug artikel wajib diisi sebelum menerbitkan pembaruan.' })
  }
  if (!cleanContent || stripHtml(cleanContent).length < 50) {
    throw new HTTPException(400, { message: 'Konten pembaruan artikel harus memiliki minimal 50 karakter sebelum diterbitkan.' })
  }

  // Validasi keunikan slug terhadap artikel lain
  const slugConflict = await dbPosts.prepare(
    'SELECT id FROM posts WHERE slug = ? AND id != ? LIMIT 1'
  ).bind(finalSlug, targetId).first()
  if (slugConflict) {
    throw new HTTPException(400, { message: 'Slug tersebut sudah digunakan oleh artikel lain.' })
  }

  const finalFeaturedImage = overrides.featured_image !== undefined ? overrides.featured_image : activeRev.featured_image
  const finalFeaturedAlt = overrides.featured_image_alt !== undefined ? overrides.featured_image_alt : activeRev.featured_image_alt
  const finalFeaturedCaption = overrides.featured_image_caption !== undefined ? overrides.featured_image_caption : activeRev.featured_image_caption
  const finalMetaTitle = overrides.meta_title !== undefined ? overrides.meta_title : activeRev.meta_title
  const finalMetaDesc = overrides.meta_description !== undefined ? overrides.meta_description : activeRev.meta_description
  const finalFocusKw = overrides.focus_keyword !== undefined ? overrides.focus_keyword : activeRev.focus_keyword
  const finalSecondaryKwJson = overrides.secondary_keywords !== undefined
    ? JSON.stringify(overrides.secondary_keywords)
    : (activeRev.secondary_keywords || null)
  const finalSeoScore = overrides.seo_score !== undefined ? overrides.seo_score : activeRev.seo_score
  const finalGeoScore = overrides.geo_score !== undefined ? overrides.geo_score : activeRev.geo_score
  const finalGeoOrig = overrides.geo_original_angle !== undefined ? overrides.geo_original_angle : (activeRev.geo_original_angle ?? 0)
  const finalGeoComp = overrides.geo_comprehensive !== undefined ? overrides.geo_comprehensive : (activeRev.geo_comprehensive ?? 0)
  const finalWordCount = overrides.word_count !== undefined ? overrides.word_count : activeRev.word_count
  const finalReadTime = overrides.reading_time_minutes !== undefined ? overrides.reading_time_minutes : activeRev.reading_time_minutes
  const finalCategoryId = overrides.category_id !== undefined ? overrides.category_id : activeRev.category_id

  let finalTagIds: string[] = []
  if (overrides.tag_ids !== undefined) {
    finalTagIds = Array.from(new Set(overrides.tag_ids.filter(Boolean)))
  } else if (activeRev.tag_ids) {
    try {
      const parsed = JSON.parse(activeRev.tag_ids)
      if (Array.isArray(parsed)) finalTagIds = Array.from(new Set(parsed.filter(Boolean)))
    } catch {}
  }

  let categoryName = existingPost.category_name
  let categorySlug = existingPost.category_slug
  if (finalCategoryId) {
    const catCheck = await dbPosts.prepare('SELECT name, slug, type FROM categories WHERE id = ?').bind(finalCategoryId).first<{ name: string; slug: string; type: string }>()
    if (!catCheck || (catCheck.type && catCheck.type !== 'article')) {
      throw new HTTPException(400, { message: 'Kategori yang dipilih tidak valid untuk artikel.' })
    }
    categoryName = catCheck.name
    categorySlug = catCheck.slug
  } else {
    categoryName = null
    categorySlug = null
  }

  try {
    // Guard atomik terpadu di dalam transaksi batch SQLite:
    // Semua statement HANYA bermutasi jika post masih 'published' DAN activeRev masih pada versi & status aktif yang sama.
    const revGuardSql = "EXISTS (SELECT 1 FROM post_revisions WHERE id = ? AND version = ? AND status IN ('draft', 'pending_review', 'revision_requested'))"
    const stmts: any[] = []
    stmts.push(
      dbPosts.prepare(`
        UPDATE posts SET
          slug = ?, title = ?, excerpt = ?, content = ?,
          featured_image = ?, featured_image_alt = ?, featured_image_caption = ?,
          meta_title = ?, meta_description = ?, focus_keyword = ?, secondary_keywords = ?,
          seo_score = ?, geo_score = ?, geo_original_angle = ?, geo_comprehensive = ?,
          word_count = ?, reading_time_minutes = ?,
          category_id = ?, category_name = ?, category_slug = ?,
          curation_notes = NULL,
          updated_at = CURRENT_TIMESTAMP,
          version = COALESCE(version, 1) + 1
        WHERE id = ? AND status = 'published' AND ${revGuardSql}
      `).bind(
        finalSlug, finalTitle, finalExcerpt || null, cleanContent,
        finalFeaturedImage || null, finalFeaturedAlt || null, finalFeaturedCaption || null,
        finalMetaTitle || null, finalMetaDesc || null, finalFocusKw || null, finalSecondaryKwJson,
        finalSeoScore ?? null, finalGeoScore ?? null, finalGeoOrig, finalGeoComp,
        finalWordCount ?? null, finalReadTime ?? null,
        finalCategoryId || null, categoryName, categorySlug,
        targetId, activeRev.id, currentRevVersion
      )
    )

    stmts.push(
      dbPosts.prepare(
        `DELETE FROM post_tags WHERE post_id = ? AND EXISTS (SELECT 1 FROM posts WHERE id = ? AND status = 'published') AND ${revGuardSql}`
      ).bind(targetId, targetId, activeRev.id, currentRevVersion)
    )
    if (finalTagIds.length > 0) {
      const tagStmt = dbPosts.prepare(
        `INSERT OR IGNORE INTO post_tags (post_id, tag_id)
         SELECT ?, ? WHERE EXISTS (SELECT 1 FROM posts WHERE id = ? AND status = 'published') AND ${revGuardSql}`
      )
      finalTagIds.forEach(tagId => stmts.push(tagStmt.bind(targetId, tagId, targetId, activeRev.id, currentRevVersion)))
    }

    stmts.push(
      dbPosts.prepare(`
        UPDATE post_revisions SET
          title = ?, slug = ?, excerpt = ?, content = ?,
          featured_image = ?, featured_image_alt = ?, featured_image_caption = ?,
          meta_title = ?, meta_description = ?, focus_keyword = ?, secondary_keywords = ?,
          seo_score = ?, geo_score = ?, geo_original_angle = ?, geo_comprehensive = ?,
          word_count = ?, reading_time_minutes = ?, category_id = ?, tag_ids = ?,
          status = 'approved',
          reviewed_by = ?, reviewed_at = CURRENT_TIMESTAMP,
          updated_at = CURRENT_TIMESTAMP,
          version = COALESCE(version, 1) + 1
        WHERE id = ? AND version = ? AND status IN ('draft', 'pending_review', 'revision_requested')
          AND EXISTS (SELECT 1 FROM posts WHERE id = ? AND status = 'published')
      `).bind(
        finalTitle, finalSlug, finalExcerpt || null, cleanContent,
        finalFeaturedImage || null, finalFeaturedAlt || null, finalFeaturedCaption || null,
        finalMetaTitle || null, finalMetaDesc || null, finalFocusKw || null, finalSecondaryKwJson,
        finalSeoScore ?? null, finalGeoScore ?? null, finalGeoOrig, finalGeoComp,
        finalWordCount ?? null, finalReadTime ?? null, finalCategoryId || null, JSON.stringify(finalTagIds),
        user.id, activeRev.id, currentRevVersion, targetId
      )
    )

    const batchResults = await dbPosts.batch(stmts)
    const postUpdateRes: any = batchResults[0]
    const revUpdateRes: any = batchResults[batchResults.length - 1]
    if (!postUpdateRes?.meta?.changes || !revUpdateRes?.meta?.changes) {
      throw new HTTPException(409, {
        message: 'Draf pembaruan atau status artikel baru saja diubah secara bersamaan oleh pengguna lain. Harap muat ulang halaman sebelum menyetujui.'
      })
    }

    // Catat riwayat pengalihan 301 jika slug berubah
    if (existingPost.slug && finalSlug && finalSlug !== existingPost.slug) {
      c.executionCtx.waitUntil(recordSlugHistory(c.env, 'post', targetId, existingPost.slug, finalSlug))
    }

    // Bersihkan media orphan dari versi live lama & draf revisi yang tidak lagi terpakai di versi baru
    const oldLiveKeys = extractMediaKeys(existingPost.content, existingPost.featured_image)
    const oldRevKeys = extractMediaKeys(activeRev.content, activeRev.featured_image)
    const candidateCleanupKeys = Array.from(new Set([...oldLiveKeys, ...oldRevKeys, ...(overrides.session_media_keys || [])]))
    if (candidateCleanupKeys.length > 0) {
      const activeKeys = new Set(extractMediaKeys(cleanContent, finalFeaturedImage || null))
      const unusedKeys = candidateCleanupKeys.filter((k) => !activeKeys.has(k))
      if (unusedKeys.length > 0) {
        c.executionCtx.waitUntil(cleanupOrphanedMediaKeys(c.env, unusedKeys, targetId, undefined, activeRev.id))
      }
    }

    // Invalidasi cache KV segera agar pembaruan langsung tampil di publik
    if (existingPost.slug) {
      c.executionCtx.waitUntil(c.env.KV.delete(`cache:post_slug:${existingPost.slug}`))
    }
    if (finalSlug && finalSlug !== existingPost.slug) {
      c.executionCtx.waitUntil(c.env.KV.delete(`cache:post_slug:${finalSlug}`))
    }
    c.executionCtx.waitUntil(invalidatePostListAndCategoryCaches(c.env.KV))

    return c.json({
      message: 'Pembaruan artikel berhasil disetujui dan langsung diterbitkan ke publik.',
      version: (Number(existingPost.version) || 1) + 1
    })
  } catch (error: any) {
    if (error instanceof HTTPException) throw error
    if (String(error?.message || '').includes('FOREIGN KEY constraint failed')) {
      throw new HTTPException(400, { message: 'Kategori atau Tag yang dipilih tidak valid.' })
    }
    console.error('[Revision Approve Error]', error)
    throw new HTTPException(400, { message: 'Gagal menyetujui pembaruan artikel. Pastikan slug dan kategori valid.' })
  }
})

// 6. Editor / Admin / Super Admin menolak / membatalkan usulan pembaruan (Artikel live tetap utuh)
posts.post('/:id/revision/reject', requirePermission('edit_post'), rateLimit(30, 60, 'post_write'), zValidator('json', revisionRejectSchema), async (c) => {
  const dbPosts = c.env.DB_POSTS || c.env.DB
  const targetId = c.req.param('id')
  const user = c.get('user')
  const userRole = getUserRole(user)
  const { editor_notes } = c.req.valid('json')

  if (!canPublishPost(user)) {
    throw new HTTPException(403, { message: 'Hanya Editor, Admin, atau Super Admin yang dapat menolak usulan pembaruan.' })
  }

  const existingPost = await dbPosts.prepare('SELECT id, author_id, status FROM posts WHERE id = ?').bind(targetId).first<any>()
  if (!existingPost) throw new HTTPException(404, { message: 'Artikel tidak ditemukan.' })

  const activeRev = await getActivePostRevision(dbPosts, targetId)
  if (!activeRev) {
    throw new HTTPException(404, { message: 'Tidak ada draf pembaruan aktif untuk ditolak.' })
  }
  if (userRole === 'editor' && existingPost.author_id !== user.id && !canViewRevision(activeRev, existingPost.author_id, user)) {
    throw new HTTPException(403, { message: 'Draf pembaruan ini belum diajukan oleh penulis.' })
  }

  const revKeys = extractMediaKeys(activeRev.content, activeRev.featured_image)

  const rejectRes = await dbPosts.prepare(`
    UPDATE post_revisions SET
      status = 'rejected',
      editor_notes = COALESCE(?, editor_notes),
      reviewed_by = ?,
      reviewed_at = CURRENT_TIMESTAMP,
      updated_at = CURRENT_TIMESTAMP,
      version = COALESCE(version, 1) + 1
    WHERE id = ? AND status IN ('draft', 'pending_review', 'revision_requested')
  `).bind(editor_notes || null, user.id, activeRev.id).run()

  if (!rejectRes.meta?.changes) {
    throw new HTTPException(409, { message: 'Usulan pembaruan telah diproses secara bersamaan di sesi lain. Harap muat ulang halaman.' })
  }

  // Bersihkan media yang hanya diunggah untuk revisi yang ditolak (melindungi media di artikel live)
  if (revKeys.length > 0) {
    c.executionCtx.waitUntil(cleanupOrphanedMediaKeys(c.env, revKeys, undefined, undefined, activeRev.id))
  }

  return c.json({ message: 'Usulan pembaruan telah ditolak. Artikel yang sedang tayang tetap utuh.' })
})

// 7. Opsi Darurat Editor / Admin / Super Admin: Tarik artikel dari publikasi (Unpublish) ke status Revisi
posts.post('/:id/unpublish-revision', requirePermission('edit_post'), rateLimit(20, 60, 'post_write'), zValidator('json', unpublishRevisionSchema), async (c) => {
  const dbPosts = c.env.DB_POSTS || c.env.DB
  const targetId = c.req.param('id')
  const user = c.get('user')
  const { curation_notes } = c.req.valid('json')

  if (!canPublishPost(user)) {
    throw new HTTPException(403, { message: 'Hanya Editor, Admin, atau Super Admin yang dapat menarik artikel dari publikasi.' })
  }

  const existingPost = await dbPosts.prepare(
    'SELECT id, slug, status, version FROM posts WHERE id = ?'
  ).bind(targetId).first<any>()
  if (!existingPost) throw new HTTPException(404, { message: 'Artikel tidak ditemukan.' })
  if (existingPost.status !== 'published') {
    throw new HTTPException(400, { message: 'Hanya artikel yang sedang terbit yang dapat ditarik ke status revisi.' })
  }

  const stmts: any[] = [
    dbPosts.prepare(`
      UPDATE posts SET
        status = 'revision',
        curation_notes = ?,
        updated_at = CURRENT_TIMESTAMP,
        version = COALESCE(version, 1) + 1
      WHERE id = ? AND status = 'published'
    `).bind(curation_notes, targetId)
  ]

  // Tutup draf pembaruan pasca-terbit aktif jika ada karena naskah utama kini terbuka langsung untuk revisi
  let closedRevMediaKeys: string[] = []
  let closedRevId: string | undefined
  try {
    const activeRev = await getActivePostRevision(dbPosts, targetId)
    if (activeRev) {
      closedRevId = activeRev.id
      closedRevMediaKeys = extractMediaKeys(activeRev.content, activeRev.featured_image)
      stmts.push(
        dbPosts.prepare(`
          UPDATE post_revisions SET
            status = 'rejected',
            editor_notes = ?,
            reviewed_by = ?,
            reviewed_at = CURRENT_TIMESTAMP,
            updated_at = CURRENT_TIMESTAMP
          WHERE id = ? AND status IN ('draft', 'pending_review', 'revision_requested')
        `).bind(`Artikel ditarik dari publikasi untuk revisi penuh: ${curation_notes}`, user.id, activeRev.id)
      )
    }
  } catch {}

  const batchResults = await dbPosts.batch(stmts)
  const unpubRes: any = batchResults[0]
  if (!unpubRes?.meta?.changes) {
    throw new HTTPException(409, { message: 'Status artikel telah berubah secara bersamaan. Harap muat ulang halaman.' })
  }

  // Bersihkan media yang hanya ada di draf pembaruan yang ditutup (melindungi media artikel utama)
  if (closedRevMediaKeys.length > 0) {
    c.executionCtx.waitUntil(cleanupOrphanedMediaKeys(c.env, closedRevMediaKeys, undefined, undefined, closedRevId))
  }

  // Segera hapus cache KV publik agar artikel bermasalah langsung tidak tampil
  if (existingPost.slug) {
    c.executionCtx.waitUntil(c.env.KV.delete(`cache:post_slug:${existingPost.slug}`))
  }
  c.executionCtx.waitUntil(invalidatePostListAndCategoryCaches(c.env.KV))

  return c.json({
    message: 'Artikel berhasil ditarik dari publikasi dan dikembalikan ke penulis dengan status Perlu Revisi.',
    version: (Number(existingPost.version) || 1) + 1
  })
})

posts.delete('/:id', rateLimit(30, 60, 'post_write'), async (c) => {
  const dbPosts = c.env.DB_POSTS || c.env.DB
  const targetId = c.req.param('id')
  const user = c.get('user')
  const userRole = getUserRole(user)
  const permissions = user.permissions || []

  // Hanya Super Admin, Admin, atau pengguna dengan hak 'delete_post' atau 'edit_post' (penulis/editor) yang dapat memproses hapus artikel
  const hasDeletePerm = userRole === 'super_admin' || userRole === 'admin' || permissions.includes('delete_post')
  const hasEditPerm = permissions.includes('edit_post') || userRole === 'writer' || userRole === 'editor'
  if (!hasDeletePerm && !hasEditPerm) {
    throw new HTTPException(403, { message: 'Anda tidak memiliki hak akses untuk menghapus artikel.' })
  }

  // Selalu cek keberadaan resource terlebih dahulu
  const existing = await dbPosts.prepare('SELECT author_id, slug, status, content, featured_image FROM posts WHERE id = ?').bind(targetId).first<any>()
  if (!existing) {
    throw new HTTPException(404, { message: 'Artikel tidak ditemukan.' })
  }

  if (userRole === 'super_admin' || userRole === 'admin') {
    // Admin & Super Admin berhak menghapus artikel siapa pun
  } else {
    // Editor maupun Penulis HANYA berhak menghapus artikel miliknya sendiri
    if (existing.author_id !== user.id) {
      throw new HTTPException(403, { message: 'Anda hanya dapat menghapus artikel yang Anda buat sendiri.' })
    }
    // Penulis dilarang menghapus artikel yang telah terbit (harus melalui Admin/Super Admin untuk menjaga indeks SEO)
    if (existing.status === 'published' && !permissions.includes('delete_post')) {
      throw new HTTPException(403, { 
        message: 'Artikel yang telah dipublikasikan tidak dapat dihapus secara sepihak oleh penulis. Silakan hubungi Redaksi atau Admin jika artikel perlu diturunkan.' 
      })
    }
  }

  let revMediaKeys: string[] = []
  try {
    const revRows = await dbPosts.prepare('SELECT content, featured_image FROM post_revisions WHERE post_id = ?').bind(targetId).all<any>()
    for (const r of (revRows.results || [])) {
      revMediaKeys.push(...extractMediaKeys(r.content, r.featured_image))
    }
  } catch {}

  const mediaKeys = Array.from(new Set([...extractMediaKeys(existing.content, existing.featured_image), ...revMediaKeys]))

  const deleteStmts: any[] = [
    dbPosts.prepare('DELETE FROM post_tags WHERE post_id = ?').bind(targetId),
    dbPosts.prepare('DELETE FROM posts WHERE id = ?').bind(targetId)
  ]
  try {
    await dbPosts.prepare('DELETE FROM post_revisions WHERE post_id = ?').bind(targetId).run()
  } catch {}
  await dbPosts.batch(deleteStmts)

  // Pembersihan aktif berkas media orphan dari artikel yang dihapus
  if (mediaKeys.length > 0) {
    c.executionCtx.waitUntil(cleanupOrphanedMediaKeys(c.env, mediaKeys, targetId))
  }

  if (existing.slug) {
    c.executionCtx.waitUntil(c.env.KV.delete(`cache:post_slug:${existing.slug}`))
  }
  c.executionCtx.waitUntil(invalidatePostListAndCategoryCaches(c.env.KV))

  return c.json({ message: 'Artikel berhasil dihapus.' })
})

export default posts
