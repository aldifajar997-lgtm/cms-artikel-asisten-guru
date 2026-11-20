import { Bindings } from '../types'

export const DEFAULT_WA_TEMPLATES: Record<string, string> = {
  wa_template_seller_approved: `Halo Bapak/Ibu *{{nama_mitra}}*,

Kabar gembira! Permohonan pendaftaran kemitraan Anda di *Asisten Guru* telah *DISETUJUI* oleh Tim Kurasi. 🎉

Kini Anda resmi menjadi Mitra Kreator Produk Edukasi. Silakan login ke Portal Mitra untuk mulai melengkapi etalase toko dan mengunggah karya digital Anda:
👉 {{portal_mitra_url}}

Tips Awal untuk Mitra:
1. Lengkapi profil toko & bio singkat Anda.
2. Unggah modul ajar, perangkat kurikulum, atau LKPD berformat ZIP/PDF sesuai panduan SOP.
3. Cantumkan rekening pencairan royalti yang valid.

Jika membutuhkan bantuan kurasi, silakan balas pesan ini. Selamat berkarya bersama komunitas guru Indonesia! 🇮🇩✨

Salam hangat,
*Tim Kemitraan Asisten Guru*`,

  wa_template_product_approved: `Halo Bapak/Ibu *{{nama_mitra}}*,

Produk digital Anda telah selesai dikurasi dan *RESMI DITERBITKAN* di marketplace Asisten Guru! 🚀

📦 *Judul Produk:* {{judul_produk}}
💰 *Harga:* {{harga_produk}}
🔗 *Tautan Produk:* {{url_produk}}

Produk Anda kini sudah dapat dilihat, dibeli, dan diunduh oleh para pendidik di seluruh Indonesia.

Pantau laporan kunjungan dan transaksi penjualan secara real-time di Dashboard Mitra Anda:
👉 {{dashboard_mitra_url}}

Terima kasih atas kontribusi terbaik Anda dalam memajukan pendidikan Indonesia!

Salam hangat,
*Tim Kurasi Asisten Guru*`,

  wa_template_product_revision: `Halo Bapak/Ibu *{{nama_mitra}}*,

Produk Anda yang berjudul *{{judul_produk}}* telah ditinjau oleh Tim Kurator kami. Terdapat beberapa hal yang perlu disesuaikan agar produk siap dipublikasikan:

📝 *Catatan Perbaikan:*
"{{catatan_kurasi}}"

Silakan perbarui berkas atau informasi produk Anda melalui Portal Mitra:
👉 {{portal_mitra_url}}

Setelah direvisi, produk akan kami prioritaskan kembali untuk peninjauan. Terima kasih atas kerja samanya! 🙏

Salam hangat,
*Tim Kurasi Asisten Guru*`,

  wa_template_seller_rejected: `Halo Bapak/Ibu *{{nama_mitra}}*,

Terima kasih atas minat Anda untuk bergabung sebagai Mitra di Asisten Guru.

Setelah meninjau berkas pendaftaran Anda, mohon maaf saat ini pengajuan kemitraan Anda belum dapat kami setujui dengan alasan:
"{{catatan_kurasi}}"

Anda dapat memperbarui data atau mengajukan kembali di kemudian hari melalui:
👉 {{portal_mitra_url}}

Salam hangat,
*Tim Kemitraan Asisten Guru*`
}

/**
 * Mengganti tag placeholder {{nama_tag}} dengan nilai variabel dinamis
 */
export function compileTemplate(template: string, variables: Record<string, string | number | null | undefined>): string {
  let result = template || ''
  for (const [key, rawVal] of Object.entries(variables)) {
    const val = rawVal !== null && rawVal !== undefined ? String(rawVal) : ''
    const regex = new RegExp(`{{${key}}}`, 'g')
    result = result.replace(regex, val)
  }
  return result
}

/**
 * Format nomor telepon ke format internasional standar Indonesia (62xxx)
 */
export function formatIndonesianPhone(phone: string): string {
  if (!phone) return ''
  let cleaned = phone.replace(/[^0-9]/g, '')
  if (cleaned.startsWith('0')) {
    cleaned = '62' + cleaned.slice(1)
  } else if (cleaned.startsWith('+62')) {
    cleaned = cleaned.slice(1)
  } else if (!cleaned.startsWith('62')) {
    cleaned = '62' + cleaned
  }
  return cleaned
}

/**
 * Membuat tautan wa.me langsung untuk kebutuhan fallback / quick-action admin
 */
export function buildWhatsAppChatUrl(phone: string, message: string): string {
  const formattedPhone = formatIndonesianPhone(phone)
  if (!formattedPhone) return ''
  return `https://wa.me/${formattedPhone}?text=${encodeURIComponent(message)}`
}

/**
 * Mengambil template pesan dari KV Cache / DB settings dengan fallback otomatis ke DEFAULT_WA_TEMPLATES
 */
export async function getWhatsAppTemplate(db: D1Database, key: string, kv?: KVNamespace): Promise<string> {
  const cacheKey = `cache:wa_template:${key}`
  if (kv) {
    try {
      const cached = await kv.get(cacheKey)
      if (cached && cached.trim().length > 0) {
        return cached
      }
    } catch {
      // Lanjut ke D1 jika KV gagal dibaca
    }
  }

  try {
    const row = await db.prepare('SELECT value FROM settings WHERE key = ?').bind(key).first<{ value: string }>()
    if (row?.value && row.value.trim().length > 0) {
      if (kv) {
        await kv.put(cacheKey, row.value, { expirationTtl: 86400 }).catch(() => {})
      }
      return row.value
    }
  } catch (err) {
    console.warn(`[Notification] Gagal membaca setting ${key} dari database, menggunakan template default.`, err)
  }

  const fallback = DEFAULT_WA_TEMPLATES[key] || ''
  if (kv && fallback) {
    await kv.put(cacheKey, fallback, { expirationTtl: 86400 }).catch(() => {})
  }
  return fallback
}

