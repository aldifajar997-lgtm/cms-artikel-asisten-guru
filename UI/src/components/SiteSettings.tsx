import React, { useState, useEffect } from 'react';
import api, { handleApiError } from '../utils/api';
import {
  Settings,
  Image,
  Globe,
  Mail,
  Palette,
  Save,
  RefreshCw,
  CheckCircle,
  AlertCircle,
  MessageSquare,
  RotateCcw,
  Sparkles,
  Phone,
  Check,
  MessageCircle,
  ExternalLink,
  CheckCircle2
} from 'lucide-react';
import { DEFAULT_WA_TEMPLATES, compileTemplate, buildWhatsAppChatUrl } from '../utils/notificationTemplate';

interface SiteSettingsData {
  site_title: string;
  site_description: string;
  logo_url: string;
  contact_email: string;
  theme_color: string;
  wa_template_seller_approved: string;
  wa_template_product_approved: string;
  wa_template_product_revision: string;
  wa_template_seller_rejected: string;
}

const DEFAULT_SETTINGS: SiteSettingsData = {
  site_title: 'Asisten Guru',
  site_description: 'Platform belajar dan mengajar untuk guru dan siswa Indonesia',
  logo_url: 'https://asisten-guru.id/web-app-manifest-512x512.png',
  contact_email: '',
  theme_color: '#0D5B52',
  wa_template_seller_approved: DEFAULT_WA_TEMPLATES.wa_template_seller_approved,
  wa_template_product_approved: DEFAULT_WA_TEMPLATES.wa_template_product_approved,
  wa_template_product_revision: DEFAULT_WA_TEMPLATES.wa_template_product_revision,
  wa_template_seller_rejected: DEFAULT_WA_TEMPLATES.wa_template_seller_rejected
};

const WA_TEMPLATE_CONFIGS: {
  key: keyof Pick<
    SiteSettingsData,
    'wa_template_seller_approved' | 'wa_template_product_approved' | 'wa_template_product_revision' | 'wa_template_seller_rejected'
  >;
  label: string;
  description: string;
  placeholders: string[];
}[] = [
  {
    key: 'wa_template_seller_approved',
    label: 'Mitra Disetujui',
    description: 'Dikirim otomatis saat admin menyetujui pendaftaran kreator baru.',
    placeholders: ['{{nama_mitra}}', '{{nama_toko}}', '{{email_mitra}}', '{{portal_mitra_url}}', '{{dashboard_mitra_url}}', '{{tanggal}}']
  },
  {
    key: 'wa_template_product_approved',
    label: 'Produk Terbit',
    description: 'Dikirim saat kurator menyetujui produk digital dan tayang di marketplace.',
    placeholders: ['{{nama_mitra}}', '{{nama_toko}}', '{{judul_produk}}', '{{harga_produk}}', '{{url_produk}}', '{{dashboard_mitra_url}}', '{{tanggal}}']
  },
  {
    key: 'wa_template_product_revision',
    label: 'Produk Perlu Revisi',
    description: 'Dikirim saat kurator meminta seller melengkapi atau merevisi berkas produk.',
    placeholders: ['{{nama_mitra}}', '{{nama_toko}}', '{{judul_produk}}', '{{catatan_kurasi}}', '{{portal_mitra_url}}', '{{tanggal}}']
  },
  {
    key: 'wa_template_seller_rejected',
    label: 'Mitra Ditolak',
    description: 'Dikirim saat permohonan pendaftaran seller belum dapat disetujui.',
    placeholders: ['{{nama_mitra}}', '{{nama_toko}}', '{{catatan_kurasi}}', '{{portal_mitra_url}}', '{{tanggal}}']
  }
];

