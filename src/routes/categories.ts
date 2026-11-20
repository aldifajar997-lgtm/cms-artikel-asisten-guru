import { Hono } from 'hono'
import { z } from 'zod'
import { zValidator } from '@hono/zod-validator'
import { Bindings, Variables } from '../types'
import { authMiddleware, requirePermission } from '../middlewares/auth'
import { HTTPException } from 'hono/http-exception'
import { getPagination } from '../utils/pagination'
import { rateLimit } from '../middlewares/rate-limit'
import xss from 'xss'
import { getEligibleSellerIdsJson } from '../utils/products-db'

const cleanText = (val: string) => xss(val, { whiteList: {}, stripIgnoreTag: true, stripIgnoreTagBody: ['script'] })

const slugRegex = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

const categories = new Hono<{ Bindings: Bindings; Variables: Variables }>()

async function invalidateCategoriesCache(kv: KVNamespace) {
  try {
    const list = await kv.list({ prefix: 'cache:categories_list:' })
    // Batasi hingga 50 key agar tidak membebani kuota delete & sub-request limit
    for (const key of list.keys.slice(0, 50)) {
      await kv.delete(key.name)
    }
  } catch (err) {
    console.error('Failed to invalidate categories cache:', err)
  }
}

categories.get('/', async (c) => {
  const { limit, offset } = getPagination(c, 10, 100)
  const typeFilter = c.req.query('type')
  const safeType = (typeFilter && ['article', 'product'].includes(typeFilter)) ? typeFilter : 'all'
  const cacheKey = `cache:categories_list:${limit}:${offset}:${safeType}`

  const cachedData = await c.env.KV.get(cacheKey, 'json')
  if (cachedData) {
    return c.json(cachedData, 200, {
      'Cache-Control': 'public, max-age=300, stale-while-revalidate=600'
    })
  }

  const postsDb = c.env.DB_POSTS || c.env.DB
  const productsDb = c.env.DB_PRODUCTS || c.env.DB

  if (typeFilter === 'article') {
    const list = await postsDb.prepare(`
      SELECT c.id, c.slug, c.name, c.type, c.description, c.target_keywords, c.color, c.created_at, c.parent_id, p.name as parent_name,
             (SELECT COUNT(post.id) FROM posts post WHERE post.category_id = c.id AND post.status = 'published') as article_count,
             0 as product_count
      FROM categories c
      LEFT JOIN categories p ON c.parent_id = p.id
      WHERE (c.type = 'article' OR c.type IS NULL)
      ORDER BY c.parent_id ASC, c.name ASC LIMIT ? OFFSET ?
    `).bind(limit, offset).all()

    const formattedResults = list.results.map((cat: any) => ({
      ...cat,
      target_keywords: cat.target_keywords ? (typeof cat.target_keywords === 'string' ? JSON.parse(cat.target_keywords as string) : cat.target_keywords) : []
    }))

    const responseData = { data: formattedResults, limit, offset }
    c.executionCtx.waitUntil(c.env.KV.put(cacheKey, JSON.stringify(responseData), { expirationTtl: 1800 }))

    return c.json(responseData, 200, {
      'Cache-Control': 'public, max-age=300, stale-while-revalidate=600'
    })
  }

  if (typeFilter === 'product') {
    const eligibleSellersJson = await getEligibleSellerIdsJson(c.env)
    const list = await productsDb.prepare(`
      SELECT c.id, c.slug, c.name, c.type, c.description, c.target_keywords, c.color, c.created_at, c.parent_id, p.name as parent_name,
             0 as article_count,
             (SELECT COUNT(prod.id) FROM products prod WHERE prod.category_id = c.id AND prod.status = 'published' AND prod.author_id IN (SELECT value FROM json_each(?))) as product_count
      FROM categories c
      LEFT JOIN categories p ON c.parent_id = p.id
      WHERE c.type = 'product'
      ORDER BY c.parent_id ASC, c.name ASC LIMIT ? OFFSET ?
    `).bind(eligibleSellersJson, limit, offset).all()

    const formattedResults = list.results.map((cat: any) => ({
      ...cat,
      target_keywords: cat.target_keywords ? (typeof cat.target_keywords === 'string' ? JSON.parse(cat.target_keywords as string) : cat.target_keywords) : []
    }))

    const responseData = { data: formattedResults, limit, offset }
    c.executionCtx.waitUntil(c.env.KV.put(cacheKey, JSON.stringify(responseData), { expirationTtl: 1800 }))

    return c.json(responseData, 200, {
      'Cache-Control': 'public, max-age=300, stale-while-revalidate=600'
    })
  }

  // Tanpa filter type ('all'): Gabungkan langsung dari DB_POSTS (article) dan DB_PRODUCTS (product) secara paralel
  const eligibleSellersJson = await getEligibleSellerIdsJson(c.env)
  const [articleCatsRes, productCatsRes] = await Promise.all([
    postsDb.prepare(`
      SELECT c.id, c.slug, c.name, 'article' as type, c.description, c.target_keywords, c.color, c.created_at, c.parent_id, p.name as parent_name,
             (SELECT COUNT(post.id) FROM posts post WHERE post.category_id = c.id AND post.status = 'published') as article_count,
             0 as product_count
      FROM categories c
      LEFT JOIN categories p ON c.parent_id = p.id
      WHERE (c.type = 'article' OR c.type IS NULL)
    `).all(),
    productsDb.prepare(`
      SELECT c.id, c.slug, c.name, 'product' as type, c.description, c.target_keywords, c.color, c.created_at, c.parent_id, p.name as parent_name,
             0 as article_count,
             (SELECT COUNT(prod.id) FROM products prod WHERE prod.category_id = c.id AND prod.status = 'published' AND prod.author_id IN (SELECT value FROM json_each(?))) as product_count
      FROM categories c
      LEFT JOIN categories p ON c.parent_id = p.id
      WHERE c.type = 'product'
    `).bind(eligibleSellersJson).all()
  ])

  const combined = [...(articleCatsRes.results || []), ...(productCatsRes.results || [])]
  combined.sort((a: any, b: any) => {
    const aParent = a.parent_id ?? null
    const bParent = b.parent_id ?? null
    if (aParent === null && bParent !== null) return -1
    if (aParent !== null && bParent === null) return 1
    if (aParent !== null && bParent !== null && aParent !== bParent) {
      return String(aParent).localeCompare(String(bParent))
    }
    return String(a.name || '').localeCompare(String(b.name || ''))
  })

  const paged = combined.slice(offset, offset + limit)
  const formattedResults = paged.map((cat: any) => ({
    ...cat,
    target_keywords: cat.target_keywords ? (typeof cat.target_keywords === 'string' ? JSON.parse(cat.target_keywords as string) : cat.target_keywords) : []
  }))

  const responseData = { data: formattedResults, limit, offset }
  c.executionCtx.waitUntil(c.env.KV.put(cacheKey, JSON.stringify(responseData), { expirationTtl: 1800 }))

  return c.json(responseData, 200, {
    'Cache-Control': 'public, max-age=300, stale-while-revalidate=600'
  })
})