/**
 * Mengirim pesan WhatsApp melalui microservice gateway eksternal (Baileys/WPPConnect)
 */
export async function sendWhatsAppNotification({
  phone,
  message,
  env
}: {
  phone: string
  message: string
  env: Bindings
}): Promise<{ success: boolean; error?: string }> {
  const gatewayUrl = env.WA_GATEWAY_URL
  const gatewayKey = env.WA_GATEWAY_KEY

  if (!gatewayUrl) {
    return { success: false, error: 'WA_GATEWAY_URL belum dikonfigurasi' }
  }

  const formattedPhone = formatIndonesianPhone(phone)
  if (!formattedPhone) {
    return { success: false, error: 'Nomor telepon tujuan tidak valid' }
  }

  if (!message || message.trim().length === 0) {
    return { success: false, error: 'Isi pesan kosong' }
  }

  try {
    const cleanUrl = gatewayUrl.replace(/\/+$/, '')
    const res = await fetch(`${cleanUrl}/send-message`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': gatewayKey || ''
      },
      body: JSON.stringify({
        phone: formattedPhone,
        message: message.trim()
      })
    })

    if (!res.ok) {
      const errText = await res.text().catch(() => 'Status code: ' + res.status)
      console.error('[Notification] Gagal mengirim pesan ke WA Gateway:', res.status, errText)
      if (env.DB_LOGS) {
        await env.DB_LOGS.prepare(`
          INSERT INTO wa_notification_logs (id, recipient_phone, status, error_message)
          VALUES (?, ?, 'failed', ?)
        `).bind(crypto.randomUUID(), formattedPhone, `Gateway ${res.status}: ${errText.slice(0, 200)}`).run().catch(() => {})
      }
      return { success: false, error: `Gateway error: ${res.status}` }
    }

    if (env.DB_LOGS) {
      await env.DB_LOGS.prepare(`
        INSERT INTO wa_notification_logs (id, recipient_phone, status, error_message)
        VALUES (?, ?, 'sent', NULL)
      `).bind(crypto.randomUUID(), formattedPhone).run().catch(() => {})
    }

    return { success: true }
  } catch (err: any) {
    console.error('[Notification] Error koneksi ke WA Gateway:', err?.message || err)
    if (env.DB_LOGS) {
      await env.DB_LOGS.prepare(`
        INSERT INTO wa_notification_logs (id, recipient_phone, status, error_message)
        VALUES (?, ?, 'failed', ?)
      `).bind(crypto.randomUUID(), formattedPhone, String(err?.message || 'Connection error').slice(0, 200)).run().catch(() => {})
    }
    return { success: false, error: err?.message || 'Connection error' }
  }
}

/**
 * Mencatat riwayat perubahan slug SEO (301 Redirect) ke DB_LOGS.
 * Dirancang 100% aman & non-blocking agar kegagalan pencatatan redirect tidak membatalkan pembaruan artikel/produk.
 */
export async function recordSlugHistory(
  env: Bindings,
  type: 'post' | 'product',
  referenceId: string,
  oldSlug: string,
  newSlug: string
): Promise<void> {
  try {
    const sql = `
      INSERT INTO slug_history (id, type, reference_id, old_slug, new_slug)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(old_slug, type) DO UPDATE SET new_slug = excluded.new_slug, reference_id = excluded.reference_id
    `
    const id = crypto.randomUUID()
    const targetDb = env.DB_LOGS || env.DB
    await targetDb.prepare(sql).bind(id, type, referenceId, oldSlug, newSlug).run().catch((err) => {
      console.error('[DB_LOGS Slug History Write Error]:', err)
    })
  } catch (outerErr) {
    console.error('[recordSlugHistory Non-Fatal Error]:', outerErr)
  }
}

/**
 * Membaca riwayat slug SEO (301 Redirect) dari DB_LOGS.
 */
export async function lookupSlugHistory(
  env: Bindings,
  type: 'post' | 'product',
  oldSlug: string
): Promise<{ reference_id: string } | null> {
  const sql = `SELECT reference_id FROM slug_history WHERE old_slug = ? AND type = ?`
  const targetDb = env.DB_LOGS || env.DB
  return await targetDb.prepare(sql).bind(oldSlug, type).first<{ reference_id: string }>().catch(() => null)
}

/**
 * Mencatat jejak audit kurasi / tindakan admin ke DB_LOGS secara non-blocking.
 */
export async function recordAdminAuditLog(
  env: Bindings,
  entry: {
    actorId: string
    action: string
    targetType: 'user' | 'product' | 'post' | 'media' | 'legal'
    targetId: string
    metadata?: Record<string, any>
  }
): Promise<void> {
  if (!env.DB_LOGS) return
  await env.DB_LOGS.prepare(`
    INSERT INTO admin_audit_logs (id, actor_id, action, target_type, target_id, metadata)
    VALUES (?, ?, ?, ?, ?, ?)
  `).bind(
    crypto.randomUUID(),
    entry.actorId,
    entry.action,
    entry.targetType,
    entry.targetId,
    entry.metadata ? JSON.stringify(entry.metadata) : null
  ).run().catch((err) => {
    console.warn('[AuditLog] Gagal mencatat audit trail ke DB_LOGS:', err)
  })
}
