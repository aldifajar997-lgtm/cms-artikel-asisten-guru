import { isSafeImage } from './magic-bytes'

export const MAX_SECONDARY_KEYWORDS = 5
export const MAX_EXTERNAL_BODY_LINKS = 2
export const MAX_EXTERNAL_IMAGES_PER_ARTICLE = 10

const OFFICIAL_MEDIA_HOSTS = new Set([
  'cms.asisten-guru.my.id',
  'seo.asisten-guru.id',
  'asisten-guru.id',
  'mitra.asisten-guru.id'
])

const INTERNAL_SITE_HOSTS = new Set([
  'asisten-guru.id',
  'seo.asisten-guru.id',
  'mitra.asisten-guru.id',
  'cms.asisten-guru.my.id'
])

const ALLOWED_EXTERNAL_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif'
])

const IMAGE_LICENSE_HOST_PATTERNS = [
  /(?:^|\.)creativecommons\.org$/i,
  /(?:^|\.)unsplash\.com$/i,
  /(?:^|\.)pexels\.com$/i,
  /(?:^|\.)pixabay\.com$/i
]

const LICENSE_ATTRIBUTION_REGEX =
  /\b(?:lisensi|license|licen[cs]ed|izin|permission|sumber|source|kredit|credit|cc\s*by(?:-sa|-nc|-nd)*|cc0|public\s*domain|domain\s*publik|unsplash|pexels|pixabay|wikimedia|wikipedia|freepik|shutterstock|getty|foto\s*oleh|photo\s*by|ilustrasi\s*oleh|hak\s*cipta|copyright|dok\.|dokumentasi)\b|©/i

const AUTHORITATIVE_DOMAIN_REGEX =
  /(?:\.go\.id|\.kemdikbud\.go\.id|\.kemendikdasmen\.go\.id|\.ac\.id|\.edu|\.org|doi\.org|wikipedia\.org|sciencedirect\.com|researchgate\.net|unesco\.org|who\.int|worldbank\.org)(?:\/|$)/i

