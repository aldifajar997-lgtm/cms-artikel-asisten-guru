import React, { useState, useEffect } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { X, ShieldCheck, PenTool, Loader2, Check, Sparkles, AlertCircle } from 'lucide-react';
import api from '../utils/api';

interface WriterTermsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAccept?: () => void;
}

export const WriterTermsModal: React.FC<WriterTermsModalProps> = ({
  isOpen,
  onClose,
  onAccept
}) => {
  const [termsMarkdown, setTermsMarkdown] = useState<string>('');
  const [docTitle, setDocTitle] = useState<string>('Syarat dan Ketentuan Kontributor Penulis');
  const [docVersion, setDocVersion] = useState<number>(1);
  const [updatedAt, setUpdatedAt] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;

    let isMounted = true;
    const fetchTerms = async () => {
      setIsLoading(true);
      setLoadError(null);
      try {
        let response;
        try {
          response = await api.get('/auth/terms/writer', { params: { _t: Date.now() } });
        } catch {
          response = await api.get('/terms/writer', { params: { _t: Date.now() } });
        }
        if (isMounted) {
          setTermsMarkdown(response.data?.markdown || '');
          setDocTitle(response.data?.title || 'Syarat dan Ketentuan Kontributor Penulis');
          setDocVersion(response.data?.version || 1);
          setUpdatedAt(response.data?.updated_at || '');
        }
      } catch (err) {
        console.error('Failed to load writer terms', err);
        if (isMounted) {
          setLoadError('Gagal memuat dokumen resmi secara langsung. Silakan periksa koneksi internet Anda.');
        }
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };

    fetchTerms();
    return () => {
      isMounted = false;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/60 backdrop-blur-sm animate-in fade-in duration-200 font-sans">
      <div 
        className="w-full max-w-3xl max-h-[90vh] bg-white rounded-3xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-slate-200 bg-slate-50/90 shrink-0">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-teal-50 border border-teal-100 flex items-center justify-center text-teal-700">
                <PenTool className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm sm:text-base font-extrabold text-slate-900 tracking-tight">
                  {docTitle}
                </h2>
                <div className="flex items-center gap-2 text-[11px] text-slate-500 font-medium">
                  <span>Versi {docVersion}</span>
                  <span>•</span>
                  <span>Ekosistem Edukasi Asisten Guru</span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition cursor-pointer"
              aria-label="Tutup Modal"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Highlight Callout Box: Transparansi Profit Material vs Promosi Author */}
        <div className="px-6 pt-4 pb-2 bg-teal-50/50 border-b border-teal-100/60 shrink-0">
          <div className="p-3.5 bg-white rounded-2xl border border-teal-200/80 shadow-xs flex items-start gap-3">
            <Sparkles className="w-5 h-5 text-teal-600 shrink-0 mt-0.5" />
            <div className="text-xs text-slate-700 leading-relaxed">
              <strong className="text-teal-900 block font-bold mb-0.5">
                Klausul Transparansi Kontribusi Penulis:
              </strong>
              Kontribusi penulisan di Asisten Guru bersifat <strong>murni sukarela (voluntary) tanpa honorarium tunai/kompensasi finansial</strong>. Manfaat utama yang didapatkan penulis adalah <strong>promosi profil author secara luas</strong>, personal branding pendidik, laman author resmi terindeks Google (SEO & GEO), dan jangkauan ribuan pembaca guru di seluruh Indonesia.
            </div>
          </div>
        </div>

        {/* Modal Body: Markdown Content */}
        <div className="p-6 overflow-y-auto flex-1 text-slate-800 text-xs sm:text-sm leading-relaxed space-y-4">
          {isLoading ? (
            <div className="flex flex-col items-center justify-center py-16 gap-3">
              <Loader2 className="w-8 h-8 animate-spin text-teal-600" />
              <p className="text-xs text-slate-500 font-medium">Memuat naskah resmi Syarat & Ketentuan Penulis...</p>
            </div>
          ) : loadError ? (
            <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Gagal Memuat Dokumen</p>
                <p className="mt-1">{loadError}</p>
              </div>
            </div>
          ) : (
            <div className="prose prose-slate prose-sm max-w-none prose-headings:font-bold prose-headings:text-slate-900 prose-h1:text-lg prose-h2:text-base prose-h3:text-sm prose-p:text-slate-700 prose-li:text-slate-700 prose-strong:text-slate-900">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>
                {termsMarkdown}
              </ReactMarkdown>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50/90 flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 text-[11px] text-slate-500">
            <ShieldCheck className="w-4 h-4 text-teal-600 shrink-0" />
            <span>Dokumen legal resmi terikat regulasi ITE Republik Indonesia</span>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 sm:flex-none px-4 py-2.5 text-xs font-semibold text-slate-700 hover:text-slate-900 hover:bg-slate-200/80 rounded-xl transition cursor-pointer"
            >
              Tutup
            </button>
            {onAccept && (
              <button
                type="button"
                onClick={() => {
                  onAccept();
                  onClose();
                }}
                className="flex-1 sm:flex-none px-5 py-2.5 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 active:scale-[0.99] rounded-xl shadow-sm transition flex items-center justify-center gap-2 cursor-pointer"
              >
                <Check className="w-4 h-4 text-teal-400" />
                <span>Saya Paham & Setuju</span>
              </button>
            )}
          </div>
        </div>

      </div>
    </div>
  );
};
