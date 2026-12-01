/**
 * Centralized SEO, GEO (Generative Engine Optimization) & SOP Engine
 * Single Source of Truth untuk Backend CMS3 dan AI Agent MCP.
 * Setiap pembaruan pada ceklis, bobot skor, atau SOP di modul ini akan otomatis
 * langsung dipahami oleh AI Agent saat membaca MCP Resources atau memanggil MCP Tools.
 */

import {
  analyzeExternalBodyLinks,
  MAX_EXTERNAL_BODY_LINKS,
  MAX_SECONDARY_KEYWORDS
} from '../utils/content-guard';

export const SEO_GEO_ENGINE_VERSION = '2026.11-v1.1';
export const CLUB_85_THRESHOLD = 85;
export const DEFAULT_TARGET_MIN_WORDS = 1000;

export interface CheckItemResult {
  id: string;
  label: string;
  status: 'good' | 'warning' | 'bad';
  detail: string;
  max_points?: number;
  earned_points?: number;
}

export interface SEOAnalysisResult {
  score: number;
  keywordDensity: number;
  keywordCount: number;
  wordCount: number;
  readingTime: number;
  h2Count: number;
  h3Count: number;
  internalLinksCount: number;
  checks: CheckItemResult[];
}

export interface GEOAnalysisResult {
  score: number;
  checks: CheckItemResult[];
}

export interface CombinedSeoGeoReport {
  engine_version: string;
  club_85_target: number;
  is_club_85_achieved: boolean;
  summary_verdict: string;
  seo: SEOAnalysisResult;
  geo: GEOAnalysisResult;
  actionable_recommendations: string[];
}

/**
 * Definisi Dinamis Rubrik Ceklis SEO & GEO
 * Apabila daftar ini diperbarui di masa depan, AI Agent akan otomatis membacanya
 * melalui MCP Resource `cms://guidelines/seo-geo` dan Tool `get_writer_sop_and_guidelines`.
 */
export function getSeoGeoChecklistSchema(targetWords: number = DEFAULT_TARGET_MIN_WORDS) {
  return {
    version: SEO_GEO_ENGINE_VERSION,
    target_club_85: {
      min_seo_score: CLUB_85_THRESHOLD,
      min_geo_score: CLUB_85_THRESHOLD,
      description:
        'Klub 85+ adalah ambang batas mutu redaksi Asisten Guru di mana Skor SEO >= 85 dan Skor GEO >= 85. Naskah yang mencapai standar ini diprioritaskan dalam kurasi Editor dan memiliki probabilitas tertinggi disitir oleh Google AI Overviews, Perplexity, & ChatGPT Search.'
    },
    seo_checklist: [
      {
        id: 'kw-defined',
        max_points: 10,
        label: 'Kata Kunci Utama Ditentukan',
        rule: 'Wajib mengisi focus_keyword yang spesifik sesuai search intent.'
      },
      {
        id: 'kw-title',
        max_points: 10,
        label: 'Kata Kunci di Judul (H1) & Panjang Optimal',
        rule: 'Judul artikel wajib memuat focus_keyword. Panjang judul ideal 35–65 karakter agar tidak terpotong di SERP.'
      },
      {
        id: 'kw-intro',
        max_points: 10,
        label: 'Kata Kunci di Paragraf Pembuka (100 Kata Pertama)',
        rule: 'Focus keyword wajib muncul di dalam 100 kata pertama naskah untuk menegaskan relevansi topik sejak awal.'
      },
      {
        id: 'kw-h2',
        max_points: 10,
        label: 'Kata Kunci di Sub-heading (H2)',
        rule: 'Minimal satu elemen <h2> harus memuat focus_keyword.'
      },
      {
        id: 'kw-density',
        max_points: 10,
        label: 'Distribusi Kata Kunci Natural (Anti-Keyword Stuffing)',
        rule: 'Focus keyword muncul minimal 2 kali dengan densitas <= 2.5% (ideal 0.5% - 2.0%). Hindari pengulangan berlebihan (> 2.5%).'
      },
      {
        id: 'kw-lsi',
        max_points: 10,
        label: 'Optimasi LSI / Secondary Keywords Semantik (Maks. 5)',
        rule: `Sertakan 3–${MAX_SECONDARY_KEYWORDS} secondary_keywords (MAKSIMAL ${MAX_SECONDARY_KEYWORDS} kata kunci turunan/sinonim) dan pastikan 100% kata kunci turunan tersebut muncul secara alami di dalam teks.`
      },
      {
        id: 'headings-ok',
        max_points: 10,
        label: 'Struktur Sub-heading Berjenjang (H2 & H3)',
        rule: 'Gunakan minimal 2 tag <h2> (dan <h3> untuk sub-rincian) guna memecah struktur pembahasan.'
      },
      {
        id: 'internal-links',
        max_points: 10,
        label: 'Jaringan Tautan Internal (Internal Links)',
        rule: 'Sematkan minimal 2 tautan internal (<a href="https://asisten-guru.id/..."> atau path relatif "/...") ke artikel/produk terkait di ekosistem Asisten Guru.'
      },
      {
        id: 'images-alt',
        max_points: 10,
        label: 'Media Visual, Alt Text & Lisensi Gambar',
        rule: 'Sertakan featured_image beserta featured_image_alt yang deskriptif. Seluruh tag <img> di dalam konten wajib memiliki atribut alt yang terisi. Khusus penyematan gambar eksternal via HTML di MCP, URL wajib aktif/dapat dimuat (bukan link fiktif) dan WAJIB dibungkus <figure> serta <figcaption> yang mencantumkan deskripsi beserta sumber & lisensi/izin gambar.'
      },
      {
        id: 'meta-desc',
        max_points: 10,
        label: 'Panjang Meta Description Optimal',
        rule: 'Isi meta_description dengan panjang antara 110 hingga 160 karakter (ideal 120–160 karakter) yang merangkum isi dan memicu klik (CTR).'
      },
      {
        id: 'word-count',
        max_points: 10,
        label: 'Panjang & Kedalaman Konten',
        rule: `Jumlah kata bersih minimal mencapai target ${targetWords} kata agar pembahasan tuntas dan bebas dari kategori thin content.`
      }
    ],
    geo_checklist: [
      {
        id: 'k1',
        category: 'Bukti & Kredibilitas Data (35 Poin)',
        max_points: 15,
        label: 'Statistik & Data Terukur Berkonteks',
        rule: 'Sertakan minimal 2 data kuantitatif nyata (persentase %, nominal Rp/rupiah, jumlah orang/guru/siswa/sekolah/peserta/dokumen/kuota, atau rasio X:Y). Catatan: Angka tahun saja (misal 2026) TIDAK dihitung sebagai data statistik.'
      },
      {
        id: 'k2',
        category: 'Bukti & Kredibilitas Data (35 Poin)',
        max_points: 10,
        label: 'Sumber Eksternal Otoritatif Terukur (Maks. 2 Link)',
        rule: `Sematkan 1–${MAX_EXTERNAL_BODY_LINKS} tautan eksternal rujukan teks (MAKSIMAL ${MAX_EXTERNAL_BODY_LINKS} tautan eksternal agar kredibilitas dan orisinalitas artikel tetap terjaga), dengan minimal 1 menuju domain otoritatif/primer (.go.id, .kemdikbud.go.id, .ac.id, .edu, .org, doi.org, wikipedia.org, sciencedirect.com, researchgate.net). Pengecualian: tautan sumber/lisensi gambar di dalam <figcaption> TIDAK dihitung dalam batas maksimal ${MAX_EXTERNAL_BODY_LINKS} tautan eksternal ini.`
      },
      {
        id: 'k3',
        category: 'Bukti & Kredibilitas Data (35 Poin)',
        max_points: 10,
        label: 'Kutipan Langsung Pakar / Regulasi (Blockquote)',
        rule: 'Gunakan minimal 1 elemen <blockquote>...</blockquote> yang memuat pernyataan resmi pakar, pejabat pendidikan, atau kutipan pasal regulasi resmi.'
      },
      {
        id: 's1-qa',
        category: 'Struktur & Ekstraksi RAG AI (35 Poin)',
        max_points: 10,
        label: 'Sub-heading Pola Tanya-Jawab (Q&A)',
        rule: 'Gunakan minimal 1 sub-heading <h2> atau <h3> yang berformat pertanyaan (diakhiri tanda "?" atau diawali kata tanya: Apa, Bagaimana, Mengapa, Kapan, Siapa, Dimana, Berapa, Kenapa, Apakah).'
      },
      {
        id: 's2-struct',
        category: 'Struktur & Ekstraksi RAG AI (35 Poin)',
        max_points: 10,
        label: 'Tabel Data Terstruktur / Daftar Poin',
        rule: 'Sertakan elemen <table> (10 poin penuh) untuk matriks perbandingan/data terstruktur, atau minimal daftar <ul>/<ol> (8 poin).'
      },
      {
        id: 's3-chunking',
        category: 'Struktur & Ekstraksi RAG AI (35 Poin)',
        max_points: 10,
        label: 'Direct Answer Nugget & Bebas Dinding Teks',
        rule: 'Pastikan setiap paragraf <p> tidak melebihi 100 kata (bebas wall of text) dan terdapat minimal 1 paragraf Answer Nugget berukuran 30–80 kata tepat di bawah sub-heading.'
      },
      {
        id: 's4-readability',
        category: 'Struktur & Ekstraksi RAG AI (35 Poin)',
        max_points: 5,
        label: 'Keterbacaan Kalimat Luwes (Fluency)',
        rule: 'Rata-rata panjang kalimat harus <= 25 kata per kalimat agar lugas dan mudah diekstrak model bahasa (LLM).'
      },
      {
        id: 'u1',
        category: 'Nilai Asli Manusia & Keterhubungan (30 Poin)',
        max_points: 15,
        label: 'Sudut Pandang Orisinal (Information Gain)',
        rule: 'Berikan analisis praktis, studi kasus nyata di sekolah/kelas, atau kerangka kerja unik (set parameter has_original_angle = true jika terpenuhi).'
      },
      {
        id: 'u2',
        category: 'Nilai Asli Manusia & Keterhubungan (30 Poin)',
        max_points: 10,
        label: 'Pembahasan Menyeluruh & Tuntas (One-Stop Answer)',
        rule: 'Bahas topik secara tuntas dari definisi, regulasi, langkah teknis, hingga solusi kendala (set parameter is_comprehensive = true jika terpenuhi).'
      },
      {
        id: 'l1',
        category: 'Nilai Asli Manusia & Keterhubungan (30 Poin)',
        max_points: 5,
        label: 'Tautan Internal Ekosistem Relevan (Topic Cluster)',
        rule: 'Sematkan minimal 2 tautan internal ke halaman/artikel relevan di asisten-guru.id.'
      }
    ]
  };
}