const schema = z.object({
  name: z.string().min(1).max(100).transform(cleanText),
  slug: z.string().min(1).max(100).regex(slugRegex, 'Slug hanya boleh berisi huruf kecil, angka, dan tanda hubung').transform(cleanText),
  type: z.enum(['article', 'product']).default('article'),
  description: z.string().max(500).optional().transform(v => v ? cleanText(v) : v),
  target_keywords: z.array(z.string().max(100).transform(cleanText)).max(30).optional(),
  color: z.string().max(50).transform(cleanText).optional(),
  parent_id: z.string().max(100).nullable().optional()
})

categories.post('/', authMiddleware, requirePermission('manage_taxonomy'), rateLimit(30, 60, 'category_write'), zValidator('json', schema), async (c) => {
  const { name, slug, type, description, target_keywords, color, parent_id } = c.req.valid('json')
  const id = crypto.randomUUID()
  const postsDb = c.env.DB_POSTS || c.env.DB
  const productsDb = c.env.DB_PRODUCTS || c.env.DB

  // Validasi parent harus bertipe sama dan produk tidak boleh punya hierarki
  if (parent_id) {
    if (type === 'product') {
      throw new HTTPException(400, { message: 'Kategori produk tidak mendukung hierarki (induk harus kosong).' })
    }
    
    const parentCat = await postsDb.prepare('SELECT type FROM categories WHERE id = ?').bind(parent_id).first()
    if (!parentCat || parentCat.type !== type) {
      throw new HTTPException(400, { message: 'Kategori induk harus memiliki tipe yang sama.' })
    }
  }

  // Pastikan slug belum dipakai di DB_POSTS maupun DB_PRODUCTS
  const [slugInPosts, slugInProducts] = await Promise.all([
    postsDb.prepare('SELECT id FROM categories WHERE slug = ?').bind(slug).first(),
    productsDb.prepare('SELECT id FROM categories WHERE slug = ?').bind(slug).first()
  ])
  if (slugInPosts || slugInProducts) {
    throw new HTTPException(400, { message: 'Gagal membuat kategori. Slug mungkin sudah digunakan.' })
  }

  const keywordsJson = target_keywords ? JSON.stringify(target_keywords) : null

  try {
    if (type === 'article') {
      await postsDb.prepare('INSERT INTO categories (id, slug, name, type, description, target_keywords, color, parent_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(id, slug, name, type, description || null, keywordsJson, color || null, parent_id || null).run()
    } else {
      await productsDb.prepare('INSERT INTO categories (id, slug, name, type, description, target_keywords, color, parent_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(id, slug, name, type, description || null, keywordsJson, color || null, parent_id || null).run()
    }

    c.executionCtx.waitUntil(invalidateCategoriesCache(c.env.KV))
    return c.json({ message: 'Kategori berhasil dibuat.', id })
  } catch {
    throw new HTTPException(400, { message: 'Gagal membuat kategori. Slug mungkin sudah digunakan.' })
  }
})

categories.put('/:id', authMiddleware, requirePermission('manage_taxonomy'), rateLimit(30, 60, 'category_write'), zValidator('json', schema), async (c) => {
  const id = c.req.param('id')
  const { name, slug, type, description, target_keywords, color, parent_id } = c.req.valid('json')
  const postsDb = c.env.DB_POSTS || c.env.DB
  const productsDb = c.env.DB_PRODUCTS || c.env.DB

  // Cek apakah kategori ada di DB_POSTS atau DB_PRODUCTS
  const [existingInPosts, existingInProducts] = await Promise.all([
    postsDb.prepare('SELECT id, type FROM categories WHERE id = ?').bind(id).first<{ id: string; type: string }>(),
    productsDb.prepare('SELECT id, type FROM categories WHERE id = ?').bind(id).first<{ id: string; type: string }>()
  ])
  const existing = existingInPosts || existingInProducts
  if (!existing) throw new HTTPException(404, { message: 'Kategori tidak ditemukan.' })

  // Pastikan slug tidak bentrok dengan kategori lain di DB_POSTS maupun DB_PRODUCTS
  const [slugConflictPosts, slugConflictProducts] = await Promise.all([
    postsDb.prepare('SELECT id FROM categories WHERE slug = ? AND id != ?').bind(slug, id).first(),
    productsDb.prepare('SELECT id FROM categories WHERE slug = ? AND id != ?').bind(slug, id).first()
  ])
  if (slugConflictPosts || slugConflictProducts) {
    throw new HTTPException(400, { message: 'Gagal memperbarui kategori. Slug mungkin sudah digunakan.' })
  }

  // Cegah perubahan tipe jika kategori sudah dipakai oleh konten
  if (existing.type !== type) {
    if (existing.type === 'article') {
      const usedByPosts = await postsDb.prepare('SELECT COUNT(id) as cnt FROM posts WHERE category_id = ?').bind(id).first()
      if (usedByPosts && (usedByPosts.cnt as number) > 0) {
        throw new HTTPException(400, { message: 'Tidak bisa mengubah tipe kategori. Kategori ini sudah digunakan oleh artikel.' })
      }
    } else if (existing.type === 'product') {
      const usedByProducts = await productsDb.prepare('SELECT COUNT(id) as cnt FROM products WHERE category_id = ?').bind(id).first()
      if (usedByProducts && (usedByProducts.cnt as number) > 0) {
        throw new HTTPException(400, { message: 'Tidak bisa mengubah tipe kategori. Kategori ini sudah digunakan oleh produk.' })
      }
    }
  }

  // Validasi parent harus bertipe sama, tidak sirkular, dan produk tak boleh berhierarki
  if (parent_id) {
    if (type === 'product') {
      throw new HTTPException(400, { message: 'Kategori produk tidak mendukung hierarki (induk harus kosong).' })
    }
    
    // Deep Circular Dependency Check
    let currentParent: string | null = parent_id;
    while (currentParent) {
      if (currentParent === id) {
        throw new HTTPException(400, { message: 'Kategori tidak boleh membentuk siklus (lingkaran) dengan sub-kategorinya.' })
      }
      const ancestorRow: any = await postsDb.prepare('SELECT parent_id FROM categories WHERE id = ?').bind(currentParent).first();
      currentParent = ancestorRow ? (ancestorRow.parent_id as string | null) : null;
    }
    
    const parentCat = await postsDb.prepare('SELECT type FROM categories WHERE id = ?').bind(parent_id).first()
    if (!parentCat || parentCat.type !== type) {
      throw new HTTPException(400, { message: 'Kategori induk harus memiliki tipe yang sama.' })
    }
  }

  const keywordsJson = target_keywords ? JSON.stringify(target_keywords) : null

  try {
    if (type === 'article') {
      await postsDb.batch([
        postsDb.prepare('INSERT OR REPLACE INTO categories (id, slug, name, type, description, target_keywords, color, parent_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
          .bind(id, slug, name, type, description || null, keywordsJson, color || null, parent_id || null),
        postsDb.prepare('UPDATE posts SET category_name = ?, category_slug = ? WHERE category_id = ?')
          .bind(name, slug, id)
      ])
      if (existingInProducts) {
        await productsDb.prepare('DELETE FROM categories WHERE id = ?').bind(id).run()
      }
    } else if (type === 'product') {
      await productsDb.prepare('INSERT OR REPLACE INTO categories (id, slug, name, type, description, target_keywords, color, parent_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(id, slug, name, type, description || null, keywordsJson, color || null, parent_id || null).run()
      if (existingInPosts) {
        await postsDb.prepare('DELETE FROM categories WHERE id = ?').bind(id).run()
      }
    }

    c.executionCtx.waitUntil(invalidateCategoriesCache(c.env.KV))
    return c.json({ message: 'Kategori berhasil diperbarui.' })
  } catch (e) {
    if (e instanceof HTTPException) throw e
    throw new HTTPException(400, { message: 'Gagal memperbarui kategori. Slug mungkin sudah digunakan.' })
  }
})

categories.delete('/:id', authMiddleware, requirePermission('manage_taxonomy'), rateLimit(30, 60, 'category_write'), async (c) => {
  const id = c.req.param('id')
  const postsDb = c.env.DB_POSTS || c.env.DB
  const productsDb = c.env.DB_PRODUCTS || c.env.DB

  const [existingInPosts, existingInProducts] = await Promise.all([
    postsDb.prepare('SELECT id FROM categories WHERE id = ?').bind(id).first(),
    productsDb.prepare('SELECT id FROM categories WHERE id = ?').bind(id).first()
  ])

  if (!existingInPosts && !existingInProducts) {
    throw new HTTPException(404, { message: 'Kategori tidak ditemukan.' })
  }

  if (existingInPosts) {
    await postsDb.batch([
      postsDb.prepare('UPDATE categories SET parent_id = NULL WHERE parent_id = ?').bind(id),
      postsDb.prepare('UPDATE posts SET category_id = NULL, category_name = NULL, category_slug = NULL WHERE category_id = ?').bind(id),
      postsDb.prepare('DELETE FROM categories WHERE id = ?').bind(id)
    ])
  }
  if (existingInProducts) {
    await productsDb.batch([
      productsDb.prepare('UPDATE categories SET parent_id = NULL WHERE parent_id = ?').bind(id),
      productsDb.prepare('UPDATE products SET category_id = NULL WHERE category_id = ?').bind(id),
      productsDb.prepare('DELETE FROM categories WHERE id = ?').bind(id)
    ])
  }

  c.executionCtx.waitUntil(invalidateCategoriesCache(c.env.KV))
  return c.json({ message: 'Kategori berhasil dihapus.' })
})

export default categories
