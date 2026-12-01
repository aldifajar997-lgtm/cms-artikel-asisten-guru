import { Hono } from 'hono'
import { z } from 'zod'
import { zValidator } from '@hono/zod-validator'
import { Bindings, Variables } from '../types'
import { rateLimit } from '../middlewares/rate-limit'
import { authMiddleware, requirePermission } from '../middlewares/auth'
import { getSafeFrontendUrl } from '../utils/url'
import { getProductsDb, getEligibleSellerIdsJson } from '../utils/products-db'

const seo = new Hono<{ Bindings: Bindings; Variables: Variables }>()

const escapeXml = (str: string) =>
  str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&apos;')


/**
 * Format tanggal dari database ke ISO-8601 komplit.
 * Return null jika input null atau format tidak valid (fix M7: jangan fake date).
 */
const formatDate = (dateStr: string | null): string | null => {
  if (!dateStr) return null
  try {
    const d = new Date(dateStr)
    if (isNaN(d.getTime())) return null
    return d.toISOString().split('.')[0] + '+00:00'
  } catch (e) {
    return null
  }
}

const SITEMAP_PAGE_SIZE = 1000

// Fix L1: Tidak ekspos informasi "CMS Backend API" + fix L6: tambah Cache-Control
seo.get('/', (c) => {
  return c.text('OK', 200, {
    'Cache-Control': 'public, max-age=60'
  })
})

// --- SITEMAP INDEX (fix H2: pagination untuk >1000 konten) ---
seo.get('/sitemap.xml', async (c) => {
  const frontendUrl = escapeXml(getSafeFrontendUrl(c.env.HUB_URL || c.env.FRONTEND_URL))

  try {
    const dbPosts = c.env.DB_POSTS || c.env.DB
    const postCount = await dbPosts.prepare(
      "SELECT COUNT(*) as count FROM posts WHERE status = 'published'"
    ).first<{ count: number }>()

    const dbProducts = getProductsDb(c.env)
    const eligibleSellersJson = await getEligibleSellerIdsJson(c.env)
    const productCount = await dbProducts.prepare(
      `SELECT COUNT(*) as count 
       FROM products p 
       WHERE p.status = 'published' 
         AND p.author_id IN (SELECT value FROM json_each(?))`
    ).bind(eligibleSellersJson).first<{ count: number }>()

    const totalPostPages = Math.max(1, Math.ceil((postCount?.count || 0) / SITEMAP_PAGE_SIZE))
    const totalProductPages = Math.max(1, Math.ceil((productCount?.count || 0) / SITEMAP_PAGE_SIZE))

    let sitemaps = ''
    for (let i = 1; i <= totalPostPages; i++) {
      sitemaps += `
  <sitemap>
    <loc>${frontendUrl}/sitemap-posts-${i}.xml</loc>
  </sitemap>`
    }

    for (let i = 1; i <= totalProductPages; i++) {
      sitemaps += `
  <sitemap>
    <loc>${frontendUrl}/sitemap-products-${i}.xml</loc>
  </sitemap>`
    }

    sitemaps += `
  <sitemap>
    <loc>${frontendUrl}/sitemap-taxonomy.xml</loc>
  </sitemap>`

    sitemaps += `
  <sitemap>
    <loc>${frontendUrl}/sitemap-authors.xml</loc>
  </sitemap>`

    sitemaps += `
  <sitemap>
    <loc>https://mitra.asisten-guru.id/sitemap.xml</loc>
  </sitemap>`

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${sitemaps}
</sitemapindex>`

    return c.text(xml, 200, {
      'Content-Type': 'application/xml',
      'Cache-Control': 'public, max-age=3600'
    })
  } catch {
    return c.text('', 503, { 'Retry-After': '3600' })
  }
})

// --- SUB-SITEMAP: Posts (paginated) ---
seo.get('/sitemap-posts-*', async (c) => {
  const path = c.req.path
  // Ekstrak angka dari /sitemap-posts-1.xml (di-anchor ketat tanpa celah karakter tambahan)
  const match = path.match(/^\/sitemap-posts-(\d+)\.xml$/)
  if (!match) {
    return c.text('Not found', 404)
  }

  const pageRaw = parseInt(match[1])
  const page = isNaN(pageRaw) || pageRaw < 1 ? 1 : pageRaw
  const offset = (page - 1) * SITEMAP_PAGE_SIZE
  const frontendUrl = escapeXml(getSafeFrontendUrl(c.env.HUB_URL || c.env.FRONTEND_URL))

  try {
    const dbPosts = c.env.DB_POSTS || c.env.DB
    const posts = await dbPosts.prepare(
      "SELECT slug, updated_at FROM posts WHERE status = 'published' ORDER BY updated_at DESC LIMIT ? OFFSET ?"
    ).bind(SITEMAP_PAGE_SIZE, offset).all()

    let postUrls = ''

    // Halaman utama sudah dihandle oleh sitemap-hub.xml di frontend

    postUrls += posts.results.map(post => {
      const lastmod = formatDate(post.updated_at as string)
      // Fix M7+H6: hanya tampilkan <lastmod> jika tanggal valid, dan escape hasilnya
      const lastmodTag = lastmod ? `\n    <lastmod>${escapeXml(lastmod)}</lastmod>` : ''
      return `
  <url>
    <loc>${frontendUrl}/blog/${escapeXml(post.slug as string)}</loc>${lastmodTag}
    <changefreq>weekly</changefreq>
    <priority>0.8</priority>
  </url>`
    }).join('')

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${postUrls}
</urlset>`

    return c.text(xml, 200, {
      'Content-Type': 'application/xml',
      'Cache-Control': 'public, max-age=3600'
    })
  } catch {
    return c.text('', 503, { 'Retry-After': '3600' })
  }
})