/**
 * Panduan Lengkap SOP Penulis Redaksi Asisten Guru ("Klub 85+")
 */
export function getWriterSopDocument(targetWords: number = DEFAULT_TARGET_MIN_WORDS) {
  return {
    title: 'Standar Operasional Penulis (SOP) Asisten Guru — Klub 85+',
    version: SEO_GEO_ENGINE_VERSION,
    core_principles: [
      {
        pillar: '1. Otoritas Berbasis Bukti',
        instruction:
          'Hindari opini kosong atau klaim kabur seperti "banyak guru". Setiap klaim wajib didukung angka riil (persentase, anggaran Rp, kuota peserta) dan merujuk ke regulasi resmi (.go.id / Permendikbud / jurnal).'
      },
      {
        pillar: '2. Answer Nugget Ramah AI (Inverted Pyramid)',
        instruction:
          'Jawab pertanyaan utama pembaca secara lugas di 1 paragraf awal (30–80 kata) tepat setelah sub-heading (H2/H3) sebelum masuk ke uraian rincian. Jangan membuka sub-bab dengan basa-basi.'
      },
      {
        pillar: '3. Information Gain & Struktur Tabular',
        instruction:
          'Sajikan pengalaman lapangan nyata di sekolah Indonesia serta rangkum perbandingan/syarat/jadwal ke dalam elemen <table> HTML yang rapi.'
      }
    ],
    html_formatting_rules: [
      'Gunakan HTML bersih yang didukung editor: <p>, <h2>, <h3>, <ul>, <ol>, <li>, <table>, <thead>, <tbody>, <tr>, <th>, <td>, <blockquote>, <strong>, <em>, <a href="...">, <figure>, <img src="..." alt="...">, <figcaption>.',
      `Kata kunci turunan (secondary_keywords) DIBATASI MAKSIMAL ${MAX_SECONDARY_KEYWORDS} kata kunci (ideal 3–${MAX_SECONDARY_KEYWORDS}) agar fokus topik tetap tajam.`,
      `Tautan eksternal pada badan teks artikel DIBATASI MAKSIMAL ${MAX_EXTERNAL_BODY_LINKS} tautan (pilih 1–${MAX_EXTERNAL_BODY_LINKS} rujukan paling otoritatif seperti .go.id, .ac.id, atau jurnal resmi) demi menjaga kredibilitas dan orisinalitas artikel. Pengecualian: tautan kredit/lisensi gambar di dalam <figcaption> TIDAK dihitung dalam batas maksimal ${MAX_EXTERNAL_BODY_LINKS} tautan eksternal.`,
      'KHUSUS PENYEMATAN GAMBAR VIA HTML DI MCP: Selain upload_article_media, AI diizinkan menyematkan gambar ilustrasi melalui tag HTML <img src="https://...">, DENGAN SYARAT WAJIB: (1) URL gambar harus benar-benar nyata, publik, aktif, dan dapat dimuat (format JPG/PNG/WEBP/GIF/AVIF — DILARANG KERAS mengarang/membuat tautan gambar fiktif karena server memverifikasi URL secara langsung), (2) wajib memiliki atribut alt yang deskriptif, dan (3) WAJIB dibungkus <figure> serta <figcaption> yang mencantumkan deskripsi gambar beserta sumber dan lisensi/izin penggunaan secara eksplisit.',
      'DILARANG menyematkan gambar Base64 (data:image/...) di dalam konten HTML. Gunakan upload_article_media atau URL HTTPS gambar yang terverifikasi aktif.',
      'DILARANG menggunakan tag <script>, <style>, atau event handler inline.'
    ],
    ethics_and_restrictions: [
      'Konten wajib orisinal, akurat, dan tidak melanggar hak cipta pihak ketiga.',
      'Setiap gambar eksternal yang disematkan melalui HTML wajib berasal dari sumber legal/terbuka dan wajib mencantumkan sumber serta lisensi/izin penggunaan di dalam deskripsi gambar (<figcaption>).',
      'Dilarang keras menyisipkan tautan eksternal berlebihan (> 2 tautan di luar lisensi gambar) maupun tautan gambar fiktif/rusak.',
      'Dilarang keras memuat unsur SARA, ujaran kebencian, pornografi, kekerasan, hoaks kurikulum, atau promosi judi/komersial ilegal.',
      'Seluruh naskah yang diunggah melalui MCP selalu disimpan sebagai "draft" dan wajib melalui proses kurasi Editor manusia sebelum terbit.'
    ],
    examples_good_vs_bad: [
      {
        aspect: 'Sub-heading & Paragraf Pembuka (Answer Nugget)',
        bad_example:
          '<h2>Informasi Tambahan</h2><p>Pada kesempatan kali ini kita akan membahas mengenai seluk beluk program sertifikasi yang tentunya sangat penting bagi bapak ibu guru di mana pun berada...</p>',
        good_example:
          '<h2>Bagaimana Syarat Mengikuti PPG Guru Tertentu 2026?</h2><p><strong>Syarat utama mengikuti PPG Guru Tertentu 2026 meliputi:</strong> terdaftar aktif di Dapodik minimal 3 tahun, memiliki kualifikasi akademik S1/D4 linier, dan telah lulus seleksi administrasi resmi Kemendikbudristek.</p>'
      },
      {
        aspect: 'Penyajian Fakta & Statistik (K1)',
        bad_example:
          'Banyak guru di Indonesia yang belum sertifikasi pada tahun 2024 lalu karena prosesnya sulit.',
        good_example:
          'Berdasarkan data Ditjen GTK, sebanyak 42% (sekitar 600.000 guru) dari total 1,4 juta pendidik belum memiliki sertifikat pendidik, dengan alokasi kuota PPG tahun ini mencapai 120.000 peserta.'
      },
      {
        aspect: 'Penyematan Gambar Eksternal via HTML & Lisensi (<figure>/<figcaption>)',
        bad_example:
          '<img src="https://contoh-fiktif.com/gambar-acak.jpg" />',
        good_example:
          '<figure><img src="https://upload.wikimedia.org/wikipedia/commons/thumb/..." alt="Suasana kegiatan belajar mengajar di ruang kelas sekolah dasar" /><figcaption>Ilustrasi interaksi guru dan siswa dalam pembelajaran kolaboratif di kelas. Sumber: <a href="https://commons.wikimedia.org/wiki/File:...">Wikimedia Commons / Nama Fotografer</a> (Lisensi: <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>).</figcaption></figure>'
      }
    ],
    checklist_schema: getSeoGeoChecklistSchema(targetWords)
  };
}

