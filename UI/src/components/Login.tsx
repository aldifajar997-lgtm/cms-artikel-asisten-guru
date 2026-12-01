import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Mail, Lock, Eye, EyeOff, Loader2, AlertCircle, ArrowRight, ShieldCheck, FileText } from 'lucide-react';
import api, { handleApiError, setAccessToken } from '../utils/api';
import { isSafeRedirectUrl } from '../utils/safeUrl';
import { TurnstileWidget } from './TurnstileWidget';
import { WriterTermsModal } from './WriterTermsModal';

interface LoginProps {
  onLoginSuccess: (token: string) => void;
  onForgotPassword?: () => void;
}

export function Login({ onLoginSuccess, onForgotPassword }: LoginProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isSsoLoading, setIsSsoLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isTermsModalOpen, setIsTermsModalOpen] = useState(false);

  // Inisialisasi Masuk & Pendaftaran Terpadu via Hub Asisten Guru
  const handleHubSso = async () => {
    setIsSsoLoading(true);
    setError(null);
    try {
      const res = await api.get('/auth/sso/hub/init?app_id=seo-60936');
      if (res.data?.url && isSafeRedirectUrl(res.data.url)) {
        window.location.href = res.data.url;
      } else {
        throw new Error('Tautan autentikasi tidak valid.');
      }
    } catch (err) {
      setError(handleApiError(err));
      setIsSsoLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError(null);

    try {
      const turnstileTokenElement = (e.target as HTMLFormElement).elements.namedItem('cf-turnstile-response') as HTMLInputElement | null;
      const turnstileToken = turnstileTokenElement ? turnstileTokenElement.value : '';

      if (!turnstileToken) {
        setError("Silakan selesaikan verifikasi keamanan (CAPTCHA) terlebih dahulu.");
        setIsLoading(false);
        return;
      }

      const response = await api.post('/auth/login', { 
        email, 
        password,
        'cf-turnstile-response': turnstileToken,
        portal: 'seo'
      });
      const { access_token } = response.data;
      
      setAccessToken(access_token);
      onLoginSuccess(access_token);
    } catch (err) {
      setError(handleApiError(err));
      if (window.turnstile) {
        window.turnstile.reset();
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-slate-50 flex items-center justify-center p-4 relative overflow-hidden font-sans">
      {/* Decorative Background Elements */}
      <div className="absolute top-[-10%] left-[-10%] w-96 h-96 bg-teal-400 rounded-full mix-blend-multiply filter blur-[128px] opacity-20 animate-blob"></div>
      <div className="absolute bottom-[-10%] right-[-10%] w-96 h-96 bg-blue-400 rounded-full mix-blend-multiply filter blur-[128px] opacity-20 animate-blob animation-delay-2000"></div>
      
      <motion.div 
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: "easeOut" }}
        className="w-full max-w-md relative z-10"
      >
        <div className="bg-white/90 backdrop-blur-xl rounded-3xl shadow-[0_8px_30px_rgb(0,0,0,0.04)] border border-slate-200/80 p-8 sm:p-10">
          
          <div className="flex flex-col items-center mb-6 text-center">
            <motion.div 
              initial={{ scale: 0.8, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ delay: 0.2, duration: 0.5, type: "spring" }}
              className="w-16 h-16 mb-4 bg-teal-50 rounded-2xl flex items-center justify-center border border-teal-100 shadow-inner"
            >
              <img src="/logo3.svg" alt="Logo" className="w-10 h-10" />
            </motion.div>
            <h1 className="text-2xl font-bold text-slate-800 tracking-tight">Studio Konten & SEO</h1>
            <p className="text-slate-500 mt-1.5 text-xs sm:text-sm">
              Ruang publikasi artikel & edukasi terpadu Asisten Guru
            </p>
          </div>

          <AnimatePresence>
            {error && (
              <motion.div
                initial={{ opacity: 0, height: 0, marginBottom: 0 }}
                animate={{ opacity: 1, height: 'auto', marginBottom: 20 }}
                exit={{ opacity: 0, height: 0, marginBottom: 0 }}
                className="bg-red-50 text-red-700 p-4 rounded-2xl flex items-start gap-2.5 border border-red-200/80 text-xs sm:text-sm"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                <p className="font-medium leading-relaxed">{error}</p>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Opsi Utama: Masuk / Daftar via Akun Hub Asisten Guru */}
          <div className="space-y-3 mb-6">
            <button
              type="button"
              onClick={handleHubSso}
              disabled={isSsoLoading || isLoading}
              className="w-full py-3.5 px-4 bg-gradient-to-r from-teal-700 via-teal-800 to-slate-900 hover:from-teal-800 hover:to-slate-800 active:scale-[0.99] text-white rounded-2xl text-sm font-bold shadow-md hover:shadow-lg transition flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed border border-teal-600/30"
            >
              {isSsoLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-teal-300" />
                  <span>Menghubungkan ke Hub...</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4 text-teal-300" />
                  <span>Masuk / Daftar via Hub Asisten Guru</span>
                  <ArrowRight className="w-3.5 h-3.5 opacity-70" />
                </>
              )}
            </button>
            <p className="text-[11px] text-slate-400 text-center leading-tight">
              Calon penulis baru yang belum terdaftar akan diarahkan ke formulir kurasi kepenulisan.
            </p>
          </div>

          {/* Divider */}
          <div className="relative my-6">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-slate-200/80" />
            </div>
            <div className="relative flex justify-center text-[11px] text-slate-400 uppercase tracking-wider font-semibold">
              <span className="bg-white/95 px-3">atau login kredensial</span>
            </div>
          </div>

          {/* Form Kredensial Khusus Editorial & Penulis Terdaftar */}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700 ml-1">Email</label>
              <div className="relative group">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400 group-focus-within:text-teal-600 transition-colors">
                  <Mail className="h-4 w-4" />
                </div>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 transition-all placeholder:text-slate-400"
                  placeholder="editor@asisten-guru.id"
                  required
                />
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between ml-1">
                <label className="text-xs font-semibold text-slate-700">Password</label>
                {onForgotPassword && (
                  <button
                    type="button"
                    onClick={onForgotPassword}
                    className="text-xs font-medium text-teal-600 hover:text-teal-700 transition-colors cursor-pointer"
                  >
                    Lupa Password?
                  </button>
                )}
              </div>
              <div className="relative group">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400 group-focus-within:text-teal-600 transition-colors">
                  <Lock className="h-4 w-4" />
                </div>
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-10 pr-11 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 transition-all placeholder:text-slate-400"
                  placeholder="••••••••"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-600 transition-colors cursor-pointer"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <TurnstileWidget action="login" />

            <motion.button
              whileHover={{ scale: 1.01 }}
              whileTap={{ scale: 0.99 }}
              type="submit"
              disabled={isLoading || isSsoLoading}
              className="w-full py-3 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-sm font-semibold shadow-xs transition-all disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center gap-2 mt-2 cursor-pointer"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-teal-400" />
                  <span>Memverifikasi...</span>
                </>
              ) : (
                <span>Masuk Tim Editorial</span>
              )}
            </motion.button>
          </form>

          {/* Footer Informasi & Syarat Ketentuan Penulis */}
          <div className="mt-6 pt-5 border-t border-slate-100 flex flex-col items-center gap-2 text-center">
            <p className="text-xs text-slate-500 font-medium">
              Tertarik berkontribusi menulis gagasan kependidikan?
            </p>
            <button
              type="button"
              onClick={() => setIsTermsModalOpen(true)}
              className="text-xs font-semibold text-teal-700 hover:text-teal-800 hover:underline transition cursor-pointer flex items-center justify-center gap-1.5"
            >
              <FileText className="w-3.5 h-3.5 text-teal-600" />
              <span>Baca Syarat & Ketentuan Penulis Artikel</span>
            </button>
            <p className="text-[11px] text-slate-400 max-w-xs leading-relaxed">
              Publikasi sukarela non-finansial demi menyisir ide pendidikan & promosi profil author se-Indonesia.
            </p>
          </div>

        </div>
      </motion.div>

      {/* Modal Syarat & Ketentuan Penulis */}
      <WriterTermsModal
        isOpen={isTermsModalOpen}
        onClose={() => setIsTermsModalOpen(false)}
      />
    </div>
  );
}
