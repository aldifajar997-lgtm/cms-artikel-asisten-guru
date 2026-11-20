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
};

export function compileTemplate(template: string, variables: Record<string, string | number | null | undefined>): string {
  let result = template || '';
  for (const [key, rawVal] of Object.entries(variables)) {
    const val = rawVal !== null && rawVal !== undefined ? String(rawVal) : '';
    const regex = new RegExp(`{{${key}}}`, 'g');
    result = result.replace(regex, val);
  }
  return result;
}

export function formatIndonesianPhone(phone: string): string {
  if (!phone) return '';
  let cleaned = phone.replace(/[^0-9]/g, '');
  if (cleaned.startsWith('0')) {
    cleaned = '62' + cleaned.slice(1);
  } else if (cleaned.startsWith('+62')) {
    cleaned = cleaned.slice(1);
  } else if (!cleaned.startsWith('62')) {
    cleaned = '62' + cleaned;
  }
  return cleaned;
}

export function buildWhatsAppChatUrl(phone: string, message: string): string {
  const formattedPhone = formatIndonesianPhone(phone);
  if (!formattedPhone) return '';
  return `https://wa.me/${formattedPhone}?text=${encodeURIComponent(message)}`;
}
