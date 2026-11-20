import { Hono } from 'hono'
import { z } from 'zod'
import { zValidator } from '@hono/zod-validator'
import { Bindings, Variables } from '../types'
import { authMiddleware, requirePermission } from '../middlewares/auth'
import { HTTPException } from 'hono/http-exception'
import { getPagination } from '../utils/pagination'
import { rateLimit } from '../middlewares/rate-limit'
import xss from 'xss'

const cleanText = (val: string) => xss(val, { whiteList: {}, stripIgnoreTag: true, stripIgnoreTagBody: ['script'] })

const slugRegex = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

const tags = new Hono<{ Bindings: Bindings; Variables: Variables }>()

tags.get('/', async (c) => {
  const dbPosts = c.env.DB_POSTS || c.env.DB
  const { limit, offset } = getPagination(c, 50, 100)
  const search = c.req.query('search')?.trim()

  let query = `SELECT id, slug, name, created_at,
            (SELECT COUNT(*) FROM post_tags pt JOIN posts p ON pt.post_id = p.id WHERE pt.tag_id = tags.id AND p.status = 'published') as article_count
     FROM tags`
  let countQuery = `SELECT COUNT(*) as total FROM tags`
  const params: any[] = []
  const countParams: any[] = []

  if (search) {
    const searchPattern = `%${search}%`
    query += ` WHERE name LIKE ? OR slug LIKE ?`
    countQuery += ` WHERE name LIKE ? OR slug LIKE ?`
    params.push(searchPattern, searchPattern)
    countParams.push(searchPattern, searchPattern)
  }

  query += ` ORDER BY name ASC LIMIT ? OFFSET ?`
  params.push(limit, offset)

  const [list, countRes] = await Promise.all([
    dbPosts.prepare(query).bind(...params).all(),
    dbPosts.prepare(countQuery).bind(...countParams).first<{ total: number }>()
  ])

  const noCache = Boolean(search || c.req.query('_t') || c.req.header('Authorization'))
  const headers: Record<string, string> = noCache
    ? { 'Cache-Control': 'no-cache, no-store, must-revalidate' }
    : { 'Cache-Control': 'public, max-age=60, stale-while-revalidate=120' }

  return c.json({
    data: list.results,
    total: countRes?.total ?? list.results.length,
    limit,
    offset
  }, 200, headers)
})

tags.get('/:slug', async (c) => {
  const dbPosts = c.env.DB_POSTS || c.env.DB
  const slug = c.req.param('slug')
  const tag = await dbPosts.prepare(
    'SELECT id, slug, name, created_at FROM tags WHERE slug = ?'
  ).bind(slug).first()

  if (!tag) {
    throw new HTTPException(404, { message: 'Tag tidak ditemukan.' })
  }

  return c.json({ data: tag }, 200, {
    'Cache-Control': 'public, max-age=300, stale-while-revalidate=600'
  })
})

const schema = z.object({
  name: z.string().min(1, 'Nama tag tidak boleh kosong').max(100, 'Nama tag maksimal 100 karakter').transform(cleanText),
  slug: z.string().min(1, 'Slug tidak boleh kosong').max(100, 'Slug maksimal 100 karakter').regex(slugRegex, 'Slug hanya boleh berisi huruf kecil, angka, dan tanda hubung').transform(cleanText)
})

tags.post('/', authMiddleware, requirePermission('manage_taxonomy'), rateLimit(30, 60, 'tag_write'), zValidator('json', schema), async (c) => {
  const { name, slug } = c.req.valid('json')
  const dbPosts = c.env.DB_POSTS || c.env.DB
  try {
    const existing = await dbPosts.prepare('SELECT id FROM tags WHERE slug = ? OR LOWER(name) = LOWER(?)').bind(slug, name).first()
    if (existing) {
      throw new HTTPException(400, { message: 'Tag dengan nama atau slug ini sudah terdaftar.' })
    }

    const id = crypto.randomUUID()
    await dbPosts.prepare('INSERT INTO tags (id, slug, name) VALUES (?, ?, ?)').bind(id, slug, name).run()
    return c.json({ message: 'Tag berhasil dibuat.', id })
  } catch (e) {
    if (e instanceof HTTPException) throw e
    throw new HTTPException(400, { message: 'Gagal membuat tag. Nama atau slug mungkin sudah digunakan.' })
  }
})

tags.put('/:id', authMiddleware, requirePermission('manage_taxonomy'), rateLimit(30, 60, 'tag_write'), zValidator('json', schema), async (c) => {
  const id = c.req.param('id')
  const { name, slug } = c.req.valid('json')

  try {
    // Cek duplikasi slug/name pada tag lain
    const dbPosts = c.env.DB_POSTS || c.env.DB
    const conflict = await dbPosts.prepare('SELECT id FROM tags WHERE (slug = ? OR LOWER(name) = LOWER(?)) AND id != ?').bind(slug, name, id).first()
    if (conflict) {
      throw new HTTPException(400, { message: 'Nama atau slug sudah digunakan oleh tag lain.' })
    }

    const result = await dbPosts.prepare('UPDATE tags SET slug = ?, name = ? WHERE id = ?')
      .bind(slug, name, id).run()

    if (result.meta.changes === 0) throw new HTTPException(404, { message: 'Tag tidak ditemukan.' })
    return c.json({ message: 'Tag berhasil diperbarui.' })
  } catch (e) {
    if (e instanceof HTTPException) throw e
    throw new HTTPException(400, { message: 'Gagal memperbarui tag. Silakan periksa kembali data Anda.' })
  }
})

tags.delete('/:id', authMiddleware, requirePermission('manage_taxonomy'), rateLimit(30, 60, 'tag_write'), async (c) => {
  const id = c.req.param('id')
  try {
    // Bersihkan relasi di post_tags terlebih dahulu
    const dbPosts = c.env.DB_POSTS || c.env.DB
    await dbPosts.prepare('DELETE FROM post_tags WHERE tag_id = ?').bind(id).run()
    const result = await dbPosts.prepare('DELETE FROM tags WHERE id = ?').bind(id).run()
    if (result.meta.changes === 0) {
      throw new HTTPException(404, { message: 'Tag tidak ditemukan.' })
    }
    return c.json({ message: 'Tag berhasil dihapus.' })
  } catch (e) {
    if (e instanceof HTTPException) throw e
    throw new HTTPException(500, { message: 'Gagal menghapus tag. Silakan coba kembali beberapa saat lagi.' })
  }
})

export default tags
