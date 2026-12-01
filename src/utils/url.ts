const ALLOWED_PUBLIC_FRONTEND_HOSTS = new Set([
  'asisten-guru.id',
  'seo.asisten-guru.id',
  'mitra.asisten-guru.id',
  'localhost',
  '127.0.0.1'
])

export const getSafeFrontendUrl = (envUrl: string | undefined): string => {
  const defaultUrl = 'https://asisten-guru.id'
  if (!envUrl) return defaultUrl

  try {
    const url = new URL(envUrl)
    // Pastikan protokol hanya http atau https
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return defaultUrl
    }
    const host = url.hostname.toLowerCase()
    // Proteksi Domain Ketat: Asisten Guru tidak memakai skema www, tidak memakai domain pihak ketiga,
    // dan tidak pernah mengekspos domain internal *.my.id ke URL frontend publik.
    if (!ALLOWED_PUBLIC_FRONTEND_HOSTS.has(host)) {
      return defaultUrl
    }
    if ((host === 'localhost' || host === '127.0.0.1') && url.protocol === 'http:') {
      return url.origin
    }
    return `https://${host}`
  } catch {
    return defaultUrl
  }
}
