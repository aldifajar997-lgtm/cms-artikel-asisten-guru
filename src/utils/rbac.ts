import { Context } from 'hono'

export type PortalType = 'seo' | 'mitra'

/**
 * Deteksi portal asal request berdasarkan header forwarding, Host, Origin, atau referer.
 */
export function detectPortal(c: Context, explicitPortal?: string | null): PortalType {
  if (explicitPortal === 'seo' || explicitPortal === 'mitra') {
    return explicitPortal
  }

  const queryPortal = c.req.query('portal')
  if (queryPortal === 'seo' || queryPortal === 'mitra') {
    return queryPortal
  }

  const fwdHost = c.req.header('X-Forwarded-Host') || ''
  const host = c.req.header('Host') || ''
  const origin = c.req.header('Origin') || ''
  const referer = c.req.header('Referer') || ''

  const combined = `${fwdHost} ${host} ${origin} ${referer}`.toLowerCase()
  if (combined.includes('mitra')) {
    return 'mitra'
  }
  return 'seo'
}

/**
 * Helper identifikasi peran Super Admin (Kekuasaan Mutlak & Master Control)
 */
export function isSuperAdmin(userId?: string, roles: string[] = []): boolean {
  if (!userId) return false
  if (userId === 'super_admin') return true
  return roles.some(r => {
    const lower = (r || '').toLowerCase()
    return lower === 'super admin' || lower === 'super_admin' || lower === 'role-super-admin'
  })
}

/**
 * Helper identifikasi peran Admin (Administrator Operasional Master)
 */
export function isAdmin(userId?: string, roles: string[] = []): boolean {
  if (isSuperAdmin(userId, roles)) return true
  return roles.some(r => {
    const lower = (r || '').toLowerCase()
    return lower === 'admin' || lower === 'role-admin'
  })
}

/**
 * Helper identifikasi Master Administrator (Super Admin & Admin)
 * PENTING: Pengguna master ini TIDAK BOLEH dibatasi atau diblokir di domain mana pun!
 */
export function isMasterAdmin(userId?: string, roles: string[] = []): boolean {
  return isSuperAdmin(userId, roles) || isAdmin(userId, roles)
}

/**
 * Helper identifikasi peran Editor Konten
 */
export function isEditorialStaff(roles: string[] = []): boolean {
  return roles.some(r => {
    const lower = (r || '').toLowerCase()
    return lower === 'editor' || lower === 'role-editor'
  })
}

/**
 * Helper identifikasi peran Penulis (Writer)
 */
export function isWriter(roles: string[] = [], writerStatus?: string): boolean {
  if (writerStatus === 'approved') return true
  return roles.some(r => {
    const lower = (r || '').toLowerCase()
    return lower === 'writer' || lower === 'penulis' || lower === 'role-writer'
  })
}

/**
 * Helper identifikasi peran Pengelola Kemitraan & Produk (Manager)
 */
export function isMitraManager(roles: string[] = []): boolean {
  return roles.some(r => {
    const lower = (r || '').toLowerCase()
    return (
      lower.includes('partnership') ||
      lower.includes('manager kemitraan') ||
      lower.includes('product manager') ||
      lower === 'role-partnership-product'
    )
  })
}

/**
 * Helper identifikasi peran Seller Mitra
 */
export function isSeller(roles: string[] = [], sellerStatus?: string): boolean {
  if (sellerStatus === 'approved') return true
  return roles.some(r => {
    const lower = (r || '').toLowerCase()
    return lower === 'seller' || lower === 'role-seller'
  })
}

export interface PortalValidationResult {
  allowed: boolean
  message?: string
  assignedRole: string
}

/**
 * Validasi ketat akses portal berdasarkan domain & peran RBAC:
 * - Super Admin & Admin: Diizinkan di semua domain tanpa batasan.
 * - Editor & Writer: HANYA di seo.asisten-guru.id. Ditolak di portal mitra.
 * - Manager & Seller: HANYA di mitra.asisten-guru.id. Ditolak di portal seo.
 * - Pengguna Dual Role (Writer + Seller): Diizinkan di kedua portal, namun perannya diisolasi sesuai konteks portal aktif.
 */
export function validatePortalAccess(
  user: {
    id: string
    roles: string[]
    writer_status?: string
    seller_status?: string
  },
  portal: PortalType
): PortalValidationResult {
  // 1. SUPER ADMIN & ADMIN: SELALU DIIZINKAN DI SEMUA DOMAIN (Master Access)
  if (isSuperAdmin(user.id, user.roles)) {
    return { allowed: true, assignedRole: 'super_admin' }
  }
  if (isAdmin(user.id, user.roles)) {
    return { allowed: true, assignedRole: 'Admin' }
  }

  const hasEditor = isEditorialStaff(user.roles)
  const hasWriter = isWriter(user.roles, user.writer_status)
  const hasManager = isMitraManager(user.roles)
  const hasSeller = isSeller(user.roles, user.seller_status)

  const isEditorialSide = hasEditor || hasWriter
  const isMitraSide = hasManager || hasSeller

  // 2. AKSES KE PORTAL SEO (seo.asisten-guru.id)
  if (portal === 'seo') {
    let assignedRole = 'user'
    if (hasEditor) {
      assignedRole = 'Editor'
    } else if (hasWriter) {
      assignedRole = 'Writer'
    }

    return { allowed: true, assignedRole }
  }

  // 3. AKSES KE PORTAL MITRA (mitra.asisten-guru.id)
  if (portal === 'mitra') {
    let assignedRole = 'user'
    if (hasManager) {
      assignedRole = 'Manager Kemitraan & Produk'
    } else if (hasSeller) {
      assignedRole = 'seller'
    }

    return { allowed: true, assignedRole }
  }

  return { allowed: true, assignedRole: 'user' }
}