/**
 * Panduan Lengkap SOP Seller / Mitra Kreator Produk Digital Asisten Guru
 */
export function getSellerSopDocument(minProductPrice: number = 10000) {
  return {
    title: 'Standar Operasional Mitra Kreator (SOP Produk Digital) Asisten Guru',
    version: SEO_GEO_ENGINE_VERSION,
    pricing_policy: {
      free_allowed: true,
      min_paid_price_idr: minProductPrice,
      rule: `Harga produk dapat diatur Rp 0 (Gratis) atau minimal Rp ${minProductPrice.toLocaleString('id-ID')} untuk produk berbayar.`
    },
    visual_and_asset_standards: [
      'Gambar sampul (cover_image_key) WAJIB menggunakan rasio 4:3 dengan tata letak rapi, teks terbaca jelas, dan dilengkapi cover_image_alt yang deskriptif.',
      'Dapat menyertakan hingga 3 gambar detail pratinjau (detail_image_1_key s/d detail_image_3_key) untuk menampilkan cuplikan isi modul/perangkat ajar.',
      'Berkas utama produk (file_r2_key) WAJIB dikemas dalam format arsip .zip dan diunggah ke folder "products/" melalui tool upload_product_media.',
      'Di dalam arsip .zip produk, WAJIB menyertakan file README.txt / PANDUAN_PRODUK.txt berisi panduan penggunaan materi atau tautan template eksternal (Canva/Google Workspace) beserta garansi akses.'
    ],
    description_and_seo_standards: [
      'Judul produk (title) harus jelas menyebutkan jenis perangkat ajar, mata pelajaran/topik, dan jenjang kelas/fase kurikulum.',
      'Deskripsi produk (description) menggunakan HTML rapi yang menjelaskan: (1) Ringkasan Manfaat, (2) Rincian Isi Berkas/Halaman, (3) Sasaran Pengguna (Guru/Siswa/Jenjang), dan (4) Cara Penggunaan.',
      'Isi meta_title (maks 100 karakter) dan meta_description (maks 160 karakter) untuk optimasi halaman katalog toko.'
    ],
    curation_and_hki_rules: [
      'Seluruh produk yang diunggah melalui MCP dikunci pada status "draft" dan tidak langsung tayang ke publik.',
      'Produk yang diunggah wajib merupakan karya asli kreator, bebas dari pelanggaran Hak Kekayaan Intelektual (HKI), dan bukan hasil penjualan ulang tanpa izin.'
    ]
  };
}

/**
 * Kalkulasi SEO Analysis (100 Poin)
 */