function decodeBasicHtmlEntities(value: string): string {
  return value
    .replace(/&amp;/gi, '&')
    .replace(/&#x26;/gi, '&')
    .replace(/&#38;/gi, '&')
    .trim()
}

function stripTagsQuick(html: string): string {
  return (html || '')
    .replace(/<[^>]{0,1000}>?/gm, ' ')
    .replace(/&[a-z0-9#]+;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Normalisasi & deduplikasi (case-insensitive) daftar secondary_keywords.
 */
export function normalizeSecondaryKeywords(
  keywords: string[] | undefined | null,
  stripFn: (val: string) => string
): string[] {
  if (!Array.isArray(keywords)) return []
  const seen = new Set<string>()
  const result: string[] = []
  for (const raw of keywords) {
    const cleaned = stripFn(String(raw || '')).trim()
    if (!cleaned) continue
    const key = cleaned.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    result.push(cleaned)
  }
  return result
}

/**
 * Mengecek apakah URL gambar berasal dari penyimpanan media resmi internal sistem (/api/media/...).
 */
export function isOfficialMediaImageUrl(rawUrl: string): boolean {
  const trimmed = decodeBasicHtmlEntities(rawUrl || '')
  if (!trimmed) return true
  if (trimmed.includes('..')) return false
  if (trimmed.startsWith('/api/media/') || trimmed.startsWith('/media/')) {
    return true
  }
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false
    const host = parsed.hostname.toLowerCase()
    if (
      OFFICIAL_MEDIA_HOSTS.has(host) &&
      (parsed.pathname.startsWith('/api/media/') || parsed.pathname.startsWith('/media/'))
    ) {
      return true
    }
    return false
  } catch {
    return false
  }
}

/**
 * Mengekstrak seluruh nilai atribut src pada tag <img> di dalam HTML.
 */
export function extractImgSrcUrls(html: string | null | undefined): string[] {
  if (!html) return []
  const urls: string[] = []
  const imgTagRegex = /<img\b[^>]{0,2000}>/gi
  let match: RegExpExecArray | null
  while ((match = imgTagRegex.exec(html)) !== null) {
    const tag = match[0]
    const srcMatch = tag.match(/\bsrc\s*=\s*(?:"([^"]{1,2000})"|'([^']{1,2000})'|([^\s"'=<>`]{1,2000}))/i)
    const rawSrc = srcMatch?.[1] || srcMatch?.[2] || srcMatch?.[3] || ''
    if (rawSrc.trim()) {
      urls.push(decodeBasicHtmlEntities(rawSrc))
    }
  }
  return urls
}

/**
 * Mengekstrak daftar unik URL gambar eksternal (di luar penyimpanan media resmi) dari konten HTML.
 */
export function extractExternalImgUrls(html: string | null | undefined): string[] {
  const all = extractImgSrcUrls(html)
  const unique = new Set<string>()
  for (const url of all) {
    if (!isOfficialMediaImageUrl(url)) {
      unique.add(url)
    }
  }
  return Array.from(unique)
}

/**
 * Guard untuk UI CMS Web:
 * Memastikan pengguna UI web tidak dapat menyuntikkan URL gambar eksternal baru melalui HTML/paste.
 * URL gambar eksternal yang sudah ada sebelumnya di artikel (misal hasil penyematan AI melalui MCP
 * yang telah terverifikasi) tetap diizinkan agar penyuntingan/publikasi oleh Redaksi berjalan lancar.
 */
export function findUnauthorizedNewExternalImages(
  newHtml: string | null | undefined,
  allowedExistingHtmls: Array<string | null | undefined> = []
): string[] {
  const newExternalUrls = extractExternalImgUrls(newHtml)
  if (newExternalUrls.length === 0) return []

  const existingAllowedSet = new Set<string>()
  for (const existingHtml of allowedExistingHtmls) {
    for (const url of extractExternalImgUrls(existingHtml)) {
      existingAllowedSet.add(url)
    }
  }

  return newExternalUrls.filter((url) => !existingAllowedSet.has(url))
}

/**
 * Validasi keamanan URL eksternal (Anti-SSRF & HTTPS wajib).
 */
export function isSafePublicHttpsUrl(rawUrl: string): { ok: true; url: URL } | { ok: false; reason: string } {
  const trimmed = decodeBasicHtmlEntities(rawUrl || '')
  if (!trimmed) {
    return { ok: false, reason: 'URL gambar kosong.' }
  }
  if (/^\s*(?:javascript|data|vbscript|file|blob):/i.test(trimmed)) {
    return { ok: false, reason: 'Skema URL tidak aman.' }
  }

  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    return { ok: false, reason: 'Format URL tidak valid.' }
  }

  if (parsed.protocol !== 'https:') {
    return { ok: false, reason: 'URL gambar eksternal wajib menggunakan protokol HTTPS.' }
  }

  if (parsed.username || parsed.password) {
    return { ok: false, reason: 'URL tidak boleh memuat kredensial.' }
  }

  if (parsed.port && parsed.port !== '443') {
    return { ok: false, reason: 'Port non-standar tidak diizinkan.' }
  }

  const host = parsed.hostname.toLowerCase().replace(/\.$/, '')
  if (!host || !host.includes('.')) {
    return { ok: false, reason: 'Hostname tidak valid.' }
  }

  // Tolak IPv6 literal, IPv4 literal, localhost, dan domain privat/internal
  if (host.includes(':') || host.startsWith('[') || /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) || /^\d+$/.test(host)) {
    return { ok: false, reason: 'Alamat IP langsung tidak diizinkan.' }
  }

  const blockedSuffixes = [
    '.localhost',
    '.local',
    '.internal',
    '.lan',
    '.home',
    '.corp',
    '.intranet',
    '.arpa',
    '.localdomain'
  ]
  if (host === 'localhost' || blockedSuffixes.some((suffix) => host.endsWith(suffix))) {
    return { ok: false, reason: 'Host internal tidak diizinkan.' }
  }

  return { ok: true, url: parsed }
}

function hasValidRasterMagicBytes(bytes: Uint8Array): boolean {
  if (bytes.length < 4) return false
  // JPEG / PNG / WEBP via magic-bytes helper
  const ab = new ArrayBuffer(bytes.byteLength)
  new Uint8Array(ab).set(bytes)
  if (isSafeImage(ab)) {
    return true
  }
  // GIF87a / GIF89a
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) {
    return true
  }
  // AVIF (ISO BMFF ftyp box: ....ftypavif / ....ftypavis)
  if (
    bytes.length >= 12 &&
    bytes[4] === 0x66 &&
    bytes[5] === 0x74 &&
    bytes[6] === 0x79 &&
    bytes[7] === 0x70 &&
    bytes[8] === 0x61 &&
    bytes[9] === 0x76 &&
    bytes[10] === 0x69
  ) {
    return true
  }
  return false
}

async function fetchWithSafeRedirects(
  startUrl: string,
  method: 'HEAD' | 'GET',
  extraHeaders: Record<string, string> = {}
): Promise<{ ok: true; response: Response } | { ok: false; reason: string }> {
  let currentUrl = startUrl
  for (let hop = 0; hop <= 3; hop++) {
    const safeCheck = isSafePublicHttpsUrl(currentUrl)
    if (!safeCheck.ok) {
      return { ok: false, reason: safeCheck.reason }
    }

    let res: Response
    try {
      res = await fetch(safeCheck.url.toString(), {
        method,
        redirect: 'manual',
        signal: AbortSignal.timeout(6000),
        headers: {
          'User-Agent': 'AsistenGuru-MediaVerifier/1.0 (+https://asisten-guru.id)',
          Accept: 'image/avif,image/webp,image/png,image/jpeg,image/gif,*/*;q=0.5',
          ...extraHeaders
        }
      })
    } catch (err: any) {
      const msg = String(err?.name || err?.message || '').toLowerCase()
      if (msg.includes('timeout') || msg.includes('abort')) {
        return { ok: false, reason: 'Koneksi ke server gambar terlalu lambat (timeout).' }
      }
      return { ok: false, reason: 'Server gambar tidak dapat dijangkau.' }
    }

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location')
      await res.body?.cancel().catch(() => {})
      if (!location) {
        return { ok: false, reason: `Pengalihan URL tidak valid (HTTP ${res.status}).` }
      }
      try {
        currentUrl = new URL(location, safeCheck.url).toString()
      } catch {
        return { ok: false, reason: 'URL tujuan pengalihan tidak valid.' }
      }
      continue
    }

    return { ok: true, response: res }
  }

  return { ok: false, reason: 'Terlalu banyak pengalihan (redirect) pada URL gambar.' }
}

