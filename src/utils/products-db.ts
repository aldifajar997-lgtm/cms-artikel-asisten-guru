import type { Bindings } from '../types'

/**
 * Basis data katalog produk (cms-products-db). Fallback ke basis data utama
 * bila binding belum dipasang (mode transisi / pengembangan lokal).
 */
export const getProductsDb = (env: Bindings): D1Database => env.DB_PRODUCTS || env.DB

export interface SellerPublicInfo {
  seller_id: string
  seller_name: string
  seller_slug: string | null
  seller_avatar_url: string | null
  seller_cover_url: string | null
}

/**
 * Daftar ID penjual yang layak tampil di etalase publik (real-time dari basis data utama):
 * akun aktif DAN (mitra berstatus approved ATAU super_admin).
 * Dikembalikan sebagai JSON array agar bisa diikat sebagai SATU parameter ke json_each(?)
 * pada kueri katalog (D1 tidak mendukung JOIN lintas basis data).
 */
export async function getEligibleSellerIdsJson(env: Bindings): Promise<string> {
  const rows = await env.DB.prepare(
    "SELECT id FROM users WHERE is_active = 1 AND (seller_status = 'approved' OR id = 'super_admin') LIMIT 20000"
  ).all<{ id: string }>()
  return JSON.stringify((rows.results || []).map((r) => r.id))
}

/** Terjemahkan seller_id atau store_slug menjadi ID akun (null bila tidak ditemukan). */
export async function resolveSellerKey(env: Bindings, key: string): Promise<string | null> {
  const row = await env.DB.prepare(
    'SELECT id FROM users WHERE id = ? OR LOWER(store_slug) = LOWER(?) LIMIT 1'
  ).bind(key, key).first<{ id: string }>()
  return row?.id ?? null
}

const buildSellerInfo = (u: any): SellerPublicInfo => ({
  seller_id: u.id,
  seller_name:
    (u.store_name && String(u.store_name).trim()) ||
    (u.name && String(u.name).trim()) ||
    (u.store_slug && String(u.store_slug).trim()) ||
    'Penjual Mitra',
  seller_slug: u.store_slug ?? null,
  seller_avatar_url: u.avatar_url ?? null,
  seller_cover_url: u.cover_url ?? null,
})

/** Ambil info publik penjual untuk sekumpulan ID (satu kueri). */
export async function getSellerInfoMap(env: Bindings, ids: Array<string | null | undefined>): Promise<Map<string, SellerPublicInfo>> {
  const unique = Array.from(new Set(ids.filter((v): v is string => !!v)))
  const map = new Map<string, SellerPublicInfo>()
  if (unique.length === 0) return map
  const rows = await env.DB.prepare(
    'SELECT id, name, store_name, store_slug, avatar_url, cover_url FROM users WHERE id IN (SELECT value FROM json_each(?))'
  ).bind(JSON.stringify(unique)).all<any>()
  for (const u of rows.results || []) map.set(u.id, buildSellerInfo(u))
  return map
}

/** Sisipkan field seller_* ke setiap baris produk berdasarkan author_id. */
export async function attachSellerInfo<T extends { author_id?: string | null }>(
  env: Bindings,
  rows: T[]
): Promise<Array<T & SellerPublicInfo>> {
  const map = await getSellerInfoMap(env, rows.map((r) => r.author_id))
  return rows.map((r) => {
    const info = (r.author_id && map.get(r.author_id)) || {
      seller_id: (r.author_id as string) ?? '',
      seller_name: 'Penjual Mitra',
      seller_slug: null,
      seller_avatar_url: null,
      seller_cover_url: null,
    }
    return { ...r, ...info }
  })
}

/** Apakah penjual ini layak tampil publik (aktif & approved/super_admin)? Real-time. */
export async function isSellerPubliclyEligible(env: Bindings, sellerId: string | null | undefined): Promise<boolean> {
  if (!sellerId) return false
  const row = await env.DB.prepare(
    "SELECT 1 AS ok FROM users WHERE id = ? AND is_active = 1 AND (seller_status = 'approved' OR id = 'super_admin') LIMIT 1"
  ).bind(sellerId).first()
  return !!row
}
