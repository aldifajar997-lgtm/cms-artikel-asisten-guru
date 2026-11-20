import React, { useState, useEffect } from 'react';
import { 
  PenTool, 
  User, 
  Phone, 
  BookOpen, 
  Link as LinkIcon, 
  FileText, 
  Heart, 
  ShieldCheck, 
  Loader2, 
  AlertCircle, 
  LogOut,
  Sparkles
} from 'lucide-react';
import api, { handleApiError } from '../utils/api';
import { useToast } from '../context/ToastContext';
import { WriterTermsModal } from './WriterTermsModal';

interface WriterOnboardingFormProps {
  profile?: any;
  initialName?: string;
  initialEmail?: string;
  initialPhone?: string;
  initialBio?: string;
  initialNiche?: string;
  initialPortfolio?: string;
  onSuccess: () => void;
  onLogout: () => void;
}

const NICHE_PRESETS = [
  'Kurikulum Merdeka',
  'Modul Ajar & RPP',
  'Edukasi Sains & Matematika',
  'Literasi & Bahasa',
  'Parenting & Psikologi Anak',
  'Teknologi Pendidikan & AI Guru',
  'Metode Belajar Interaktif'
];

export const WriterOnboardingForm: React.FC<WriterOnboardingFormProps> = ({
  profile,
  initialName = '',
  initialEmail = '',
  initialPhone = '',
  initialBio = '',
  initialNiche = '',
  initialPortfolio = '',
  onSuccess,
  onLogout
}) => {
  const { success, error: showError } = useToast();

  const [name, setName] = useState(initialName || profile?.name || '');
  const [phoneNumber, setPhoneNumber] = useState(initialPhone || profile?.phoneNumber || '');
  const [bio, setBio] = useState(initialBio || profile?.bio || '');
  const [primaryNiche, setPrimaryNiche] = useState(initialNiche || profile?.primaryNiche || NICHE_PRESETS[0]);
  const [customNiche, setCustomNiche] = useState('');
  const [nicheOptions, setNicheOptions] = useState<string[]>(NICHE_PRESETS);
  const [portfolioUrl, setPortfolioUrl] = useState(initialPortfolio);
  const [writingExperience, setWritingExperience] = useState('');
  const [writingMotivation, setWritingMotivation] = useState('');
  const [agreeTerms, setAgreeTerms] = useState(false);
  const [isTermsModalOpen, setIsTermsModalOpen] = useState(false);

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;
    api.get('/categories?type=article&limit=100')
      .then((res) => {
        if (isMounted && res.data?.data && res.data.data.length > 0) {
          const names: string[] = res.data.data.map((c: any) => c.name);
          const merged = Array.from(new Set([...names, ...NICHE_PRESETS]));
          setNicheOptions(merged);
        }
      })
      .catch(() => {});
    return () => { isMounted = false; };
  }, []);

  const handleSelectNiche = (niche: string) => {
    setPrimaryNiche(niche);
    setCustomNiche('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const finalNiche = (customNiche.trim() || primaryNiche).trim();

    if (!name.trim()) {
      setError('Nama lengkap wajib diisi.');
      return;
    }
    if (!phoneNumber.trim()) {
      setError('Nomor WhatsApp aktif wajib diisi.');
      return;
    }
    if (!finalNiche) {
      setError('Pilih atau tentukan bidang fokus penulisan Anda.');
      return;
    }
    if (!agreeTerms) {
      setError('Anda wajib membaca dan menyetujui Syarat dan Ketentuan Kontributor Penulis Asisten Guru.');
      return;
    }

    setIsLoading(true);

    try {
      await api.post('/users/writer/onboarding', {
        name: name.trim(),
        phone_number: phoneNumber.trim(),
        bio: bio.trim(),
        primary_niche: finalNiche,
        portfolio_url: portfolioUrl.trim() || null,
        writing_experience: writingExperience.trim(),
        writing_motivation: writingMotivation.trim(),
        terms_accepted: agreeTerms
      });

      success('Pengajuan pendaftaran penulis berhasil dikirim! Tim Editorial akan meninjau profil Anda.');
      onSuccess();
    } catch (err: any) {
      const msg = handleApiError(err);
      setError(msg);
      showError(msg);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-slate-50 flex items-center justify-center p-4 sm:p-6 font-sans">
      <div className="w-full max-w-2xl bg-white rounded-3xl shadow-[0_8px_30px_rgb(0,0,0,0.06)] border border-slate-200/80 overflow-hidden">
        
        {/* Header */}
        <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-teal-900 p-6 sm:p-8 text-white relative">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2.5 px-3 py-1 bg-white/10 backdrop-blur-md rounded-full text-xs font-semibold text-teal-300 border border-white/10">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Registrasi Kontributor Penulis</span>
            </div>
            <button
              type="button"
              onClick={onLogout}
              className="text-xs text-slate-300 hover:text-white flex items-center gap-1.5 transition px-2.5 py-1 rounded-lg hover:bg-white/10"
              title="Keluar dari akun saat ini"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Keluar</span>
            </button>
          </div>

          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">Formulir Onboarding Penulis</h1>
          <p className="text-slate-300 text-xs sm:text-sm mt-1.5 leading-relaxed max-w-xl">
            Lengkapi data profil dan rekam jejak kepenulisan Anda. Tim editorial kami (Editor & Administrator) akan mengurasi pengajuan Anda sebelum akun diaktifkan.
          </p>
        </div>

        {/* Error Alert */}
        {error && (
          <div className="mx-6 sm:mx-8 mt-6 p-4 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs sm:text-sm flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="font-medium">{error}</span>
          </div>
        )}

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 sm:p-8 space-y-6">
          
          {/* Email Info (Readonly) */}
          {initialEmail && (
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-2xl flex items-center justify-between text-xs sm:text-sm text-slate-600">
              <span className="font-medium">Akun Hub Terhubung:</span>
              <span className="font-mono text-slate-800 font-semibold">{initialEmail}</span>
            </div>
          )}

          {/* Section 1: Data Pribadi */}
          <div className="space-y-4">
            <h2 className="text-sm font-bold text-slate-800 flex items-center gap-2">
              <User className="w-4 h-4 text-teal-600" />
              <span>Biodata Diri</span>
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Nama Lengkap & Gelar <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="misal: Budi Santoso, S.Pd."
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 transition"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Nomor WhatsApp Aktif <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                    <Phone className="w-4 h-4" />
                  </div>
                  <input
                    type="tel"
                    value={phoneNumber}
                    onChange={(e) => setPhoneNumber(e.target.value)}
                    placeholder="081234567890"
                    className="w-full pl-9 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 transition"
                    required
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Bio Singkat Pendidik / Penulis
              </label>
              <textarea
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                rows={2}
                placeholder="Ceritakan latar belakang mengajar atau spesialisasi edukasi Anda secara ringkas..."
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 transition resize-none"
              />
            </div>
          </div>

          {/* Section 2: Fokus Kepenulisan */}
          <div className="space-y-4 pt-4 border-t border-slate-100">
            <h2 className="text-sm font-bold text-slate-800 flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-teal-600" />
              <span>Bidang / Niche Fokus Tulisan</span>
            </h2>

            <div className="flex flex-wrap gap-2">
              {nicheOptions.map((niche) => {
                const isSelected = primaryNiche === niche && !customNiche;
                return (
                  <button
                    key={niche}
                    type="button"
                    onClick={() => handleSelectNiche(niche)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition cursor-pointer ${
                      isSelected
                        ? 'bg-teal-600 text-white border-teal-600 shadow-sm'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {niche}
                  </button>
                );
              })}
            </div>

            <div>
              <input
                type="text"
                value={customNiche}
                onChange={(e) => {
                  setCustomNiche(e.target.value);
                  if (e.target.value) setPrimaryNiche(e.target.value);
                }}
                placeholder="Atau tuliskan bidang spesifik lainnya..."
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 transition"
              />
            </div>
          </div>

          {/* Section 3: Portofolio & Pengalaman */}
          <div className="space-y-4 pt-4 border-t border-slate-100">
            <h2 className="text-sm font-bold text-slate-800 flex items-center gap-2">
              <PenTool className="w-4 h-4 text-teal-600" />
              <span>Portofolio & Rekam Jejak</span>
            </h2>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Tautan Portofolio / Contoh Tulisan / Blog
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                  <LinkIcon className="w-4 h-4" />
                </div>
                <input
                  type="url"
                  value={portfolioUrl}
                  onChange={(e) => setPortfolioUrl(e.target.value)}
                  placeholder="https://medium.com/@anda atau tautan Google Drive / blog"
                  className="w-full pl-9 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 transition"
                />
              </div>
              <span className="text-[11px] text-slate-400 mt-1 block">
                Sangat disarankan menyertakan tautan contoh karya tulis untuk mempercepat persetujuan kurasi.
              </span>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Pengalaman Menulis
              </label>
              <textarea
                value={writingExperience}
                onChange={(e) => setWritingExperience(e.target.value)}
                rows={2}
                placeholder="Pernah menulis modul, buku ajar, artikel ilmiah, atau konten blog edukasi..."
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 transition resize-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Motivasi Bergabung Menulis di Asisten Guru
              </label>
              <textarea
                value={writingMotivation}
                onChange={(e) => setWritingMotivation(e.target.value)}
                rows={2}
                placeholder="Apa yang ingin Anda bagikan kepada komunitas pendidik di Indonesia?"
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 transition resize-none"
              />
            </div>
          </div>

          {/* Section 4: Persetujuan Syarat & Ketentuan Penulis */}
          <div className="pt-4 border-t border-slate-100 space-y-2">
            <div className="p-3.5 bg-teal-50/60 border border-teal-200/80 rounded-2xl flex items-start gap-3">
              <input
                type="checkbox"
                id="agreeWriterTerms"
                checked={agreeTerms}
                onChange={(e) => setAgreeTerms(e.target.checked)}
                className="mt-1 w-4 h-4 text-teal-600 rounded border-slate-300 focus:ring-teal-500 cursor-pointer shrink-0"
                required
              />
              <div className="text-xs text-slate-700 leading-relaxed">
                <label htmlFor="agreeWriterTerms" className="cursor-pointer select-none">
                  Saya telah membaca, memahami, dan menyetujui{' '}
                </label>
                <button
                  type="button"
                  onClick={() => setIsTermsModalOpen(true)}
                  className="font-bold text-teal-700 hover:text-teal-900 underline cursor-pointer inline-flex items-center gap-1"
                >
                  <span>Syarat dan Ketentuan Kontributor Penulis Asisten Guru</span>
                </button>
                <span className="block text-[11px] text-slate-500 mt-1">
                  *Termasuk klausul transparansi bahwa kontribusi penulisan bersifat murni sukarela tanpa kompensasi material, dengan timbal balik berupa hak promosi profil author berindeks Google (SEO & GEO) ke ribuan pendidik.
                </span>
              </div>
            </div>
          </div>

          {/* Submit Button */}
          <button
            type="submit"
            disabled={isLoading || !agreeTerms}
            className="w-full py-3.5 bg-slate-900 hover:bg-slate-800 active:scale-[0.99] text-white rounded-2xl text-sm font-bold shadow-md transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin text-teal-400" />
                <span>Mengirimkan Pengajuan Kurasi...</span>
              </>
            ) : (
              <>
                <ShieldCheck className="w-4 h-4 text-teal-400" />
                <span>Kirim Pengajuan Kurasi Penulis</span>
              </>
            )}
          </button>
        </form>

        <WriterTermsModal
          isOpen={isTermsModalOpen}
          onClose={() => setIsTermsModalOpen(false)}
          onAccept={() => setAgreeTerms(true)}
        />

      </div>
    </div>
  );
};