/**
 * Memverifikasi apakah sebuah URL gambar eksternal benar-benar hidup, publik, dan merespons berkas gambar sah.
 */
async function verifySingleExternalImageReachable(
  rawUrl: string
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const safeCheck = isSafePublicHttpsUrl(rawUrl)
  if (!safeCheck.ok) {
    return { ok: false, reason: safeCheck.reason }
  }

  // 1. Coba HEAD terlebih dahulu agar hemat bandwidth
  const headAttempt = await fetchWithSafeRedirects(safeCheck.url.toString(), 'HEAD')
  if (headAttempt.ok) {
    const res = headAttempt.response
    const contentType = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()
    await res.body?.cancel().catch(() => {})

    if (res.ok && ALLOWED_EXTERNAL_IMAGE_MIMES.has(contentType)) {
      return { ok: true }
    }
    if (res.status === 404 || res.status === 410) {
      return { ok: false, reason: `Gambar tidak ditemukan (HTTP ${res.status}).` }
    }
    if (res.ok && contentType.startsWith('text/')) {
      return { ok: false, reason: `URL mengembalikan halaman teks/HTML (${contentType}), bukan berkas gambar langsung.` }
    }
    if (res.ok && contentType === 'image/svg+xml') {
      return { ok: false, reason: 'Format SVG eksternal tidak diizinkan. Gunakan berkas gambar JPG, PNG, WEBP, GIF, atau AVIF.' }
    }
    // Jika HEAD ditolak (403/405/501) atau Content-Type tidak jelas, lanjutkan ke fallback GET parsial
  }

  // 2. Fallback GET parsial (Range 0-1023) untuk CDN yang menolak HEAD
  let getAttempt = await fetchWithSafeRedirects(safeCheck.url.toString(), 'GET', {
    Range: 'bytes=0-1023'
  })
  if (getAttempt.ok && getAttempt.response.status === 416) {
    await getAttempt.response.body?.cancel().catch(() => {})
    getAttempt = await fetchWithSafeRedirects(safeCheck.url.toString(), 'GET')
  }
  if (!getAttempt.ok) {
    return { ok: false, reason: getAttempt.reason }
  }

  const res = getAttempt.response
  const contentType = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()

  if (res.status !== 200 && res.status !== 206) {
    await res.body?.cancel().catch(() => {})
    return { ok: false, reason: `URL gambar gagal dimuat (HTTP ${res.status}).` }
  }

  if (contentType === 'image/svg+xml') {
    await res.body?.cancel().catch(() => {})
    return { ok: false, reason: 'Format SVG eksternal tidak diizinkan. Gunakan berkas gambar JPG, PNG, WEBP, GIF, atau AVIF.' }
  }

  if (contentType.startsWith('text/') || contentType === 'application/json') {
    await res.body?.cancel().catch(() => {})
    return { ok: false, reason: `URL mengembalikan respons non-gambar (${contentType}).` }
  }

  // Baca maksimal 64 byte pertama untuk memastikan body bukan kosong/rusak dan cek magic bytes bila perlu
  let firstChunk = new Uint8Array(0)
  try {
    if (res.body) {
      const reader = res.body.getReader()
      const { value } = await reader.read()
      if (value) {
        firstChunk = value.slice(0, 64)
      }
      await reader.cancel().catch(() => {})
    }
  } catch {
    await res.body?.cancel().catch(() => {})
  }

  if (ALLOWED_EXTERNAL_IMAGE_MIMES.has(contentType)) {
    if (firstChunk.length === 0) {
      return { ok: false, reason: 'Berkas gambar kosong atau tidak dapat dibaca.' }
    }
    return { ok: true }
  }

  if (firstChunk.length >= 4 && hasValidRasterMagicBytes(firstChunk)) {
    return { ok: true }
  }

  return {
    ok: false,
    reason: `Tipe berkas tidak valid sebagai gambar (${contentType || 'tidak diketahui'}). Gunakan tautan langsung ke berkas JPG, PNG, WEBP, GIF, atau AVIF.`
  }
}