export function SiteSettings() {
  const [activeTab, setActiveTab] = useState<'general' | 'whatsapp'>('general');
  const [settings, setSettings] = useState<SiteSettingsData>(DEFAULT_SETTINGS);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [errorMsg, setErrorMsg] = useState('');
  const [logoPreviewError, setLogoPreviewError] = useState(false);

  // WhatsApp Tab State
  const [selectedWaKey, setSelectedWaKey] = useState<keyof Pick<
    SiteSettingsData,
    'wa_template_seller_approved' | 'wa_template_product_approved' | 'wa_template_product_revision' | 'wa_template_seller_rejected'
  >>('wa_template_seller_approved');
  const [copiedTag, setCopiedTag] = useState<string | null>(null);

  useEffect(() => {
    fetchSettings();
  }, []);

  const fetchSettings = async () => {
    setIsLoading(true);
    try {
      // Ambil seluruh pengaturan (termasuk template WA dari /settings/all)
      let data: any = null;
      try {
        const res = await api.get('/settings/all');
        data = res.data;
      } catch {
        const fallbackRes = await api.get('/settings');
        data = fallbackRes.data;
      }

      if (data && typeof data === 'object') {
        setSettings({
          site_title: data.site_title || DEFAULT_SETTINGS.site_title,
          site_description: data.site_description || DEFAULT_SETTINGS.site_description,
          logo_url: data.logo_url || DEFAULT_SETTINGS.logo_url,
          contact_email: data.contact_email || DEFAULT_SETTINGS.contact_email,
          theme_color: data.theme_color || DEFAULT_SETTINGS.theme_color,
          wa_template_seller_approved: data.wa_template_seller_approved || DEFAULT_SETTINGS.wa_template_seller_approved,
          wa_template_product_approved: data.wa_template_product_approved || DEFAULT_SETTINGS.wa_template_product_approved,
          wa_template_product_revision: data.wa_template_product_revision || DEFAULT_SETTINGS.wa_template_product_revision,
          wa_template_seller_rejected: data.wa_template_seller_rejected || DEFAULT_SETTINGS.wa_template_seller_rejected
        });
      }
    } catch (e) {
      console.error('Gagal memuat pengaturan situs:', e);
      setErrorMsg('Gagal memuat pengaturan. Pastikan koneksi stabil.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSave = async () => {
    setIsSaving(true);
    setSaveStatus('idle');
    setErrorMsg('');

    if (settings.logo_url && !isValidUrl(settings.logo_url)) {
      setErrorMsg('URL Logo tidak valid. Harus dimulai dengan https://');
      setSaveStatus('error');
      setIsSaving(false);
      return;
    }

    try {
      const payload = Object.entries(settings).map(([key, value]) => ({ key, value }));
      await api.put('/settings', payload);
      setSaveStatus('success');
      setTimeout(() => setSaveStatus('idle'), 3000);
    } catch (err: any) {
      console.error('Gagal menyimpan pengaturan:', err);
      setErrorMsg(handleApiError(err));
      setSaveStatus('error');
    } finally {
      setIsSaving(false);
    }
  };

  const isValidUrl = (url: string) => {
    try {
      const u = new URL(url);
      return u.protocol === 'https:' || u.protocol === 'http:';
    } catch {
      return false;
    }
  };

  const insertPlaceholder = (tag: string) => {
    const textarea = document.getElementById('wa-template-textarea') as HTMLTextAreaElement | null;
    if (!textarea) {
      setSettings(prev => ({
        ...prev,
        [selectedWaKey]: `${prev[selectedWaKey]} ${tag}`
      }));
      return;
    }

    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const currentVal = settings[selectedWaKey] || '';
    const newVal = currentVal.substring(0, start) + tag + currentVal.substring(end);

    setSettings(prev => ({
      ...prev,
      [selectedWaKey]: newVal
    }));

    setCopiedTag(tag);
    setTimeout(() => setCopiedTag(null), 1500);

    setTimeout(() => {
      textarea.focus();
      textarea.setSelectionRange(start + tag.length, start + tag.length);
    }, 50);
  };

  const resetCurrentTemplateToDefault = () => {
    setSettings(prev => ({
      ...prev,
      [selectedWaKey]: DEFAULT_WA_TEMPLATES[selectedWaKey] || ''
    }));
  };

  // Sampel variabel untuk preview live WhatsApp
  const sampleVariables = {
    nama_mitra: 'Budi Santoso, S.Pd.',
    nama_toko: 'Pustaka Guru Cerdas',
    email_mitra: 'budi.santoso@guru.sd.belajar.id',
    judul_produk: 'Modul Ajar Matematika Fase B (Kelas 4 SD)',
    harga_produk: 'Rp 25.000',
    url_produk: 'https://asisten-guru.id/p/modul-matematika-fase-b',
    catatan_kurasi: 'Mohon lampirkan juga format DOCX/PowerPoint yang bisa diedit oleh rekan guru.',
    portal_mitra_url: 'https://mitra.asisten-guru.id',
    dashboard_mitra_url: 'https://mitra.asisten-guru.id/dashboard',
    tanggal: new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })
  };

  const activeConfig = WA_TEMPLATE_CONFIGS.find(c => c.key === selectedWaKey) || WA_TEMPLATE_CONFIGS[0];
  const compiledPreview = compileTemplate(settings[selectedWaKey], sampleVariables);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20">
        <RefreshCw className="w-6 h-6 animate-spin text-slate-400 mr-2" />
        <span className="text-slate-500">Memuat pengaturan...</span>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-teal-50 rounded-2xl border border-teal-100">
            <Settings className="w-6 h-6 text-teal-600" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Pengaturan Platform</h1>
            <p className="text-xs text-slate-500">
              Konfigurasi umum identitas situs, SEO SERP, dan template notifikasi WhatsApp mitra
            </p>
          </div>
        </div>

        {/* Tab Switcher */}
        <div className="inline-flex p-1 bg-slate-100 rounded-2xl border border-slate-200/80">
          <button
            type="button"
            onClick={() => setActiveTab('general')}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
              activeTab === 'general'
                ? 'bg-white text-teal-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            <span>Umum & SEO</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('whatsapp')}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
              activeTab === 'whatsapp'
                ? 'bg-white text-emerald-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5 text-emerald-600" />
            <span>Notifikasi WhatsApp</span>
          </button>
        </div>
      </div>

      {/* TAB 1: UMUM & SEO */}
      {activeTab === 'general' && (
        <div className="max-w-2xl space-y-6">
          {/* Logo URL */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-3">
            <div className="flex items-center gap-2">
              <Image className="w-4 h-4 text-teal-600" />
              <label className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                URL Logo Situs <span className="text-rose-500">*</span>
              </label>
            </div>
            <p className="text-xs text-slate-500">
              Digunakan di JSON-LD Organization dan Article schema Google SERP. Gunakan format PNG 512×512 transparan.
            </p>
            <input
              type="url"
              value={settings.logo_url}
              onChange={(e) => {
                setSettings(s => ({ ...s, logo_url: e.target.value }));
                setLogoPreviewError(false);
              }}
              placeholder="https://asisten-guru.id/web-app-manifest-512x512.png"
              className="w-full px-3.5 py-2 text-xs border border-slate-300 rounded-xl focus:ring-1 focus:ring-teal-500 outline-none font-mono"
            />
            {settings.logo_url && isValidUrl(settings.logo_url) && (
              <div className="flex items-center gap-3 pt-1">
                <div className="w-12 h-12 border border-slate-200 rounded-lg overflow-hidden bg-slate-50 flex items-center justify-center shrink-0">
                  {logoPreviewError ? (
                    <AlertCircle className="w-5 h-5 text-slate-300" />
                  ) : (
                    <img
                      src={settings.logo_url}
                      alt="Preview Logo"
                      className="w-full h-full object-contain"
                      onError={() => setLogoPreviewError(true)}
                    />
                  )}
                </div>
                <div>
                  <p className="text-[11px] font-semibold text-slate-600">Pratinjau Logo</p>
                  {logoPreviewError && (
                    <p className="text-[11px] text-rose-500">
                      Gambar tidak dapat dimuat. Pastikan URL dapat diakses publik.
                    </p>
                  )}
                </div>
              </div>
            )}
            <button
              type="button"
              onClick={() => {
                setSettings(s => ({ ...s, logo_url: 'https://asisten-guru.id/web-app-manifest-512x512.png' }));
                setLogoPreviewError(false);
              }}
              className="text-xs text-teal-600 hover:text-teal-700 underline font-medium cursor-pointer"
            >
              Gunakan logo default Hub (512×512)
            </button>
          </div>

          {/* Nama Situs */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-2">
            <div className="flex items-center gap-2">
              <Globe className="w-4 h-4 text-teal-600" />
              <label className="text-xs font-bold text-slate-800 uppercase tracking-wider">Nama Situs</label>
            </div>
            <p className="text-xs text-slate-500">Muncul di judul halaman blog dan meta title SERP.</p>
            <input
              type="text"
              value={settings.site_title}
              onChange={(e) => setSettings(s => ({ ...s, site_title: e.target.value }))}
              placeholder="Asisten Guru"
              maxLength={100}
              className="w-full px-3.5 py-2 text-xs border border-slate-300 rounded-xl focus:ring-1 focus:ring-teal-500 outline-none"
            />
          </div>

          {/* Deskripsi Situs */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Globe className="w-4 h-4 text-teal-600" />
                <label className="text-xs font-bold text-slate-800 uppercase tracking-wider">Deskripsi Situs</label>
              </div>
              <span className={`text-[10px] font-bold ${settings.site_description.length >= 160 ? 'text-amber-600' : 'text-slate-400'}`}>
                {settings.site_description.length}/160
              </span>
            </div>
            <p className="text-xs text-slate-500">Meta description halaman utama blog (maksimal 160 karakter).</p>
            <textarea
              value={settings.site_description}
              onChange={(e) => setSettings(s => ({ ...s, site_description: e.target.value.slice(0, 160) }))}
              placeholder="Platform belajar dan mengajar untuk guru dan siswa Indonesia"
              maxLength={160}
              rows={3}
              className="w-full px-3.5 py-2 text-xs border border-slate-300 rounded-xl focus:ring-1 focus:ring-teal-500 outline-none resize-none"
            />
          </div>

          {/* Email Kontak & Warna Tema */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-2">
              <div className="flex items-center gap-2">
                <Mail className="w-4 h-4 text-teal-600" />
                <label className="text-xs font-bold text-slate-800 uppercase tracking-wider">Email Kontak</label>
              </div>
              <input
                type="email"
                value={settings.contact_email}
                onChange={(e) => setSettings(s => ({ ...s, contact_email: e.target.value }))}
                placeholder="halo@asisten-guru.id"
                className="w-full px-3.5 py-2 text-xs border border-slate-300 rounded-xl focus:ring-1 focus:ring-teal-500 outline-none"
              />
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-2">
              <div className="flex items-center gap-2">
                <Palette className="w-4 h-4 text-teal-600" />
                <label className="text-xs font-bold text-slate-800 uppercase tracking-wider">Warna Tema Brand</label>
              </div>
              <div className="flex items-center gap-3">
                <input
                  type="color"
                  value={settings.theme_color}
                  onChange={(e) => setSettings(s => ({ ...s, theme_color: e.target.value }))}
                  className="w-9 h-9 rounded-lg cursor-pointer border border-slate-300 shrink-0"
                />
                <input
                  type="text"
                  value={settings.theme_color}
                  onChange={(e) => setSettings(s => ({ ...s, theme_color: e.target.value }))}
                  placeholder="#0D5B52"
                  maxLength={7}
                  className="w-full px-3.5 py-2 text-xs border border-slate-300 rounded-xl focus:ring-1 focus:ring-teal-500 outline-none font-mono uppercase"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: NOTIFIKASI WHATSAPP */}
      {activeTab === 'whatsapp' && (
        <div className="space-y-6">
          {/* Banner Penjelasan Notifikasi */}
          <div className="bg-gradient-to-r from-emerald-800 to-teal-900 rounded-3xl p-6 text-white shadow-lg relative overflow-hidden">
            <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1.5 max-w-xl">
                <div className="inline-flex items-center gap-2 px-3 py-1 bg-white/10 backdrop-blur-md rounded-full text-xs font-semibold text-emerald-200">
                  <Phone className="w-3.5 h-3.5" />
                  <span>Kustomisasi Notifikasi WhatsApp Mitra</span>
                </div>
                <h2 className="text-xl font-extrabold tracking-tight">Template Pesan WhatsApp</h2>
                <p className="text-xs text-emerald-100/80 leading-relaxed">
                  Sesuaikan kata sapaan, pesan apresiasi, instruksi login, serta informasi produk secara dinamis.
                  Pesan ini akan otomatis dikirimkan ke nomor WhatsApp mitra terdaftar saat admin melakukan kurasi.
                </p>
              </div>
            </div>
          </div>

          {/* Card Mekanisme Direct WhatsApp (wa.me) */}
          <div className="bg-white rounded-3xl border border-slate-200/90 p-5 sm:p-6 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-emerald-50 text-emerald-700 rounded-2xl border border-emerald-100/80">
                  <MessageCircle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    Notifikasi WhatsApp Cepat via Direct Link (wa.me)
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-bold bg-emerald-100 text-emerald-800">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                      100% Serverless &amp; Zero-Maintenance
                    </span>
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Notifikasi disusun otomatis menggunakan format resmi tautan WhatsApp langsung (<code className="bg-slate-100 px-1 py-0.5 rounded text-emerald-700 font-mono">wa.me/</code>) tanpa memerlukan bot pihak ketiga atau server VPS.
                  </p>
                </div>
              </div>
            </div>

            {/* Grid 3 Keunggulan */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 pt-1">
              <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200/70 space-y-1">
                <p className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>1-Klik Langsung Terbuka</span>
                </p>
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Saat menyetujui seller atau mengkurasi produk, tombol kirim otomatis membuka WhatsApp dengan teks yang sudah terisi rapi.
                </p>
              </div>

              <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200/70 space-y-1">
                <p className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Bebas Biaya &amp; Tanpa VPS</span>
                </p>
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  100% berjalan murni di dalam browser dan Cloudflare Worker tanpa biaya langganan bulanan server atau bot.
                </p>
              </div>

              <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200/70 space-y-1">
                <p className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Aman &amp; Terpercaya</span>
                </p>
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Pesan dikirimkan resmi dari nomor WhatsApp admin Anda sendiri, sehingga lebih personal dan terpercaya bagi mitra.
                </p>
              </div>
            </div>
          </div>

          {/* Sub Navigation: Pilih Event Template */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            {WA_TEMPLATE_CONFIGS.map(config => {
              const isSelected = selectedWaKey === config.key;
              return (
                <button
                  key={config.key}
                  type="button"
                  onClick={() => setSelectedWaKey(config.key)}
                  className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-emerald-50/80 border-emerald-400 text-emerald-950 shadow-xs ring-1 ring-emerald-400'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <p className="text-xs font-bold">{config.label}</p>
                  <p className="text-[10.5px] text-slate-500 mt-1 line-clamp-2 leading-relaxed">
                    {config.description}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Dua Kolom: Editor Template & Live WhatsApp Preview */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Kolom Kiri: Text Editor & Placeholder Chips (7 Kolom) */}
            <div className="lg:col-span-7 bg-white rounded-3xl border border-slate-200/80 p-5 shadow-xs space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">{activeConfig.label}</h3>
                  <p className="text-xs text-slate-500">{activeConfig.description}</p>
                </div>
                <button
                  type="button"
                  onClick={resetCurrentTemplateToDefault}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-xl font-medium transition-colors cursor-pointer"
                  title="Kembalikan template ini ke redaksi standar bawaan sistem"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset Default</span>
                </button>
              </div>

              {/* Variable Chips */}
              <div className="space-y-1.5">
                <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                  <Sparkles className="w-3 h-3 text-emerald-600" />
                  <span>Klik Tag Variabel untuk Menyisipkan:</span>
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {activeConfig.placeholders.map(tag => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => insertPlaceholder(tag)}
                      className="px-2.5 py-1 bg-slate-100 hover:bg-emerald-100 text-slate-700 hover:text-emerald-800 rounded-lg text-[11px] font-mono font-medium border border-slate-200 transition-colors cursor-pointer flex items-center gap-1"
                    >
                      <span>{tag}</span>
                      {copiedTag === tag && <Check className="w-3 h-3 text-emerald-600" />}
                    </button>
                  ))}
                </div>
              </div>

              {/* Textarea Template */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">Isi Redaksi Pesan WhatsApp</label>
                <textarea
                  id="wa-template-textarea"
                  rows={14}
                  value={settings[selectedWaKey]}
                  onChange={(e) => setSettings(prev => ({ ...prev, [selectedWaKey]: e.target.value }))}
                  placeholder="Tuliskan format pesan WhatsApp di sini..."
                  className="w-full p-3.5 text-xs font-mono bg-slate-50 border border-slate-200 rounded-2xl focus:ring-1 focus:ring-emerald-500 focus:bg-white outline-none leading-relaxed"
                />
                <p className="text-[11px] text-slate-400">
                  Tip: Gunakan tanda bintang <code className="bg-slate-100 px-1 rounded">*teks tebal*</code> untuk menebalkan teks di WhatsApp.
                </p>
              </div>
            </div>

            {/* Kolom Kanan: Pratinjau WhatsApp Chat Screen (5 Kolom) */}
            <div className="lg:col-span-5 space-y-3">
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-2">
                <Phone className="w-3.5 h-3.5 text-emerald-600" />
                <span>Simulasi Tampilan di HP Mitra</span>
              </label>

              {/* Frame WhatsApp Handphone */}
              <div className="bg-[#EFEAE2] rounded-3xl border border-slate-300 shadow-xl overflow-hidden">
                {/* Header WhatsApp Bar */}
                <div className="bg-[#075E54] text-white px-4 py-3 flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-emerald-100 flex items-center justify-center text-[#075E54] font-bold text-xs shrink-0">
                    AG
                  </div>
                  <div className="overflow-hidden">
                    <p className="text-xs font-bold truncate">Asisten Guru Notifikasi</p>
                    <p className="text-[10px] text-emerald-100/80">Online</p>
                  </div>
                </div>

                {/* Body Chat */}
                <div className="p-4 space-y-3 min-h-[360px] max-h-[500px] overflow-y-auto">
                  {/* Tanggal Bubble */}
                  <div className="text-center">
                    <span className="bg-white/80 text-slate-600 text-[10px] font-semibold px-2.5 py-1 rounded-full shadow-2xs">
                      HARI INI
                    </span>
                  </div>

                  {/* Bubble Pesan Masuk (Warna Hijau WhatsApp) */}
                  <div className="relative bg-[#DCF8C6] rounded-2xl rounded-tl-xs p-3 text-slate-800 text-xs shadow-xs space-y-2 border border-emerald-200/50">
                    <div className="whitespace-pre-wrap leading-relaxed break-words font-sans">
                      {compiledPreview}
                    </div>
                    <div className="text-right">
                      <span className="text-[9px] text-slate-500 font-medium">10:30 ✓✓</span>
                    </div>
                  </div>
                </div>

                {/* Footer Informasi & Aksi Uji Coba wa.me */}
                <div className="bg-white/95 p-3.5 border-t border-slate-200 text-center space-y-2">
                  <p className="text-[10px] text-slate-500 font-medium">
                    Pratinjau dengan data simulasi: <em>{sampleVariables.nama_mitra}</em>
                  </p>
                  <a
                    href={buildWhatsAppChatUrl('081234567890', compiledPreview)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 w-full py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs transition shadow-sm shadow-emerald-600/20"
                    title="Buka pratinjau pesan di WhatsApp Web / App"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Uji Coba Tautan wa.me (Buka Chat)</span>
                  </a>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Status pesan */}
      {saveStatus === 'success' && (
        <div className="flex items-center gap-2 p-4 bg-emerald-50 border border-emerald-200 rounded-2xl text-emerald-800 text-xs font-semibold animate-in fade-in">
          <CheckCircle className="w-4 h-4 shrink-0 text-emerald-600" />
          <span>Pengaturan dan seluruh template notifikasi berhasil disimpan.</span>
        </div>
      )}
      {saveStatus === 'error' && errorMsg && (
        <div className="flex items-start gap-2 p-4 bg-rose-50 border border-rose-200 rounded-2xl text-rose-800 text-xs font-semibold animate-in fade-in">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Tombol Simpan Footer Sticky/Bottom */}
      <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200">
        <button
          type="button"
          onClick={fetchSettings}
          disabled={isLoading || isSaving}
          className="flex items-center gap-2 px-4 py-2.5 text-xs font-semibold border border-slate-200 text-slate-700 rounded-xl hover:bg-slate-50 disabled:opacity-50 transition-colors cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          <span>Muat Ulang</span>
        </button>
        <button
          type="button"
          onClick={handleSave}
          disabled={isSaving}
          className="flex items-center gap-2 px-6 py-2.5 text-xs font-bold bg-teal-600 hover:bg-teal-700 text-white rounded-xl shadow-md shadow-teal-600/20 disabled:opacity-50 transition-all cursor-pointer"
        >
          <Save className={`w-3.5 h-3.5 ${isSaving ? 'animate-pulse' : ''}`} />
          <span>{isSaving ? 'Menyimpan...' : 'Simpan Seluruh Pengaturan'}</span>
        </button>
      </div>
    </div>
  );
}
