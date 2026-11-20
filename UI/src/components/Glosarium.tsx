import React, { useState, useEffect } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { 
  BookOpen, Award, Target, Sparkles, Layers, Lightbulb, 
  CheckCircle2, XCircle, FileCheck, ArrowRight 
} from 'lucide-react';

export const Glosarium: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'sop' | 'glosarium'>('sop');
  const [content, setContent] = useState<string>('Memuat Glosarium...');

  useEffect(() => {
    fetch('/glosarium.md')
      .then(res => {
        if (!res.ok) throw new Error('Gagal memuat glosarium');
        return res.text();
      })
      .then(text => setContent(text))
      .catch(() => setContent('Gagal memuat glosarium. Pastikan file glosarium.md ada di folder public.'));
  }, []);

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50/50 p-4 sm:p-6 lg:p-8">
      <div className="max-w-5xl mx-auto space-y-6">
        
        {/* Header Section */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2.5">
                <BookOpen className="w-7 h-7 text-teal-600" />
                Pedoman Redaksi & Glosarium
              </h1>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-400 text-slate-950 uppercase tracking-wider">
                Klub 85+
              </span>
            </div>
            <p className="text-slate-500 mt-1 text-sm">
              Standar operasional penulisan artikel berdaya saing tinggi dan ensiklopedia istilah SEO/CMS.
            </p>
          </div>

          {/* Tab Switcher */}
          <div className="flex bg-slate-200/80 p-1 rounded-xl gap-1 shrink-0">
            <button
              onClick={() => setActiveTab('sop')}
              className={`px-4 py-2 text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'sop'
                  ? 'bg-white text-teal-800 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Award className="w-3.5 h-3.5 text-teal-600" />
              <span>SOP Penulis (Klub 85+)</span>
            </button>
            <button
              onClick={() => setActiveTab('glosarium')}
              className={`px-4 py-2 text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'glosarium'
                  ? 'bg-white text-teal-800 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5 text-slate-500" />
              <span>Glosarium Istilah</span>
            </button>
          </div>
        </div>

        {/* TAB 1: SOP PENULIS KLUB 85+ */}
        {activeTab === 'sop' && (
          <div className="space-y-6">
            
            {/* Hero Card */}
            <div className="bg-gradient-to-br from-teal-900 via-teal-800 to-slate-900 text-white p-6 sm:p-8 rounded-2xl shadow-sm space-y-4">
              <div className="flex items-center gap-2 text-teal-300 text-xs font-bold uppercase tracking-wider">
                <Sparkles className="w-4 h-4" /> Standar Mutu Konten 2026
              </div>
              <h2 className="text-xl sm:text-2xl font-extrabold text-white leading-tight">
                Mendobrak Google SERP & Menang di Sitasi AI (Google AI Overviews, Perplexity, Copilot)
              </h2>
              <p className="text-xs sm:text-sm text-teal-100/90 max-w-3xl leading-relaxed">
                Di era mesin pencari generasi baru, artikel tidak lagi dinilai dari sekadar banyaknya kata kunci, melainkan <strong>kepadatan fakta (fact density)</strong>, <strong>kemudahan diekstrak oleh model AI (RAG extraction)</strong>, dan <strong>kebaruan informasi (information gain)</strong>.
              </p>
              
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
                <div className="bg-white/10 backdrop-blur-xs p-3 rounded-xl border border-white/15">
                  <p className="text-[10px] text-teal-200 uppercase font-bold">Target Skor SEO</p>
                  <p className="text-xl font-extrabold text-white">≥ 85</p>
                </div>
                <div className="bg-white/10 backdrop-blur-xs p-3 rounded-xl border border-white/15">
                  <p className="text-[10px] text-teal-200 uppercase font-bold">Target Skor GEO</p>
                  <p className="text-xl font-extrabold text-white">≥ 85</p>
                </div>
                <div className="bg-white/10 backdrop-blur-xs p-3 rounded-xl border border-white/15">
                  <p className="text-[10px] text-teal-200 uppercase font-bold">Waktu Kurasi</p>
                  <p className="text-xl font-extrabold text-white">2x Cepat</p>
                </div>
                <div className="bg-white/10 backdrop-blur-xs p-3 rounded-xl border border-white/15">
                  <p className="text-[10px] text-teal-200 uppercase font-bold">Peluang Sitasi</p>
                  <p className="text-xl font-extrabold text-white">+40% Lift</p>
                </div>
              </div>
            </div>

            {/* 4 Pilar Utama SOP */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              
              {/* Pilar 1: Fact Density */}
              <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-2xs space-y-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-teal-50 border border-teal-200 flex items-center justify-center text-teal-700 font-bold text-sm">
                    K1
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">Sertakan Minimal 2 Data Terukur</h3>
                    <p className="text-[11px] text-slate-500">Kredibilitas Data Kuantitatif</p>
                  </div>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Hindari kata-kata kabur seperti <em>"banyak siswa"</em> atau <em>"sebagian besar guru"</em>. Tuliskan angka terukur nyata: persentase (<code className="text-teal-700 font-mono">35%</code>), anggaran (<code className="text-teal-700 font-mono">Rp 1,5 Juta</code>), jumlah orang (<code className="text-teal-700 font-mono">450 guru</code>), atau rasio kelipatan.
                </p>
              </div>

              {/* Pilar 2: Answer Nuggets */}
              <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-2xs space-y-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-teal-50 border border-teal-200 flex items-center justify-center text-teal-700 font-bold text-sm">
                    S3
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">Tulis Answer Nugget (30–80 Kata)</h3>
                    <p className="text-[11px] text-slate-500">Pola Piramida Terbalik RAG</p>
                  </div>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Tepat di bawah sub-heading pertanyaan, letakkan 1–2 kalimat yang langsung merangkum jawaban inti. Paragraf inilah yang langsung diambil oleh algoritma Google AI Overviews menjadi kotak jawaban rangkuman.
                </p>
              </div>

              {/* Pilar 3: Sumber Otoritatif */}
              <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-2xs space-y-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-teal-50 border border-teal-200 flex items-center justify-center text-teal-700 font-bold text-sm">
                    K2
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">Tautkan ≥ 2 Sumber Primer</h3>
                    <p className="text-[11px] text-slate-500">Otoritas Domain Rujukan</p>
                  </div>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Tautkan ke domain resmi pemerintah/ilmiah (<code className="text-teal-700 font-mono">.go.id</code>, <code className="text-teal-700 font-mono">.ac.id</code>, <code className="text-teal-700 font-mono">.edu</code>, jurnal terakreditasi). AI lebih percaya pada situs yang berani mengaitkan diri ke sumber primer.
                </p>
              </div>

              {/* Pilar 4: Kutipan Blockquote */}
              <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-2xs space-y-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-teal-50 border border-teal-200 flex items-center justify-center text-teal-700 font-bold text-sm">
                    K3
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">Gunakan Kutipan Pakar (Blockquote)</h3>
                    <p className="text-[11px] text-slate-500">Sinyal Otoritas E-E-A-T (+41% Lift)</p>
                  </div>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Gunakan format <code className="text-teal-700 font-mono">&lt;blockquote&gt;</code> untuk menyematkan kutipan pejabat, dosen/ahli, atau pasal peraturan resmi. Riset KDD 2024 membuktikan ini memberi lonjakan sitasi terbesar.
                </p>
              </div>
            </div>

            {/* Checklist Persiapan Sebelum Submit */}
            <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-2xs space-y-4">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <FileCheck className="w-4 h-4 text-teal-600" />
                Checklist Mandiri Penulis Sebelum Klik "Ajukan untuk Dikurasi"
              </h3>
              <div className="space-y-2.5 text-xs text-slate-600">
                <div className="flex items-start gap-2.5 p-2 rounded-lg bg-slate-50">
                  <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
                  <span><strong>Judul (H1) Menarik & Jelas:</strong> Panjang 35–65 karakter, memuat kata kunci utama secara alami.</span>
                </div>
                <div className="flex items-start gap-2.5 p-2 rounded-lg bg-slate-50">
                  <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
                  <span><strong>Struktur Sub-heading:</strong> Minimal 2 Heading 2 (H2), setidaknya satu berbentuk pertanyaan (Q&A).</span>
                </div>
                <div className="flex items-start gap-2.5 p-2 rounded-lg bg-slate-50">
                  <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
                  <span><strong>Tabel Komparasi / Rincian:</strong> Terdapat minimal 1 tabel atau daftar poin terstruktur.</span>
                </div>
                <div className="flex items-start gap-2.5 p-2 rounded-lg bg-slate-50">
                  <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
                  <span><strong>Internal Linking:</strong> Minimal 2 tautan internal ke materi terkait di <code className="text-teal-700 font-mono">asisten-guru.id</code>.</span>
                </div>
                <div className="flex items-start gap-2.5 p-2 rounded-lg bg-slate-50">
                  <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
                  <span><strong>Alt Text Gambar:</strong> Semua gambar sampul dan gambar konten telah dilengkapi teks alternatif.</span>
                </div>
              </div>
            </div>

          </div>
        )}

        {/* TAB 2: GLOSARIUM ISTILAH */}
        {activeTab === 'glosarium' && (
          <div className="bg-white p-6 md:p-8 rounded-2xl border border-slate-200 shadow-sm prose prose-teal max-w-none text-xs sm:text-sm">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>
              {content}
            </ReactMarkdown>
          </div>
        )}

      </div>
    </div>
  );
};