/**
 * Validasi komprehensif untuk seluruh <img> eksternal yang disisipkan AI melalui MCP:
 * 1. Maksimal 10 gambar eksternal per artikel.
 * 2. Setiap gambar eksternal wajib memiliki alt text deskriptif (>= 3 karakter).
 * 3. Setiap gambar eksternal baru wajib dibungkus <figure> dengan <figcaption> yang memuat
 *    deskripsi gambar beserta informasi sumber & lisensi/izin penggunaan.
 * 4. Setiap URL gambar eksternal baru diverifikasi langsung secara live (anti-link fiktif / broken / SSRF).
 */
export async function verifyExternalImagesForMcp(
  html: string,
  existingHtml?: string | null
): Promise<{ ok: true } | { ok: false; message: string }> {
  if (!html) return { ok: true }

  const existingExternalSet = new Set<string>(extractExternalImgUrls(existingHtml))

  // Kumpulkan seluruh <figure> valid beserta gambar di dalamnya
  const figureRegex = /<figure\b[^>]{0,500}>([\s\S]{0,6000}?)<\/figure>/gi
  const imagesWithValidCaption = new Set<string>()
  const imagesMissingLicenseInCaption = new Set<string>()
  let figMatch: RegExpExecArray | null

  while ((figMatch = figureRegex.exec(html)) !== null) {
    const figureInner = figMatch[1] || ''
    const figcaptionMatch = figureInner.match(/<figcaption\b[^>]{0,500}>([\s\S]{0,2000}?)<\/figcaption>/i)
    const captionPlainText = figcaptionMatch ? stripTagsQuick(figcaptionMatch[1] || '') : ''
    const imgsInFigure = extractExternalImgUrls(figureInner)

    for (const imgUrl of imgsInFigure) {
      if (captionPlainText.length >= 10 && LICENSE_ATTRIBUTION_REGEX.test(captionPlainText)) {
        imagesWithValidCaption.add(imgUrl)
      } else if (captionPlainText.length > 0) {
        imagesMissingLicenseInCaption.add(imgUrl)
      }
    }
  }

  // Periksa semua tag <img> eksternal
  const imgTagRegex = /<img\b[^>]{0,2000}>/gi
  const externalUrlsToVerify = new Set<string>()
  const missingAltUrls: string[] = []
  const missingCaptionUrls: string[] = []
  const missingLicenseUrls: string[] = []

  let imgMatch: RegExpExecArray | null
  while ((imgMatch = imgTagRegex.exec(html)) !== null) {
    const tag = imgMatch[0]
    const srcMatch = tag.match(/\bsrc\s*=\s*(?:"([^"]{1,2000})"|'([^']{1,2000})'|([^\s"'=<>`]{1,2000}))/i)
    const rawSrc = srcMatch?.[1] || srcMatch?.[2] || srcMatch?.[3] || ''
    if (!rawSrc.trim()) continue

    const decodedSrc = decodeBasicHtmlEntities(rawSrc)
    if (isOfficialMediaImageUrl(decodedSrc)) continue

    const isLegacyUnchanged = existingExternalSet.has(decodedSrc)
    if (!isLegacyUnchanged) {
      externalUrlsToVerify.add(decodedSrc)

      const altMatch = tag.match(/\balt\s*=\s*(?:"([^"]{0,500})"|'([^']{0,500})')/i)
      const altVal = (altMatch?.[1] ?? altMatch?.[2] ?? '').trim()
      if (altVal.length < 3) {
        missingAltUrls.push(decodedSrc)
      }

      if (!imagesWithValidCaption.has(decodedSrc)) {
        if (imagesMissingLicenseInCaption.has(decodedSrc)) {
          missingLicenseUrls.push(decodedSrc)
        } else {
          missingCaptionUrls.push(decodedSrc)
        }
      }
    }
  }

  const allUniqueExternal = extractExternalImgUrls(html)
  if (allUniqueExternal.length > MAX_EXTERNAL_IMAGES_PER_ARTICLE) {
    return {
      ok: false,
      message: `Artikel memuat terlalu banyak gambar eksternal (${allUniqueExternal.length}). Batas maksimal adalah ${MAX_EXTERNAL_IMAGES_PER_ARTICLE} gambar eksternal per artikel.`
    }
  }

  if (missingAltUrls.length > 0) {
    return {
      ok: false,
      message: `Setiap gambar eksternal wajib memiliki atribut alt yang deskriptif (minimal 3 karakter). Lengkapi atribut alt pada gambar: ${missingAltUrls[0]}`
    }
  }

  if (missingCaptionUrls.length > 0 || missingLicenseUrls.length > 0) {
    const sampleUrl = missingLicenseUrls[0] || missingCaptionUrls[0]
    return {
      ok: false,
      message: `Setiap gambar eksternal WAJIB dibungkus elemen <figure> dengan deskripsi gambar (<figcaption>) yang mencantumkan sumber serta lisensi/izin penggunaan secara eksplisit (misal: CC BY-SA 4.0, Unsplash License, Pexels, Pixabay, Wikimedia Commons, atau Domain Publik). Perbaiki struktur HTML untuk gambar (${sampleUrl}) menggunakan format: <figure><img src="..." alt="..." /><figcaption>Deskripsi gambar. Sumber: Nama Pemilik/Platform (Lisensi: ...).</figcaption></figure>.`
    }
  }

  // Verifikasi ketersediaan & tipe gambar secara langsung (paralel, maks 10 URL)
  const urlsList = Array.from(externalUrlsToVerify)
  if (urlsList.length > 0) {
    const results = await Promise.all(
      urlsList.map(async (url) => ({
        url,
        check: await verifySingleExternalImageReachable(url)
      }))
    )

    const failed = results.find((r) => !r.check.ok)
    if (failed && !failed.check.ok) {
      return {
        ok: false,
        message: `Gambar eksternal tidak dapat dimuat (${failed.url}): ${failed.check.reason} Pastikan Anda hanya menyematkan URL gambar nyata yang aktif, publik, dan dapat dimuat (dilarang menggunakan tautan fiktif), atau unggah gambar langsung melalui tool upload_article_media.`
      }
    }
  }

  return { ok: true }
}