// --- SUB-SITEMAP: Products (paginated) ---
seo.get('/sitemap-products-*', async (c) => {
  const path = c.req.path
  const match = path.match(/^\/sitemap-products-(\d+)\.xml$/)
  if (!match) {
    return c.text('Not found', 404)
  }

  const pageRaw = parseInt(match[1])
  const page = isNaN(pageRaw) || pageRaw < 1 ? 1 : pageRaw
  const offset = (page - 1) * SITEMAP_PAGE_SIZE
  const frontendUrl = escapeXml(getSafeFrontendUrl(c.env.HUB_URL || c.env.FRONTEND_URL))
  const origin = new URL(c.req.url).origin

  try {
    const dbProducts = getProductsDb(c.env)
    const eligibleSellersJson = await getEligibleSellerIdsJson(c.env)
    const products = await dbProducts.prepare(
      `SELECT p.slug, p.updated_at, p.title, p.cover_image_key, p.cover_image_alt, p.detail_image_1_key, p.detail_image_1_alt, p.detail_image_2_key, p.detail_image_2_alt, p.detail_image_3_key, p.detail_image_3_alt 
       FROM products p 
       WHERE p.status = 'published' 
         AND p.author_id IN (SELECT value FROM json_each(?))
       ORDER BY p.updated_at DESC LIMIT ? OFFSET ?`
    ).bind(eligibleSellersJson, SITEMAP_PAGE_SIZE, offset).all()

    let productUrls = ''

    // Halaman root /toko sudah dihandle oleh sitemap-hub.xml di frontend

    productUrls += products.results.map(product => {
      const lastmod = formatDate(product.updated_at as string)
      const lastmodTag = lastmod ? `\n    <lastmod>${escapeXml(lastmod)}</lastmod>` : ''
      
      let imageTags = ''
      const images = [
        { key: product.cover_image_key, alt: product.cover_image_alt || product.title },
        { key: product.detail_image_1_key, alt: product.detail_image_1_alt || (product.detail_image_1_key ? `${product.title} - Detail 1` : '') },
        { key: product.detail_image_2_key, alt: product.detail_image_2_alt || (product.detail_image_2_key ? `${product.title} - Detail 2` : '') },
        { key: product.detail_image_3_key, alt: product.detail_image_3_alt || (product.detail_image_3_key ? `${product.title} - Detail 3` : '') }
      ]
      
      for (const img of images) {
        if (img.key) {
          imageTags += `\n    <image:image>\n      <image:loc>${origin}/api/media/${escapeXml(img.key as string)}</image:loc>`
          if (img.alt) {
            imageTags += `\n      <image:caption>${escapeXml(img.alt as string)}</image:caption>`
          }
          imageTags += `\n    </image:image>`
        }
      }

      return `
  <url>
    <loc>${frontendUrl}/toko/produk/${escapeXml(product.slug as string)}</loc>${lastmodTag}${imageTags}
    <changefreq>weekly</changefreq>
    <priority>0.8</priority>
  </url>`
    }).join('')

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">${productUrls}
</urlset>`

    return c.text(xml, 200, {
      'Content-Type': 'application/xml',
      'Cache-Control': 'public, max-age=3600'
    })
  } catch {
    return c.text('', 503, { 'Retry-After': '3600' })
  }
})

// --- SUB-SITEMAP: Categories + Tags ---
seo.get('/sitemap-taxonomy.xml', async (c) => {
  const frontendUrl = escapeXml(getSafeFrontendUrl(c.env.HUB_URL || c.env.FRONTEND_URL))

  try {
    const dbPosts = c.env.DB_POSTS || c.env.DB
    const dbProducts = getProductsDb(c.env)

    const [articleCats, productCats, tags, authors, pubSellerRows] = await Promise.all([
      dbPosts.prepare("SELECT slug, 'article' as type FROM categories LIMIT 5000").all(),
      dbProducts.prepare("SELECT slug, 'product' as type FROM categories LIMIT 5000").all(),
      dbPosts.prepare("SELECT slug FROM tags LIMIT 5000").all(),
      dbPosts.prepare("SELECT DISTINCT author_id as id FROM posts WHERE status = 'published' AND author_id IS NOT NULL LIMIT 5000").all(),
      dbProducts.prepare("SELECT DISTINCT author_id FROM products WHERE status = 'published' AND author_id IS NOT NULL LIMIT 5000").all<{ author_id: string }>()
    ])

    const categories = {
      results: [...(articleCats.results || []), ...(productCats.results || [])]
    }
    const pubSellerIdsJson = JSON.stringify((pubSellerRows.results || []).map(r => r.author_id))

    const sellers = await c.env.DB.prepare(
      `SELECT DISTINCT u.id, u.store_slug 
       FROM users u 
       WHERE u.id IN (SELECT value FROM json_each(?)) AND u.is_active = 1 AND (u.seller_status = 'approved' OR u.id = 'super_admin') 
       LIMIT 5000`
    ).bind(pubSellerIdsJson).all()

    const categoryUrls = categories.results.map(category => {
      if (category.type === 'product') {
        return `
  <url>
    <loc>${frontendUrl}/toko?category=${escapeXml(category.slug as string)}</loc>
    <changefreq>weekly</changefreq>
    <priority>0.7</priority>
  </url>`
      }
      return `
  <url>
    <loc>${frontendUrl}/blog/kategori/${escapeXml(category.slug as string)}</loc>
    <changefreq>weekly</changefreq>
    <priority>0.6</priority>
  </url>`
    }).join('')

    const tagUrls = tags.results.map(tag => `
  <url>
    <loc>${frontendUrl}/blog/tag/${escapeXml(tag.slug as string)}</loc>
    <changefreq>weekly</changefreq>
    <priority>0.5</priority>
  </url>`).join('')

    const authorUrls = authors.results.map(author => `
  <url>
    <loc>${frontendUrl}/blog/penulis/${author.id}</loc>
    <changefreq>weekly</changefreq>
    <priority>0.6</priority>
  </url>`).join('')

    const sellerUrls = sellers.results.map(seller => {
      const sellerPath = seller.store_slug ? `${seller.store_slug}` : `toko/penjual/${seller.id}`
      return `
  <url>
    <loc>${frontendUrl}/${sellerPath}</loc>
    <changefreq>weekly</changefreq>
    <priority>0.7</priority>
  </url>`
    }).join('')

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${categoryUrls}${tagUrls}${authorUrls}${sellerUrls}
</urlset>`

    return c.text(xml, 200, {
      'Content-Type': 'application/xml',
      'Cache-Control': 'public, max-age=3600'
    })
  } catch {
    return c.text('', 503, { 'Retry-After': '3600' })
  }
})