export function calculateSEOAnalysis(
  title: string = '',
  content: string = '',
  focusKeyword: string = '',
  metaTitle: string = '',
  metaDescription: string = '',
  targetWords: number = DEFAULT_TARGET_MIN_WORDS,
  featuredImage?: string | null,
  featuredImageAlt?: string | null,
  secondaryKeywords: string[] = []
): SEOAnalysisResult {
  const cleanKeyword = (focusKeyword || '').trim().replace(/\s+/g, ' ').toLowerCase();
  const safeTitle = (title || '').toLowerCase();
  const safeContent = (content || '').slice(0, 100_000);
  const safeMetaDesc = (metaDescription || '').trim();

  const plainText = safeContent
    .replace(/<[^>]{0,1000}>?/gm, ' ')
    .replace(/&[a-z0-9#]+;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const textWords = plainText
    .replace(/[#*`_~>[\]()\-+!=]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  const wordCount = textWords.length;
  const readingTime = Math.max(1, Math.ceil(wordCount / 200));

  let keywordCount = 0;
  if (cleanKeyword && wordCount > 0) {
    const rawText = plainText.toLowerCase();
    const escaped = cleanKeyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`\\b${escaped}\\b`, 'gi');
    const matches = rawText.match(regex);
    keywordCount = matches ? matches.length : 0;
  }

  const keywordDensity = wordCount > 0 ? Number(((keywordCount / wordCount) * 100).toFixed(2)) : 0;

  const h2Matches = safeContent.match(/<h2[^>]{0,500}>[\s\S]*?<\/h2>/gi) || [];
  const h3Matches = safeContent.match(/<h3[^>]{0,500}>[\s\S]*?<\/h3>/gi) || [];
  const h2Count = h2Matches.length;
  const h3Count = h3Matches.length;

  const checks: CheckItemResult[] = [];
  let earnedPoints = 0;

  // 1. Kata Kunci Utama Ditentukan (10 Poin)
  if (cleanKeyword.length > 0) {
    checks.push({
      id: 'kw-defined',
      label: 'Kata Kunci Utama Ditentukan',
      status: 'good',
      detail: `Target: "${focusKeyword}"`,
      max_points: 10,
      earned_points: 10
    });
    earnedPoints += 10;
  } else {
    checks.push({
      id: 'kw-defined',
      label: 'Kata Kunci Utama Ditentukan',
      status: 'bad',
      detail: 'Tentukan kata kunci utama untuk memandu optimasi Google & intent pencarian.',
      max_points: 10,
      earned_points: 0
    });
  }

  // 2. Kata Kunci di Judul H1 & Panjang Judul SERP (10 Poin)
  const effectiveTitle = (metaTitle || title || '').trim();
  const effectiveTitleLen = effectiveTitle.length;
  const isTitleLenOptimal = effectiveTitleLen >= 30 && effectiveTitleLen <= 65;

  if (cleanKeyword && safeTitle.includes(cleanKeyword)) {
    const lenDetail = isTitleLenOptimal
      ? `(${effectiveTitleLen} karakter — ideal untuk Google SERP).`
      : effectiveTitleLen > 65
        ? `(${effectiveTitleLen} karakter — berisiko terpotong di hasil pencarian).`
        : `(${effectiveTitleLen} karakter — disarankan 35-65 karakter).`;
    checks.push({
      id: 'kw-title',
      label: 'Kata Kunci di Judul (H1)',
      status: 'good',
      detail: `Kata kunci utama terdapat dalam judul artikel ${lenDetail}`,
      max_points: 10,
      earned_points: 10
    });
    earnedPoints += 10;
  } else {
    checks.push({
      id: 'kw-title',
      label: 'Kata Kunci di Judul (H1)',
      status: cleanKeyword ? 'bad' : 'warning',
      detail: 'Sertakan kata kunci utama dalam judul H1 artikel Anda.',
      max_points: 10,
      earned_points: 0
    });
  }

  // 3. Kata Kunci di Paragraf Pembuka (10 Poin)
  const first100Words = textWords.slice(0, 100).join(' ').toLowerCase();
  if (cleanKeyword && first100Words.includes(cleanKeyword)) {
    checks.push({
      id: 'kw-intro',
      label: 'Kata Kunci di Paragraf Pembuka',
      status: 'good',
      detail: 'Kata kunci ditemukan di 100 kata pertama artikel. Search intent langsung terbaca.',
      max_points: 10,
      earned_points: 10
    });
    earnedPoints += 10;
  } else if (cleanKeyword && keywordCount > 0) {
    checks.push({
      id: 'kw-intro',
      label: 'Sebaran Kata Kunci di Pembuka',
      status: 'warning',
      detail: 'Kata kunci sudah ada di badan artikel namun belum di 100 kata pertama. Letakkan kata kunci utama di paragraf pembuka.',
      max_points: 10,
      earned_points: 5
    });
    earnedPoints += 5;
  } else {
    checks.push({
      id: 'kw-intro',
      label: 'Kata Kunci di Paragraf Pembuka',
      status: cleanKeyword ? 'bad' : 'warning',
      detail: 'Sebaiknya munculkan kata kunci utama di 100 kata pertama untuk memperjelas maksud pencarian.',
      max_points: 10,
      earned_points: 0
    });
  }

  // 4. Kata Kunci di Sub-heading H2 (10 Poin)
  let kwInH2 = false;
  if (cleanKeyword && h2Matches.length > 0) {
    kwInH2 = h2Matches.some((h2) => h2.toLowerCase().includes(cleanKeyword));
  }
  if (kwInH2) {
    checks.push({
      id: 'kw-h2',
      label: 'Kata Kunci di Sub-heading (H2)',
      status: 'good',
      detail: 'Kata kunci utama ditemukan pada setidaknya satu sub-heading H2.',
      max_points: 10,
      earned_points: 10
    });
    earnedPoints += 10;
  } else {
    const partial = h2Count >= 2 ? 4 : 0;
    checks.push({
      id: 'kw-h2',
      label: 'Kata Kunci di Sub-heading (H2)',
      status: 'warning',
      detail: 'Gunakan kata kunci utama pada setidaknya satu judul bagian (<h2>).',
      max_points: 10,
      earned_points: partial
    });
    earnedPoints += partial;
  }

  // 5. Distribusi Alami & Anti-Keyword Stuffing (10 Poin)
  if (!cleanKeyword) {
    checks.push({
      id: 'kw-density',
      label: 'Sebaran Kata Kunci',
      status: 'warning',
      detail: 'Belum ada kata kunci utama.',
      max_points: 10,
      earned_points: 0
    });
  } else if (keywordDensity > 2.5) {
    checks.push({
      id: 'kw-density',
      label: 'Peringatan: Risiko Keyword Stuffing',
      status: 'bad',
      detail: `Densitas ${keywordDensity}% (${keywordCount}x muncul). Kurangi pengulangan kata kunci agar tidak terkena penalti spam (maksimal 2.5%).`,
      max_points: 10,
      earned_points: 0
    });
  } else if (keywordCount >= 2 && keywordDensity <= 2.5) {
    checks.push({
      id: 'kw-density',
      label: 'Distribusi Kata Kunci Natural',
      status: 'good',
      detail: `Muncul ${keywordCount}x (${keywordDensity}%) — Alami, terbaca luwes, dan aman dari over-optimasi.`,
      max_points: 10,
      earned_points: 10
    });
    earnedPoints += 10;
  } else if (keywordCount === 1) {
    checks.push({
      id: 'kw-density',
      label: 'Sebaran Kata Kunci Minimal',
      status: 'warning',
      detail: `Kata kunci baru muncul 1x (${keywordDensity}%). Disarankan muncul minimal 2 kali secara kontekstual di badan artikel.`,
      max_points: 10,
      earned_points: 6
    });
    earnedPoints += 6;
  } else {
    checks.push({
      id: 'kw-density',
      label: 'Kata Kunci Belum Ada di Konten',
      status: 'bad',
      detail: 'Kata kunci utama belum muncul di dalam isi artikel.',
      max_points: 10,
      earned_points: 0
    });
  }

  // 6. LSI / Secondary Keywords Semantik (10 Poin — Maksimal 5 Kata Kunci)
  if (secondaryKeywords && secondaryKeywords.length > MAX_SECONDARY_KEYWORDS) {
    checks.push({
      id: 'kw-lsi',
      label: `Terlalu Banyak Secondary Keywords (${secondaryKeywords.length}/${MAX_SECONDARY_KEYWORDS})`,
      status: 'bad',
      detail: `Anda memasukkan ${secondaryKeywords.length} secondary_keywords. Batas maksimal adalah ${MAX_SECONDARY_KEYWORDS} kata kunci turunan agar fokus semantik artikel tetap tajam dan bebas spam.`,
      max_points: 10,
      earned_points: 0
    });
  } else if (secondaryKeywords && secondaryKeywords.length > 0) {
    let foundLsiCount = 0;
    const rawText = plainText.toLowerCase();
    secondaryKeywords.forEach((lsi) => {
      const cleanLsi = (lsi || '').trim().toLowerCase();
      if (cleanLsi) {
        const escaped = cleanLsi.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const regex = new RegExp(`\\b${escaped}\\b`, 'gi');
        if (regex.test(rawText)) {
          foundLsiCount++;
        }
      }
    });

    const lsiPercentage = (foundLsiCount / secondaryKeywords.length) * 100;
    if (lsiPercentage === 100) {
      checks.push({
        id: 'kw-lsi',
        label: 'Optimasi LSI (Kata Kunci Turunan)',
        status: 'good',
        detail: `Sempurna! Semua ${foundLsiCount} dari ${secondaryKeywords.length} LSI keyword ditemukan dalam artikel.`,
        max_points: 10,
        earned_points: 10
      });
      earnedPoints += 10;
    } else if (lsiPercentage >= 50) {
      checks.push({
        id: 'kw-lsi',
        label: 'LSI Keyword Cukup Memadai',
        status: 'good',
        detail: `${foundLsiCount} dari ${secondaryKeywords.length} LSI keyword ditemukan dalam konten.`,
        max_points: 10,
        earned_points: 8
      });
      earnedPoints += 8;
    } else if (foundLsiCount > 0) {
      checks.push({
        id: 'kw-lsi',
        label: 'Kurang Menggunakan LSI Keyword',
        status: 'warning',
        detail: `Hanya ${foundLsiCount} dari ${secondaryKeywords.length} LSI digunakan. Selipkan sisanya secara natural.`,
        max_points: 10,
        earned_points: 5
      });
      earnedPoints += 5;
    } else {
      checks.push({
        id: 'kw-lsi',
        label: 'LSI Keyword Belum Muncul',
        status: 'bad',
        detail: 'LSI keyword telah ditambahkan, namun belum ada yang masuk ke dalam artikel.',
        max_points: 10,
        earned_points: 0
      });
    }
  } else {
    checks.push({
      id: 'kw-lsi',
      label: 'Belum Ada LSI Keyword',
      status: 'warning',
      detail: 'Tambahkan beberapa secondary_keywords (kata kunci turunan/sinonim) dan gunakan di dalam teks untuk memperkaya relevansi topik.',
      max_points: 10,
      earned_points: 0
    });
  }

  // 7. Struktur Heading H2 & H3 (10 Poin)
  if (h2Count >= 2) {
    checks.push({
      id: 'headings-ok',
      label: 'Struktur Sub-heading (H2/H3)',
      status: 'good',
      detail: `Memiliki ${h2Count} H2 dan ${h3Count} H3. Struktur hierarki konten baik.`,
      max_points: 10,
      earned_points: 10
    });
    earnedPoints += 10;
  } else if (h2Count === 1) {
    checks.push({
      id: 'headings-ok',
      label: 'Struktur Sub-heading Terbatas',
      status: 'warning',
      detail: 'Hanya ada 1 H2. Disarankan menambah setidaknya 2 H2 untuk memecah sub-topik.',
      max_points: 10,
      earned_points: 5
    });
    earnedPoints += 5;
  } else {
    checks.push({
      id: 'headings-ok',
      label: 'Belum Ada Sub-heading H2',
      status: 'bad',
      detail: 'Gunakan format Heading 2 (<h2>) untuk memudahkan navigasi pembaca dan Google.',
      max_points: 10,
      earned_points: 0
    });
  }

  // 8. Tautan Internal (Internal Links) (10 Poin — Tanpa skema www, sesuai domain resmi asisten-guru.id)
  const internalLinksRegex = /<a\s+(?:[^>]{0,500}?\s+)?href=(["'])(?:\/(?!\/)|https?:\/\/(?:asisten-guru\.id|seo\.asisten-guru\.id|mitra\.asisten-guru\.id)(?:\/|(?=\1)))[^"']{0,1000}\1/gi;
  const internalLinksMatch = safeContent.match(internalLinksRegex) || [];
  const internalLinksCount = internalLinksMatch.length;
  if (internalLinksCount >= 2) {
    checks.push({
      id: 'internal-links',
      label: 'Tautan Internal (Internal Link)',
      status: 'good',
      detail: `Ditemukan ${internalLinksCount} tautan internal ke artikel/halaman lain. Sinyal SEO internal kuat.`,
      max_points: 10,
      earned_points: 10
    });
    earnedPoints += 10;
  } else if (internalLinksCount === 1) {
    checks.push({
      id: 'internal-links',
      label: 'Tautan Internal Masih Sedikit',
      status: 'warning',
      detail: 'Baru 1 tautan internal. Disarankan minimal 2 tautan internal ke asisten-guru.id untuk mendistribusikan link equity.',
      max_points: 10,
      earned_points: 6
    });
    earnedPoints += 6;
  } else {
    checks.push({
      id: 'internal-links',
      label: 'Belum Ada Tautan Internal',
      status: 'bad',
      detail: 'Tambahkan minimal 2 tautan internal (<a href="https://asisten-guru.id/...">) ke artikel atau layanan terkait.',
      max_points: 10,
      earned_points: 0
    });
  }

  // 9. Media & Alt Text Komprehensif (10 Poin)
  const contentImages = safeContent.match(/<img[^>]{0,1000}>/gi) || [];
  let allContentImagesHaveAlt = true;
  let missingAltCount = 0;
  contentImages.forEach((imgTag) => {
    const hasAlt = /alt=(["'])(?!\s*\1)[^"']+\1/i.test(imgTag);
    if (!hasAlt) {
      allContentImagesHaveAlt = false;
      missingAltCount++;
    }
  });

  if (featuredImage && (!featuredImageAlt || featuredImageAlt.trim() === '')) {
    checks.push({
      id: 'images-alt',
      label: 'Alt Text Gambar Sampul Belum Diisi',
      status: 'warning',
      detail: 'Gambar sampul terpasang namun belum memiliki featured_image_alt untuk optimasi Google Images.',
      max_points: 10,
      earned_points: 4
    });
    earnedPoints += 4;
  } else if (featuredImage && !allContentImagesHaveAlt) {
    checks.push({
      id: 'images-alt',
      label: 'Gambar Konten Tanpa Alt Text',
      status: 'warning',
      detail: `Ada ${missingAltCount} gambar di dalam konten yang belum memiliki atribut alt.`,
      max_points: 10,
      earned_points: 6
    });
    earnedPoints += 6;
  } else if (featuredImage && featuredImageAlt) {
    checks.push({
      id: 'images-alt',
      label: 'Gambar & Alt Text Lengkap',
      status: 'good',
      detail: `Gambar sampul & ${contentImages.length} gambar konten telah dilengkapi Alt Text yang baik.`,
      max_points: 10,
      earned_points: 10
    });
    earnedPoints += 10;
  } else {
    checks.push({
      id: 'images-alt',
      label: 'Belum Ada Gambar Sampul',
      status: 'warning',
      detail: 'Tambahkan featured_image & featured_image_alt untuk meningkatkan CTR dan sinyal visual Google.',
      max_points: 10,
      earned_points: 0
    });
  }

  // 10. Meta Description (10 Poin)
  const metaDescLen = safeMetaDesc.length;
  if (metaDescLen >= 110 && metaDescLen <= 160) {
    checks.push({
      id: 'meta-desc',
      label: 'Panjang Meta Description Optimal',
      status: 'good',
      detail: `${metaDescLen}/160 karakter — Sempurna untuk snippet Google SERP.`,
      max_points: 10,
      earned_points: 10
    });
    earnedPoints += 10;
  } else if (metaDescLen > 0 && metaDescLen < 110) {
    checks.push({
      id: 'meta-desc',
      label: 'Meta Description Terlalu Pendek',
      status: 'warning',
      detail: `${metaDescLen} karakter (Ideal: 110-160 karakter).`,
      max_points: 10,
      earned_points: 5
    });
    earnedPoints += 5;
  } else if (metaDescLen > 160) {
    checks.push({
      id: 'meta-desc',
      label: 'Meta Description Terpotong',
      status: 'warning',
      detail: `${metaDescLen} karakter. Teks melebihi 160 karakter dan akan terpotong di hasil pencarian Google.`,
      max_points: 10,
      earned_points: 5
    });
    earnedPoints += 5;
  } else {
    checks.push({
      id: 'meta-desc',
      label: 'Meta Description Kosong',
      status: 'bad',
      detail: 'Isi ringkasan meta_description (110-160 karakter) untuk meningkatkan Click-Through Rate (CTR).',
      max_points: 10,
      earned_points: 0
    });
  }

  // 11. Panjang & Kedalaman Konten (10 Poin)
  if (wordCount >= targetWords) {
    checks.push({
      id: 'word-count',
      label: 'Panjang Konten Memenuhi Target',
      status: 'good',
      detail: `${wordCount.toLocaleString('id-ID')} kata (Target: ${targetWords.toLocaleString('id-ID')} kata).`,
      max_points: 10,
      earned_points: 10
    });
    earnedPoints += 10;
  } else if (wordCount >= Math.floor(targetWords * 0.6)) {
    checks.push({
      id: 'word-count',
      label: 'Panjang Konten Cukup',
      status: 'warning',
      detail: `${wordCount} kata. Tambah kedalaman pembahasan untuk mencapai target ${targetWords} kata.`,
      max_points: 10,
      earned_points: 6
    });
    earnedPoints += 6;
  } else {
    checks.push({
      id: 'word-count',
      label: 'Konten Terlalu Singkat (Thin Content)',
      status: 'bad',
      detail: `Baru ${wordCount} kata. Target minimal artikel berkualitas adalah ${targetWords} kata.`,
      max_points: 10,
      earned_points: 2
    });
    earnedPoints += 2;
  }

  const score = Math.round(Math.min(100, Math.max(0, earnedPoints)));

  return {
    score,
    keywordDensity,
    keywordCount,
    wordCount,
    readingTime,
    h2Count,
    h3Count,
    internalLinksCount,
    checks
  };
}

/**
 * Kalkulasi GEO Analysis (Generative Engine Optimization — 100 Poin)
 */
export function calculateGEOAnalysis(
  content: string = '',
  internalLinksCount: number = 0,
  _hasImage: boolean = false,
  _hasImageAlt: boolean = false,
  hasOriginalAngle: boolean = false,
  isComprehensive: boolean = false
): GEOAnalysisResult {
  let score = 0;
  const checks: CheckItemResult[] = [];

  const safeContent = (content || '').slice(0, 100_000);
  const cleanText = safeContent
    .replace(/<[^>]{0,1000}>?/gm, ' ')
    .replace(/&[a-z0-9#]+;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const words = cleanText.split(/\s+/).filter(Boolean);
  const wordCount = words.length;

  // K1: Data Statistik & Angka Terukur (15 Poin)
  const measurableStatsRegex =
    /\b(?:(?:\d+(?:[,.]\d+)?\s*(?:%|persen|kali|x\s*lipat|poin|skor))|(?:(?:rp\.?|idr)\s*\d+(?:[.,]\d+)*(?:\s*(?:ribu|juta|miliar|triliun|jt|rb))?)|(?:\d+(?:[.,]\d+)*\s*(?:rupiah|ribu|juta|miliar|triliun))|(?:\d+(?:[.,]\d+)?\s*(?:orang|sekolah|siswa|guru|peserta|responden|dokumen|kasus|artikel|kuota|derajat))|(?:rasio\s*\d+\s*:\s*\d+))\b/gi;
  const statsMatches = cleanText.match(measurableStatsRegex) || [];
  const statsCount = statsMatches.length;

  if (statsCount >= 2) {
    score += 15;
    checks.push({
      id: 'k1',
      label: 'Statistik & Data Terukur Berkonteks',
      status: 'good',
      detail: `Ditemukan ${statsCount} data terukur (${statsMatches.slice(0, 3).join(', ')}${statsCount > 3 ? ', ...' : ''}). Mesin AI memprioritaskan rujukan berbasis data faktual.`,
      max_points: 15,
      earned_points: 15
    });
  } else if (statsCount === 1) {
    score += 8;
    checks.push({
      id: 'k1',
      label: 'Statistik Terukur Masih Minim',
      status: 'warning',
      detail: `Baru ditemukan 1 data kuantitatif (${statsMatches[0]}). Tambahkan minimal 1 data statistik/persentase lagi untuk memperkuat otoritas rujukan.`,
      max_points: 15,
      earned_points: 8
    });
  } else {
    checks.push({
      id: 'k1',
      label: 'Belum Ada Data Statistik Terukur',
      status: 'bad',
      detail: 'Sertakan minimal 2 data terukur nyata (persentase %, nominal biaya Rp, jumlah guru/siswa/peserta, atau rasio) agar model AI menjadikannya rujukan primer.',
      max_points: 15,
      earned_points: 0
    });
  }

  // K2: Sumber Eksternal Otoritatif Dikutip (10 Poin — Maksimal 2 Tautan di Luar Lisensi Gambar)
  const externalLinkInfo = analyzeExternalBodyLinks(safeContent);
  const externalLinksCount = externalLinkInfo.count;
  const hasAuthoritativeSource = externalLinkInfo.hasAuthoritativeSource;

  if (externalLinksCount > MAX_EXTERNAL_BODY_LINKS) {
    checks.push({
      id: 'k2',
      label: `Terlalu Banyak Tautan Eksternal (${externalLinksCount}/${MAX_EXTERNAL_BODY_LINKS})`,
      status: 'bad',
      detail: `Ditemukan ${externalLinksCount} tautan eksternal pada badan teks (di luar tautan kredit/lisensi gambar di dalam <figcaption>). Batas maksimal adalah ${MAX_EXTERNAL_BODY_LINKS} tautan eksternal agar kredibilitas dan orisinalitas artikel tetap terjaga. Pangkas hingga maksimal ${MAX_EXTERNAL_BODY_LINKS} sumber paling otoritatif (.go.id / .ac.id / jurnal resmi).`,
      max_points: 10,
      earned_points: 0
    });
  } else if (externalLinksCount === MAX_EXTERNAL_BODY_LINKS && hasAuthoritativeSource) {
    score += 10;
    checks.push({
      id: 'k2',
      label: 'Sumber Eksternal Otoritatif Optimal (2/2)',
      status: 'good',
      detail: `Ditemukan ${externalLinksCount} tautan luar terverifikasi (termasuk domain resmi/ilmiah), tepat dalam batas maksimal ${MAX_EXTERNAL_BODY_LINKS} tautan. Sinyal sitasi kuat tanpa mengurangi orisinalitas.`,
      max_points: 10,
      earned_points: 10
    });
  } else if (externalLinksCount === MAX_EXTERNAL_BODY_LINKS) {
    score += 8;
    checks.push({
      id: 'k2',
      label: 'Tautan Eksternal Optimal (Perlu Sumber Primer)',
      status: 'good',
      detail: `Ditemukan ${externalLinksCount} tautan luar (sesuai batas maksimal ${MAX_EXTERNAL_BODY_LINKS}). Pertimbangkan mengganti salah satunya ke domain primer (.go.id, .ac.id, atau jurnal resmi) untuk skor kepercayaan maksimal.`,
      max_points: 10,
      earned_points: 8
    });
  } else if (externalLinksCount === 1 && hasAuthoritativeSource) {
    score += 8;
    checks.push({
      id: 'k2',
      label: 'Sumber Eksternal Otoritatif Tersedia (1/2)',
      status: 'good',
      detail: 'Ditemukan 1 tautan rujukan otoritatif. Anda dapat menambahkan maksimal 1 sumber primer lagi jika relevan (batas maksimal 2 tautan eksternal di luar kredit gambar).',
      max_points: 10,
      earned_points: 8
    });
  } else if (externalLinksCount === 1) {
    score += 5;
    checks.push({
      id: 'k2',
      label: 'Rujukan Eksternal Perlu Sumber Primer (1/2)',
      status: 'warning',
      detail: 'Ditemukan 1 tautan luar non-primer. Tambahkan maksimal 1 rujukan otoritatif lagi (.go.id / .ac.id / regulasi) tanpa melebihi batas maksimal 2 tautan eksternal.',
      max_points: 10,
      earned_points: 5
    });
  } else {
    checks.push({
      id: 'k2',
      label: 'Belum Ada Rujukan Eksternal',
      status: 'warning',
      detail: `Tautkan 1–${MAX_EXTERNAL_BODY_LINKS} sumber primer otoritatif (maksimal ${MAX_EXTERNAL_BODY_LINKS} tautan eksternal di luar lisensi gambar, misal situs regulasi .go.id atau riset .ac.id) agar domain Anda disitir saat AI merangkum fakta tersebut.`,
      max_points: 10,
      earned_points: 0
    });
  }

  // K3: Kutipan Langsung Pakar / Regulasi / Blockquote (10 Poin)
  const blockquoteRegex = /<blockquote[^>]{0,500}>([\s\S]*?)<\/blockquote>/gi;
  const blockquoteMatch = safeContent.match(blockquoteRegex);
  const quoteCount = blockquoteMatch ? blockquoteMatch.length : 0;
  if (quoteCount >= 1) {
    score += 10;
    checks.push({
      id: 'k3',
      label: 'Kutipan Langsung (Blockquote)',
      status: 'good',
      detail: `Ditemukan ${quoteCount} kutipan terformat. Format ini mempermudah model LLM mengidentifikasi dan mencuplik pernyataan ahli/pejabat.`,
      max_points: 10,
      earned_points: 10
    });
  } else {
    checks.push({
      id: 'k3',
      label: 'Belum Ada Kutipan Langsung',
      status: 'warning',
      detail: 'Gunakan elemen kutipan (<blockquote>) dari pakar, pejabat dinas, atau dokumen regulasi untuk mendongkrak sinyal E-E-A-T (+10 poin).',
      max_points: 10,
      earned_points: 0
    });
  }

  // S1: Sub-heading Pola Tanya-Jawab / FAQ (10 Poin)
  const questionHeadingRegex =
    /<h[23][^>]{0,500}>(?:[^<]{0,500}\?|(?:apa|bagaimana|mengapa|kapan|siapa|dimana|di\s*mana|berapa|kenapa|apakah)\b[^<]{0,500})<\/h[23]>/gi;
  const questionHeadingMatch = safeContent.match(questionHeadingRegex);
  const qHeadingCount = questionHeadingMatch ? questionHeadingMatch.length : 0;
  if (qHeadingCount >= 1) {
    score += 10;
    checks.push({
      id: 's1-qa',
      label: 'Sub-heading Pola Tanya-Jawab (Q&A)',
      status: 'good',
      detail: `Ditemukan ${qHeadingCount} sub-heading berpola pertanyaan. Sangat selaras dengan pola pencarian conversational Google AI Mode & Perplexity.`,
      max_points: 10,
      earned_points: 10
    });
  } else {
    checks.push({
      id: 's1-qa',
      label: 'Sub-heading Pola Tanya-Jawab Belum Ada',
      status: 'warning',
      detail: 'Buat setidaknya satu judul bagian (<h2>/<h3>) berbentuk pertanyaan langsung (misal: "Bagaimana cara...", "Apa syarat...") untuk memfasilitasi cuplikan AI (+10 poin).',
      max_points: 10,
      earned_points: 0
    });
  }

  // S2: Elemen Terstruktur (Tabel Komparasi / Lists) (10 Poin)
  const hasTable = /<table[^>]{0,500}>/i.test(safeContent);
  const hasList = /<(ul|ol)[^>]{0,500}>/i.test(safeContent);
  if (hasTable) {
    score += 10;
    checks.push({
      id: 's2-struct',
      label: 'Tabel Data Terstruktur Terpasang',
      status: 'good',
      detail: 'Memiliki elemen tabel (<table>). Format tabular adalah media paling disukai LLM untuk data perbandingan dan matriks informasi.',
      max_points: 10,
      earned_points: 10
    });
  } else if (hasList) {
    score += 8;
    checks.push({
      id: 's2-struct',
      label: 'Daftar Poin (List) Tersedia',
      status: 'good',
      detail: 'Ditemukan daftar poin terstruktur. Tambahkan tabel komparasi (<table>) jika artikel memuat data perbandingan untuk nilai sempurna (+2 poin lagi).',
      max_points: 10,
      earned_points: 8
    });
  } else {
    checks.push({
      id: 's2-struct',
      label: 'Belum Ada Tabel atau List Terstruktur',
      status: 'bad',
      detail: 'Gunakan tabel data (<table>) atau daftar poin terstruktur (<ul>/<ol>) agar mesin RAG mudah mengekstrak kesimpulan cepat.',
      max_points: 10,
      earned_points: 0
    });
  }

  // S3: Direct Answer Nugget & Bebas Dinding Teks (10 Poin)
  const pMatches = safeContent.match(/<p[^>]{0,500}>([\s\S]*?)<\/p>/gi) || [];
  let hasWallOfText = false;
  let hasAnswerNugget = false;
  let maxWordsInP = 0;

  pMatches.forEach((pTag) => {
    const pText = pTag.replace(/<[^>]{0,1000}>?/gm, ' ').trim();
    const count = pText.split(/\s+/).filter(Boolean).length;
    if (count > maxWordsInP) maxWordsInP = count;
    if (count > 100) hasWallOfText = true;
    if (count >= 30 && count <= 80) hasAnswerNugget = true;
  });

  if (wordCount >= 100 && !hasWallOfText && hasAnswerNugget) {
    score += 10;
    checks.push({
      id: 's3-chunking',
      label: 'Answer Nugget & Bebas Dinding Teks',
      status: 'good',
      detail: `Struktur paragraf optimal (maks: ${maxWordsInP} kata) dan memuat paragraf ringkas (30-80 kata) yang ideal diekstrak AI Overviews.`,
      max_points: 10,
      earned_points: 10
    });
  } else if (wordCount >= 100 && !hasWallOfText) {
    score += 8;
    checks.push({
      id: 's3-chunking',
      label: 'Bebas Dinding Teks',
      status: 'good',
      detail: `Paragraf terdistribusi baik (terpanjang: ${maxWordsInP} kata, aman < 100 kata). Tambahkan paragraf ringkas 30-80 kata untuk poin penuh.`,
      max_points: 10,
      earned_points: 8
    });
  } else if (hasWallOfText) {
    score += 4;
    checks.push({
      id: 's3-chunking',
      label: 'Peringatan: Dinding Teks Terdeteksi',
      status: 'warning',
      detail: `Ada paragraf dengan ${maxWordsInP} kata (> 100 kata). Pecah menjadi paragraf yang lebih pendek (30-80 kata) agar ekstraksi AI tidak terputus.`,
      max_points: 10,
      earned_points: 4
    });
  } else {
    checks.push({
      id: 's3-chunking',
      label: 'Paragraf Terlalu Sedikit',
      status: 'warning',
      detail: 'Konten masih terlalu singkat atau belum memiliki elemen paragraf <p> yang memadai.',
      max_points: 10,
      earned_points: 0
    });
  }

  // S4: Keterbacaan Kalimat Luwes / Fluency (5 Poin)
  const sentences = cleanText.split(/[.!?]+/).filter((s) => s.trim().length > 0);
  const avgSentenceLength = sentences.length > 0 ? wordCount / sentences.length : 0;
  if (avgSentenceLength > 0 && avgSentenceLength <= 25) {
    score += 5;
    checks.push({
      id: 's4-readability',
      label: 'Keterbacaan Kalimat Luwes (Fluency)',
      status: 'good',
      detail: `Rata-rata ${Math.round(avgSentenceLength)} kata per kalimat (ideal <= 25). Kalimat lugas sangat diprioritaskan oleh model bahasa.`,
      max_points: 5,
      earned_points: 5
    });
  } else if (avgSentenceLength > 25) {
    score += 2;
    checks.push({
      id: 's4-readability',
      label: 'Kalimat Cenderung Terlalu Panjang',
      status: 'warning',
      detail: `Rata-rata ${Math.round(avgSentenceLength)} kata per kalimat (> 25 kata). Persingkat kalimat agar alur informasi lebih jernih.`,
      max_points: 5,
      earned_points: 2
    });
  } else {
    checks.push({
      id: 's4-readability',
      label: 'Keterbacaan Belum Terukur',
      status: 'warning',
      detail: 'Tuliskan minimal 1 kalimat lengkap untuk mengukur tingkat keterbacaan artikel.',
      max_points: 5,
      earned_points: 0
    });
  }

  // U1: Sudut Pandang Orisinal / Firsthand Experience (15 Poin)
  if (hasOriginalAngle) {
    score += 15;
    checks.push({
      id: 'u1',
      label: 'Sudut Pandang Orisinal (Information Gain)',
      status: 'good',
      detail: 'Dikonfirmasi memuat pengalaman langsung/analisis lapangan yang tidak ditemukan di konten generik pesaing.',
      max_points: 15,
      earned_points: 15
    });
  } else {
    checks.push({
      id: 'u1',
      label: 'Perlu Konfirmasi Sudut Pandang Orisinal',
      status: 'warning',
      detail: 'Sertakan studi kasus/pengalaman nyata dan aktifkan has_original_angle = true jika artikel memberikan analisis orisinal (+15 poin).',
      max_points: 15,
      earned_points: 0
    });
  }

  // U2: Pembahasan Tuntas / One-Stop Answer (10 Poin)
  if (isComprehensive) {
    score += 10;
    checks.push({
      id: 'u2',
      label: 'Pembahasan Menyeluruh & Tuntas',
      status: 'good',
      detail: 'Dikonfirmasi menjawab search intent secara menyeluruh tanpa memecah jadi konten tipis (anti-scaled thin content).',
      max_points: 10,
      earned_points: 10
    });
  } else {
    checks.push({
      id: 'u2',
      label: 'Perlu Konfirmasi Pembahasan Tuntas',
      status: 'warning',
      detail: 'Pastikan artikel membahas topik dari hulu ke hilir secara tuntas dan aktifkan is_comprehensive = true (+10 poin).',
      max_points: 10,
      earned_points: 0
    });
  }

  // L1: Tautan Internal Ekosistem Relevan (5 Poin)
  if (internalLinksCount >= 2) {
    score += 5;
    checks.push({
      id: 'l1',
      label: 'Tautan Internal Topik Terhubung',
      status: 'good',
      detail: `Ditemukan ${internalLinksCount} tautan ke materi terkait di asisten-guru.id. Membantu AI memahami entitas pengetahuan (Topic Cluster).`,
      max_points: 5,
      earned_points: 5
    });
  } else if (internalLinksCount === 1) {
    score += 2;
    checks.push({
      id: 'l1',
      label: 'Tautan Internal Masih Sedikit',
      status: 'warning',
      detail: 'Baru 1 tautan internal. Tambahkan setidaknya 1 tautan internal lagi ke artikel rujukan pendukung di asisten-guru.id.',
      max_points: 5,
      earned_points: 2
    });
  } else {
    checks.push({
      id: 'l1',
      label: 'Belum Ada Tautan Internal',
      status: 'warning',
      detail: 'Hubungkan artikel ini dengan minimal 2 materi lain di ekosistem asisten-guru.id untuk memperkuat grafik pengetahuan (+5 poin).',
      max_points: 5,
      earned_points: 0
    });
  }

  return {
    score: Math.min(100, Math.max(0, score)),
    checks
  };
}

/**
 * Fungsi Gabungan Analisis SEO & GEO untuk AI Agent dan Backend
 */
export function analyzeArticleSeoGeo(params: {
  title?: string;
  content?: string;
  focus_keyword?: string;
  meta_title?: string;
  meta_description?: string;
  target_words?: number;
  featured_image?: string | null;
  featured_image_alt?: string | null;
  secondary_keywords?: string[];
  has_original_angle?: boolean;
  is_comprehensive?: boolean;
}): CombinedSeoGeoReport {
  const targetWords = params.target_words || DEFAULT_TARGET_MIN_WORDS;
  const seo = calculateSEOAnalysis(
    params.title || '',
    params.content || '',
    params.focus_keyword || '',
    params.meta_title || '',
    params.meta_description || '',
    targetWords,
    params.featured_image,
    params.featured_image_alt,
    params.secondary_keywords || []
  );

  const geo = calculateGEOAnalysis(
    params.content || '',
    seo.internalLinksCount,
    !!params.featured_image,
    !!params.featured_image_alt,
    !!params.has_original_angle,
    !!params.is_comprehensive
  );

  const isClub85 = seo.score >= CLUB_85_THRESHOLD && geo.score >= CLUB_85_THRESHOLD;

  const recommendations: string[] = [];
  for (const c of seo.checks) {
    if (c.status !== 'good') {
      recommendations.push(`[SEO - ${c.label}] ${c.detail}`);
    }
  }
  for (const c of geo.checks) {
    if (c.status !== 'good') {
      recommendations.push(`[GEO - ${c.label}] ${c.detail}`);
    }
  }

  const summaryVerdict = isClub85
    ? `LULUS STANDAR KLUB 85+ (SEO: ${seo.score}/100, GEO: ${geo.score}/100). Naskah sangat optimal untuk diunggah sebagai draf.`
    : `BELUM MENCAPAI KLUB 85+ (SEO: ${seo.score}/100, GEO: ${geo.score}/100 — Target masing-masing >= ${CLUB_85_THRESHOLD}). Silakan perbaiki poin rekomendasi sebelum atau sesudah menyimpan draf.`;

  return {
    engine_version: SEO_GEO_ENGINE_VERSION,
    club_85_target: CLUB_85_THRESHOLD,
    is_club_85_achieved: isClub85,
    summary_verdict: summaryVerdict,
    seo,
    geo,
    actionable_recommendations: recommendations
  };
}