export interface ExternalBodyLinksAnalysis {
  count: number
  links: string[]
  hasAuthoritativeSource: boolean
}

/**
 * Menghitung tautan eksternal pada badan teks artikel (untuk evaluasi GEO K2 & guardrail MCP).
 * Pengecualian (TIDAK dihitung dalam batas maksimal 2 tautan eksternal):
 * 1. Tautan internal ekosistem Asisten Guru maupun path relatif.
 * 2. Tautan kredit/lisensi gambar yang berada di dalam elemen <figcaption>...</figcaption>.
 * 3. Tautan yang secara langsung membungkus <img> atau tautan khusus lisensi gambar (rel="license" / creativecommons.org/licenses).
 */
export function analyzeExternalBodyLinks(html: string | null | undefined): ExternalBodyLinksAnalysis {
  if (!html) {
    return { count: 0, links: [], hasAuthoritativeSource: false }
  }

  const safeContent = html.slice(0, 100_000)

  // Kecualikan seluruh tautan di dalam deskripsi gambar (<figcaption>) karena merupakan atribusi/lisensi gambar
  const withoutFigcaption = safeContent.replace(/<figcaption\b[^>]{0,500}>[\s\S]{0,3000}?<\/figcaption>/gi, ' ')

  const anchorRegex = /<a\b([^>]{0,1000})>([\s\S]{0,1000}?)<\/a>/gi
  const links: string[] = []
  let hasAuthoritativeSource = false
  let match: RegExpExecArray | null

  while ((match = anchorRegex.exec(withoutFigcaption)) !== null) {
    const attrs = match[1] || ''
    const innerHtml = match[2] || ''

    // Kecualikan tautan yang langsung membungkus gambar (<a><img ...></a>)
    if (/<img\b/i.test(innerHtml)) continue

    // Kecualikan tautan yang ditandai secara eksplisit sebagai lisensi/kredit gambar
    if (/\brel\s*=\s*["'][^"']*\blicense\b[^"']*["']/i.test(attrs) || /\bdata-(?:license|image-credit|attribution)\b/i.test(attrs)) {
      continue
    }

    const hrefMatch = attrs.match(/\bhref\s*=\s*(?:"([^"]{1,1500})"|'([^']{1,1500})')/i)
    const rawHref = hrefMatch?.[1] || hrefMatch?.[2] || ''
    const href = decodeBasicHtmlEntities(rawHref)
    if (!href || !/^https?:\/\//i.test(href)) continue

    let parsed: URL
    try {
      parsed = new URL(href)
    } catch {
      continue
    }

    const host = parsed.hostname.toLowerCase()
    if (INTERNAL_SITE_HOSTS.has(host)) continue

    // Kecualikan tautan halaman lisensi gambar (mis. creativecommons.org/licenses/... atau /license)
    const isLicenseUrl =
      IMAGE_LICENSE_HOST_PATTERNS.some((p) => p.test(host)) &&
      /\/(?:licenses|publicdomain|license|service\/license)\b/i.test(parsed.pathname)
    if (isLicenseUrl) continue

    links.push(href)
    if (AUTHORITATIVE_DOMAIN_REGEX.test(href)) {
      hasAuthoritativeSource = true
    }
  }

  return {
    count: links.length,
    links,
    hasAuthoritativeSource
  }
}
