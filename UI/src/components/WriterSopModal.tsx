import React, { useState } from 'react';
import { 
  BookOpen, CheckCircle2, XCircle, Sparkles, Award, 
  Lightbulb, ArrowRight, X, Layers, Target, HelpCircle, FileCheck
} from 'lucide-react';

interface WriterSopModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: 'overview' | 'geo' | 'seo' | 'examples';
}

export const WriterSopModal: React.FC<WriterSopModalProps> = ({
  isOpen,
  onClose,
  initialTab = 'overview'
}) => {
  const [activeTab, setActiveTab] = useState<'overview' | 'geo' | 'seo' | 'examples'>(initialTab);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 md:p-6 bg-slate-900/60 backdrop-blur-xs overflow-y-auto animate-in fade-in duration-200">
      <div className="relative w-full max-w-4xl bg-white rounded-2xl shadow-2xl border border-slate-100 flex flex-col max-h-[92vh] overflow-hidden my-auto">
        
        {/* Header Modal */}
        <div className="px-5 py-4 sm:px-6 sm:py-5 border-b border-slate-100 flex items-center justify-between bg-gradient-to-r from-teal-900 via-teal-800 to-slate-900 text-white shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-teal-500/20 border border-teal-400/30 flex items-center justify-center shrink-0">
              <Award className="w-5 h-5 text-teal-300" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-bold leading-tight">Standar Operasional Penulis (SOP)</h2>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-400 text-slate-950 uppercase tracking-wider">
                  Klub 85+
                </span>
              </div>
              <p className="text-xs text-teal-200/80 mt-0.5">
                Pedoman Menulis Artikel Otoritatif Tembus Google SERP & Sitasi AI (GEO 2026)
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            title="Tutup Panduan"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Navigation */}
        <div className="flex border-b border-slate-200 bg-slate-50/80 px-4 sm:px-6 overflow-x-auto gap-1 shrink-0">
          <button
            onClick={() => setActiveTab('overview')}
            className={`py-3 px-3.5 text-xs font-semibold border-b-2 transition-all whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'overview'
                ? 'border-teal-600 text-teal-800 bg-white rounded-t-lg shadow-2xs'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Target className="w-3.5 h-3.5" />
            <span>Target Klub 85+</span>
          </button>
          <button
            onClick={() => setActiveTab('geo')}
            className={`py-3 px-3.5 text-xs font-semibold border-b-2 transition-all whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'geo'
                ? 'border-teal-600 text-teal-800 bg-white rounded-t-lg shadow-2xs'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Pedoman GEO (RAG & AI)</span>
          </button>
          <button
            onClick={() => setActiveTab('seo')}
            className={`py-3 px-3.5 text-xs font-semibold border-b-2 transition-all whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'seo'
                ? 'border-teal-600 text-teal-800 bg-white rounded-t-lg shadow-2xs'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Pedoman SEO Modern</span>
          </button>
          <button
            onClick={() => setActiveTab('examples')}
            className={`py-3 px-3.5 text-xs font-semibold border-b-2 transition-all whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'examples'
                ? 'border-teal-600 text-teal-800 bg-white rounded-t-lg shadow-2xs'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Lightbulb className="w-3.5 h-3.5" />
            <span>Contoh: Benar vs Salah</span>
          </button>
        </div>

        {/* Modal Body (Scrollable) */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6 text-slate-700 text-sm leading-relaxed">
          
          {/* TAB 1: OVERVIEW & KLUB 85+ */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              <div className="bg-gradient-to-br from-teal-50 to-emerald-50/50 p-5 rounded-2xl border border-teal-100 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                <div className="space-y-1">
                  <span className="text-xs font-bold text-teal-700 uppercase tracking-wider flex items-center gap-1">
                    <Award className="w-4 h-4" /> Standar Mutu Redaksi Asisten Guru
                  </span>
                  <h3 className="text-lg font-extrabold text-slate-900">Apa itu "Klub 85+"?</h3>
                  <p className="text-xs text-slate-600 max-w-xl">
                    Klub 85+ adalah ambang batas mutu naskah di mana nilai <strong>SEO ≥ 85</strong> dan <strong>GEO ≥ 85</strong>. Naskah yang mencapai standar ini terbukti <strong>2x lebih cepat disetujui Editor</strong> dan memiliki probabilitas tertinggi dikutip oleh Google AI Overviews & Perplexity.
                  </p>
                </div>
                <div className="flex gap-2 self-stretch md:self-auto shrink-0 justify-center">
                  <div className="bg-white px-3.5 py-2.5 rounded-xl border border-teal-200 text-center shadow-2xs">
                    <p className="text-[10px] font-bold text-slate-400 uppercase">Target SEO</p>
                    <p className="text-xl font-black text-teal-800">≥ 85</p>
                  </div>
                  <div className="bg-white px-3.5 py-2.5 rounded-xl border border-teal-200 text-center shadow-2xs">
                    <p className="text-[10px] font-bold text-slate-400 uppercase">Target GEO</p>
                    <p className="text-xl font-black text-teal-800">≥ 85</p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs space-y-2">
                  <div className="w-8 h-8 rounded-lg bg-teal-100 text-teal-800 flex items-center justify-center font-bold text-sm">
                    1
                  </div>
                  <h4 className="text-sm font-bold text-slate-900">Otoritas Berbasis Bukti</h4>
                  <p className="text-xs text-slate-500">
                    Hindari opini kosong. Setiap klaim besar wajib didukung angka riil (persentase, anggaran, kuota) atau regulasi resmi.
                  </p>
                </div>
                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs space-y-2">
                  <div className="w-8 h-8 rounded-lg bg-teal-100 text-teal-800 flex items-center justify-center font-bold text-sm">
                    2
                  </div>
                  <h4 className="text-sm font-bold text-slate-900">Answer Nugget Ramah AI</h4>
                  <p className="text-xs text-slate-500">
                    Jawab pertanyaan pembaca secara lugas di 1-2 kalimat awal (30-80 kata) tepat setelah sub-heading sebelum masuk ke uraian panjang.
                  </p>
                </div>
                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs space-y-2">
                  <div className="w-8 h-8 rounded-lg bg-teal-100 text-teal-800 flex items-center justify-center font-bold text-sm">
                    3
                  </div>
                  <h4 className="text-sm font-bold text-slate-900">Information Gain (Unik)</h4>
                  <p className="text-xs text-slate-500">
                    Sajikan pengalaman lapangan atau perbandingan tabel mandiri yang tidak bisa disajikan oleh hasil pencarian generik.
                  </p>
                </div>
              </div>

              <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/50">
                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                  <FileCheck className="w-4 h-4 text-teal-600" />
                  Alur Pengajuan & Kurasi Naskah
                </h4>
                <ol className="text-xs text-slate-600 space-y-1.5 list-decimal list-inside">
                  <li>Tulis naskah di editor, perhatikan panduan live pada panel samping <strong>SEO & GEO</strong>.</li>
                  <li>Pastikan kedua skor menyentuh angka <strong>minimal 85</strong> (warna badge hijau/teal).</li>
                  <li>Centang evaluasi mandiri (Sudut Pandang Orisinal & Pembahasan Tuntas) jika artikel memenuhi syarat.</li>
                  <li>Klik <strong>"Ajukan untuk Dikurasi"</strong> agar masuk ke antrean peninjauan Editor Redaksi.</li>
                </ol>
              </div>
            </div>
          )}

          {/* TAB 2: PEDOMAN GEO */}
          {activeTab === 'geo' && (
            <div className="space-y-6">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-teal-600" />
                  Strategi Generative Engine Optimization (GEO)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Bagaimana menyusun artikel agar disitir dan dipilih oleh Google AI Overviews, Perplexity, dan ChatGPT.
                </p>
              </div>

              <div className="space-y-4">
                {/* 1. Answer Nugget */}
                <div className="p-4 bg-white rounded-xl border border-slate-200 shadow-2xs space-y-2">
                  <span className="text-[11px] font-bold text-teal-700 bg-teal-50 px-2.5 py-0.5 rounded-full border border-teal-200">
                    S3 — Anatomi Answer Nugget (Inverted Pyramid)
                  </span>
                  <p className="text-xs text-slate-700 font-medium">
                    Tuliskan 1 paragraf ringkas (30–80 kata) tepat di bawah sub-heading pertanyaan.
                  </p>
                  <p className="text-xs text-slate-500">
                    Mesin AI memprioritaskan paragraf pertama setelah heading untuk dijadikan cuplikan jawaban instan (*direct answer*). Jangan membuka bagian artikel dengan basa-basi panjang.
                  </p>
                </div>

                {/* 2. K1 Statistik */}
                <div className="p-4 bg-white rounded-xl border border-slate-200 shadow-2xs space-y-2">
                  <span className="text-[11px] font-bold text-teal-700 bg-teal-50 px-2.5 py-0.5 rounded-full border border-teal-200">
                    K1 — Data Statistik & Kuantitatif Terukur (Minimal 2 Data)
                  </span>
                  <p className="text-xs text-slate-700">
                    Sertakan angka berkonteks nyata: persentase (<code className="text-teal-700 font-mono">15%</code>), besaran biaya (<code className="text-teal-700 font-mono">Rp 500.000</code>), jumlah peserta/guru (<code className="text-teal-700 font-mono">1.200 guru</code>), atau rasio kelipatan (<code className="text-teal-700 font-mono">3x lipat</code>).
                  </p>
                  <p className="text-[11px] text-amber-700 bg-amber-50 p-2 rounded-lg border border-amber-200">
                    ⚠️ <strong>Peringatan:</strong> Angka tahun saja (seperti "tahun 2024") tidak dihitung sebagai data statistik oleh sistem.
                  </p>
                </div>

                {/* 3. K2 Sumber Otoritatif */}
                <div className="p-4 bg-white rounded-xl border border-slate-200 shadow-2xs space-y-2">
                  <span className="text-[11px] font-bold text-teal-700 bg-teal-50 px-2.5 py-0.5 rounded-full border border-teal-200">
                    K2 — Tautan Sumber Primer &amp; Otoritas Resmi (1–2 Link, Maksimal 2 Link Luar)
                  </span>
                  <p className="text-xs text-slate-700">
                    Tautkan <strong>1 hingga maksimal 2 sumber primer</strong> ke situs resmi pemerintah atau riset ilmiah (domain <code className="text-teal-700 font-mono">.go.id</code>, <code className="text-teal-700 font-mono">.ac.id</code>, <code className="text-teal-700 font-mono">.edu</code>, jurnal terakreditasi, atau situs kementerian resmi).
                  </p>
                  <p className="text-xs text-slate-500">
                    Pembatasan maksimal 2 link eksternal pada teks menjaga kredibilitas dan orisinalitas artikel. <strong>Pengecualian:</strong> tautan sumber/lisensi gambar di dalam keterangan gambar (<code className="text-teal-700 font-mono">&lt;figcaption&gt;</code>) tidak dihitung ke dalam batas 2 link ini.
                  </p>
                </div>

                {/* 4. K3 Kutipan Langsung */}
                <div className="p-4 bg-white rounded-xl border border-slate-200 shadow-2xs space-y-2">
                  <span className="text-[11px] font-bold text-teal-700 bg-teal-50 px-2.5 py-0.5 rounded-full border border-teal-200">
                    K3 — Kutipan Langsung Pakar / Regulasi (&lt;blockquote&gt;)
                  </span>
                  <p className="text-xs text-slate-700">
                    Gunakan fitur Blockquote di editor untuk pernyataan resmi pejabat dinas, dosen/ahli, atau kutipan pasal regulasi (Permendikbud/UU).
                  </p>
                  <p className="text-xs text-slate-500">
                    Riset ilmiah KDD 2024 membuktikan bahwa penyematan kutipan berattribusi meningkatkan visibilitas sitasi AI hingga <strong>+41%</strong>.
                  </p>
                </div>

                {/* 5. S2 Tabel Komparasi */}
                <div className="p-4 bg-white rounded-xl border border-slate-200 shadow-2xs space-y-2">
                  <span className="text-[11px] font-bold text-teal-700 bg-teal-50 px-2.5 py-0.5 rounded-full border border-teal-200">
                    S2 — Tabel Data / Komparasi Terstruktur
                  </span>
                  <p className="text-xs text-slate-700">
                    Gunakan tabel untuk menyajikan perbandingan (misal: syarat A vs B, tarif, atau jadwal). Model LLM memiliki kecenderungan tertinggi mengekstrak format tabel ke dalam ringkasan mereka.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: PEDOMAN SEO */}
          {activeTab === 'seo' && (
            <div className="space-y-6">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Layers className="w-4 h-4 text-teal-600" />
                  Pedoman SEO Modern (Search Intent & Structure)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Praktik terbaik mengoptimalkan artikel agar bersahabat dengan pembaca manusia dan mesin perayap Google.
                </p>
              </div>

              <div className="space-y-4">
                <div className="p-4 bg-white rounded-xl border border-slate-200 shadow-2xs space-y-2">
                  <h4 className="text-xs font-bold text-slate-900">1. Judul & Meta Description Optimal</h4>
                  <ul className="text-xs text-slate-600 space-y-1 list-disc list-inside">
                    <li><strong>Judul (H1):</strong> 35–65 karakter. Memuat kata kunci utama di awal atau tengah judul.</li>
                    <li><strong>Meta Description:</strong> 120–160 karakter. Tulis ringkasan padat yang menggugah rasa ingin tahu (CTR trigger).</li>
                  </ul>
                </div>

                <div className="p-4 bg-white rounded-xl border border-slate-200 shadow-2xs space-y-2">
                  <h4 className="text-xs font-bold text-slate-900">2. Sebaran Kata Kunci Natural &amp; Batas LSI (Maks. 5)</h4>
                  <p className="text-xs text-slate-600">
                    Densitas kata kunci ideal berada di rentang <strong>0.5% – 2.0%</strong>. Jangan pernah mengulang kata kunci secara dipaksakan. Gunakan maksimal <strong>5 kata kunci turunan (Secondary Keywords/LSI)</strong> agar fokus semantik tetap tajam.
                  </p>
                </div>

                <div className="p-4 bg-white rounded-xl border border-slate-200 shadow-2xs space-y-2">
                  <h4 className="text-xs font-bold text-slate-900">3. Struktur Sub-heading Berjenjang (H2 & H3)</h4>
                  <p className="text-xs text-slate-600">
                    Gunakan minimal 2 Heading 2 (H2). Jika sub-topik memiliki rincian detail, gunakan Heading 3 (H3). Hindari meletakkan teks lebih dari 300 kata tanpa diselingi sub-heading.
                  </p>
                </div>

                <div className="p-4 bg-white rounded-xl border border-slate-200 shadow-2xs space-y-2">
                  <h4 className="text-xs font-bold text-slate-900">4. Jaringan Tautan Internal (Internal Link)</h4>
                  <p className="text-xs text-slate-600">
                    Sematkan minimal <strong>2 tautan internal</strong> ke artikel terkait atau layanan produk edukasi di ekosistem <code className="text-teal-700 font-mono">asisten-guru.id</code>. Gunakan fitur <strong>Tab Tautan</strong> di panel editor untuk mencari artikel rujukan secara otomatis.
                  </p>
                </div>

                <div className="p-4 bg-white rounded-xl border border-slate-200 shadow-2xs space-y-2">
                  <h4 className="text-xs font-bold text-slate-900">5. Gambar, Alt Text Deskriptif &amp; Atribusi Lisensi</h4>
                  <p className="text-xs text-slate-600">
                    Semua gambar (gambar sampul dan gambar di badan tulisan) wajib dilengkapi dengan <strong>Alt Text</strong> yang mendeskripsikan isi visual untuk aksesibilitas dan Google Image Search. Pada editor web, gambar wajib diunggah langsung; khusus penyematan gambar eksternal oleh AI via MCP, sumber dan lisensi wajib dicantumkan di deskripsi gambar.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: CONTOH BENAR VS SALAH */}
          {activeTab === 'examples' && (
            <div className="space-y-6">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Lightbulb className="w-4 h-4 text-amber-500" />
                  Studi Kasus: Pola Penulisan Benar vs Salah
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Perbandingan langsung cara menulis naskah biasa vs naskah berstandar GEO Klub 85+.
                </p>
              </div>

              <div className="space-y-5">
                {/* Contoh 1: Sub-heading & Answer Nugget */}
                <div className="space-y-2">
                  <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wide">
                    1. Pola Sub-heading & Paragraf Pembuka Bagian
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="p-3.5 bg-rose-50/70 border border-rose-200 rounded-xl space-y-1.5">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-rose-800">
                        <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
                        <span>Kurang Tepat (Gaya Lama)</span>
                      </div>
                      <p className="text-[11px] font-bold text-slate-700">## Informasi Tambahan</p>
                      <p className="text-[11px] text-slate-600 italic">
                        "Pada kesempatan kali ini kita akan membahas mengenai seluk beluk program sertifikasi yang tentunya sangat penting bagi bapak ibu guru di mana pun berada..."
                      </p>
                      <p className="text-[10px] text-rose-700">❌ Judul ambigu, pembuka bertele-tele tanpa substansi jawaban.</p>
                    </div>

                    <div className="p-3.5 bg-emerald-50/70 border border-emerald-200 rounded-xl space-y-1.5">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-800">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>Sangat Baik (Standar GEO 85+)</span>
                      </div>
                      <p className="text-[11px] font-bold text-slate-700">## Bagaimana Syarat Mengikuti PPG Guru Tertentu 2026?</p>
                      <p className="text-[11px] text-slate-600">
                        <strong>Syarat utama mengikuti PPG Guru Tertentu 2026 meliputi:</strong> terdaftar aktif di Dapodik minimal 3 tahun, memiliki kualifikasi akademik S1/D4 linier, dan telah lulus seleksi administrasi Kemdikbudristek.
                      </p>
                      <p className="text-[10px] text-emerald-700">✔️ Sub-heading berbasis pertanyaan, kalimat pertama langsung menjawab inti masalah (Answer Nugget).</p>
                    </div>
                  </div>
                </div>

                {/* Contoh 2: Data Statistik */}
                <div className="space-y-2">
                  <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wide">
                    2. Penyajian Fakta & Angka Statistik
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="p-3.5 bg-rose-50/70 border border-rose-200 rounded-xl space-y-1.5">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-rose-800">
                        <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
                        <span>Kurang Tepat (Klaim Kosong)</span>
                      </div>
                      <p className="text-[11px] text-slate-600">
                        "Banyak guru di Indonesia yang belum sertifikasi pada tahun 2024 lalu karena prosesnya sangat sulit dan biayanya mahal."
                      </p>
                      <p className="text-[10px] text-rose-700">❌ "Banyak" tidak terukur, hanya menyebut tahun tanpa data persentase atau angka konkret.</p>
                    </div>

                    <div className="p-3.5 bg-emerald-50/70 border border-emerald-200 rounded-xl space-y-1.5">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-800">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>Sangat Baik (Data Faktual Terukur)</span>
                      </div>
                      <p className="text-[11px] text-slate-600">
                        "Berdasarkan data Ditjen GTK, sebanyak <strong>42% (sekitar 600.000 guru)</strong> dari total 1,4 juta guru belum memiliki sertifikat pendidik, dengan alokasi kuota PPG tahun ini mencapai <strong>120.000 peserta</strong>."
                      </p>
                      <p className="text-[10px] text-emerald-700">✔️ Memuat persentase (42%), jumlah konkret (600.000 guru), dan kuota terukur (120.000 peserta).</p>
                    </div>
                  </div>
                </div>

                {/* Contoh 3: Kutipan Ahli / Regulasi */}
                <div className="space-y-2">
                  <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wide">
                    3. Kutipan Langsung Otoritatif
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="p-3.5 bg-rose-50/70 border border-rose-200 rounded-xl space-y-1.5">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-rose-800">
                        <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
                        <span>Kurang Tepat (Parafrasa Kabur)</span>
                      </div>
                      <p className="text-[11px] text-slate-600">
                        Menteri sempat bilang bahwa tunjangan guru akan dinaikkan tahun depan jika APBN mencukupi.
                      </p>
                      <p className="text-[10px] text-rose-700">❌ Tidak ada atribusi nama jelas, tanggal, maupun format blockquote resmi.</p>
                    </div>

                    <div className="p-3.5 bg-emerald-50/70 border border-emerald-200 rounded-xl space-y-1.5">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-800">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>Sangat Baik (Blockquote Berattribusi)</span>
                      </div>
                      <blockquote className="text-[11px] text-slate-700 border-l-2 border-teal-500 pl-2.5 italic my-1 bg-white/60 py-1">
                        "Penyaluran TPG mulai triwulan II akan langsung ditransfer ke rekening guru untuk memangkas birokrasi daerah."
                      </blockquote>
                      <p className="text-[10px] text-slate-500">— Nunuk Suryani, Dirjen GTK Kemdikbudristek (Surat Edaran No. 14/2026).</p>
                      <p className="text-[10px] text-emerald-700">✔️ Memakai format blockquote, menyebut nama pejabat resmi, dan nomor dokumen rujukan.</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer Modal */}
        <div className="px-5 py-3.5 sm:px-6 sm:py-4 border-t border-slate-100 bg-slate-50 flex items-center justify-between shrink-0">
          <div className="text-xs text-slate-500 hidden sm:block">
            Target Redaksi: <strong className="text-teal-700">SEO ≥ 85</strong> &bull; <strong className="text-teal-700">GEO ≥ 85</strong>
          </div>
          <button
            onClick={onClose}
            className="w-full sm:w-auto px-5 py-2 bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold rounded-xl shadow-xs transition-all cursor-pointer flex items-center justify-center gap-1.5"
          >
            <span>Saya Paham, Mulai Tulis Artikel</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

      </div>
    </div>
  );
};