// --- SUB-SITEMAP: Authors / Penulis Edukasi (Penguatan SEO & GEO) ---
seo.get('/sitemap-authors.xml', async (c) => {
  const frontendUrl = escapeXml(getSafeFrontendUrl(c.env.HUB_URL || c.env.FRONTEND_URL))

  try {
    const dbPosts = c.env.DB_POSTS || c.env.DB
    const postAuthors = await dbPosts.prepare(
      "SELECT DISTINCT author_id FROM posts WHERE status = 'published' AND author_id IS NOT NULL"
    ).all()
    const authorIds = postAuthors.results.map((r: any) => r.author_id).filter(Boolean)

    let authors: any = { results: [] }
    if (authorIds.length > 0) {
      const placeholders = authorIds.map(() => '?').join(',')
      authors = await c.env.DB.prepare(`
        SELECT id, updated_at 
        FROM users 
        WHERE id IN (${placeholders}) AND is_active = 1 
        ORDER BY updated_at DESC 
        LIMIT 5000
      `).bind(...authorIds).all()
    }

    const authorUrls = authors.results.map((author: any) => {
      const lastmod = formatDate(author.updated_at as string)
      const lastmodTag = lastmod ? `\n    <lastmod>${escapeXml(lastmod)}</lastmod>` : ''
      return `
  <url>
    <loc>${frontendUrl}/blog/penulis/${author.id}</loc>${lastmodTag}
    <changefreq>weekly</changefreq>
    <priority>0.8</priority>
  </url>`
    }).join('')

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${authorUrls}
</urlset>`

    return c.text(xml, 200, {
      'Content-Type': 'application/xml',
      'Cache-Control': 'public, max-age=3600'
    })
  } catch {
    return c.text('', 503, { 'Retry-After': '3600' })
  }
})

// --- ROBOTS.TXT: Pembeda Antara Domain Resmi dan Origin Internal *.asisten-guru.my.id ---
seo.get('/robots.txt', (c) => {
  const host = (c.req.header('host') || '').split(':')[0].toLowerCase()
  const isInternalFetch = c.req.header('x-from-hub') === 'true' || c.req.query('scope') === 'hub'
  
  // Proteksi Backend: Jika robots.txt diakses via domain origin *.asisten-guru.my.id (bukan internal call dari Hub):
  // Izinkan perayapan media publik (/api/media/ dan /cdn-cgi/image/) untuk Googlebot, Googlebot-Image, dsb., tapi blokir rute API/admin lainnya
  if ((host === 'asisten-guru.my.id' || host.endsWith('.asisten-guru.my.id')) && !isInternalFetch) {
    const mediaAllowedRobots = `User-agent: *
Allow: /api/media/
Allow: /cdn-cgi/image/
Disallow: /api/
Disallow: /

User-agent: Googlebot
Allow: /api/media/
Allow: /cdn-cgi/image/
Disallow: /api/
Disallow: /

User-agent: Googlebot-Image
Allow: /api/media/
Allow: /cdn-cgi/image/
Allow: /

User-agent: Bingbot
Allow: /api/media/
Allow: /cdn-cgi/image/
Disallow: /api/
Disallow: /
`
    return c.text(mediaAllowedRobots, 200, {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=86400'
    })
  }

  const frontendUrl = getSafeFrontendUrl(c.env.HUB_URL || c.env.FRONTEND_URL)

  const content = `User-agent: *
Allow: /
Allow: /api/media/
Allow: /tos
Allow: /privacy
Disallow: /api/
Allow: /sitemap.xml
Allow: /sitemap-posts-*.xml
Allow: /sitemap-products-*.xml
Allow: /sitemap-taxonomy.xml
Allow: /sitemap-authors.xml

# Mesin Pencari Konvensional
User-agent: Googlebot
Allow: /
Allow: /api/media/
Allow: /tos
Allow: /privacy
Disallow: /api/

User-agent: Googlebot-Image
Allow: /

User-agent: Bingbot
Allow: /
Allow: /api/media/
Allow: /tos
Allow: /privacy
Disallow: /api/

# Bot Pencarian Generatif AI (GEO - Generative Engine Optimization)
User-agent: OAI-SearchBot
Allow: /

User-agent: Claude-SearchBot
Allow: /

User-agent: PerplexityBot
Allow: /

User-agent: Applebot
Allow: /

# Sitemap Resmi Ekosistem Asisten Guru
Sitemap: ${frontendUrl}/sitemap.xml
Sitemap: https://mitra.asisten-guru.id/sitemap.xml`

  return c.text(content, 200, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'public, max-age=86400'
  })
})

export default seo
