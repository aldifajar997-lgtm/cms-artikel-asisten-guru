import React, { useState } from 'react';
import { 
  Clock, 
  CheckCircle2, 
  XCircle, 
  AlertCircle, 
  RefreshCw, 
  LogOut, 
  FileText, 
  ExternalLink, 
  BookOpen,
  ArrowRight,
  ShieldCheck,
  Sparkles
} from 'lucide-react';
import api from '../utils/api';
import { useToast } from '../context/ToastContext';

interface PendingWriterApprovalViewProps {
  writerStatus: 'pending' | 'rejected';
  rejectionReason?: string | null;
  applicantData?: {
    name?: string;
    email?: string;
    primaryNiche?: string;
    portfolioUrl?: string;
    appliedAt?: string;
  };
  onStatusRefreshed: () => void;
  onReapply: () => void;
  onLogout: () => void;
}

export const PendingWriterApprovalView: React.FC<PendingWriterApprovalViewProps> = ({
  writerStatus,
  rejectionReason,
  applicantData,
  onStatusRefreshed,
  onReapply,
  onLogout
}) => {
  const { info, error: showError } = useToast();
  const [isChecking, setIsChecking] = useState(false);

  const handleCheckStatus = async () => {
    setIsChecking(true);
    try {
      const res = await api.get('/users/writer/status');
      if (res.data?.writer_status === 'approved') {
        info('Selamat! Pengajuan akun penulis Anda telah disetujui!');
        onStatusRefreshed();
      } else if (res.data?.writer_status === 'rejected') {
        onStatusRefreshed();
      } else {
        info('Pengajuan Anda masih dalam proses peninjauan oleh Tim Editorial.');
      }
    } catch (err) {
      showError('Gagal memeriksa status terkini. Silakan coba lagi.');
    } finally {
      setIsChecking(false);
    }
  };

  const isRejected = writerStatus === 'rejected';

  return (
    <div className="min-h-screen w-full bg-slate-50 flex items-center justify-center p-4 sm:p-6 font-sans">
      <div className="w-full max-w-xl bg-white rounded-3xl shadow-[0_8px_30px_rgb(0,0,0,0.06)] border border-slate-200/80 overflow-hidden">
        
        {/* Top Accent Header */}
        <div className={`p-6 sm:p-8 text-white relative ${
          isRejected 
            ? 'bg-gradient-to-r from-slate-900 via-rose-900 to-rose-950'
            : 'bg-gradient-to-r from-slate-900 via-slate-800 to-teal-900'
        }`}>
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2 px-3 py-1 bg-white/10 backdrop-blur-md rounded-full text-xs font-semibold text-teal-300 border border-white/10">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Studio Konten Asisten Guru</span>
            </div>
            <button
              type="button"
              onClick={onLogout}
              className="text-xs text-slate-300 hover:text-white flex items-center gap-1.5 transition px-2.5 py-1 rounded-lg hover:bg-white/10 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Keluar</span>
            </button>
          </div>

          <div className="flex items-center gap-3">
            <div className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${
              isRejected ? 'bg-rose-500/20 text-rose-300 border border-rose-400/30' : 'bg-teal-500/20 text-teal-300 border border-teal-400/30'
            }`}>
              {isRejected ? <XCircle className="w-6 h-6" /> : <Clock className="w-6 h-6 animate-pulse" />}
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
                {isRejected ? 'Pengajuan Belum Disetujui' : 'Menunggu Kurasi Editorial'}
              </h1>
              <p className="text-slate-300 text-xs sm:text-sm mt-0.5">
                {isRejected 
                  ? 'Ada beberapa catatan evaluasi dari tim kurator kami'
                  : 'Profil kepenulisan Anda sedang ditinjau'}
              </p>
            </div>
          </div>
        </div>

        {/* Content Body */}
        <div className="p-6 sm:p-8 space-y-6">
          
          {isRejected ? (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 text-xs sm:text-sm space-y-2">
                <div className="flex items-center gap-2 font-bold text-rose-800">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>Catatan dari Tim Kurator Editorial:</span>
                </div>
                <p className="pl-6 text-rose-700 leading-relaxed font-medium">
                  {rejectionReason || 'Portofolio atau data kepenulisan Anda belum memenuhi kriteria standar artikel Asisten Guru.'}
                </p>
              </div>

              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                Jangan berkecil hati! Anda dapat memperbarui portofolio atau bidang keahlian Anda dan mengajukan kembali kurasi kapan saja.
              </p>

              <button
                type="button"
                onClick={onReapply}
                className="w-full py-3.5 bg-slate-900 hover:bg-slate-800 active:scale-[0.99] text-white rounded-2xl text-sm font-bold shadow-md transition flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>Perbarui Data & Ajukan Ulang</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="space-y-6">
              
              <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200/80 text-amber-900 text-xs sm:text-sm flex items-start gap-3">
                <Clock className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <span className="font-bold block text-amber-950">Proses Kurasi Sedang Berlangsung</span>
                  <p className="text-amber-800 leading-relaxed text-xs">
                    Editor dan Administrator kami sedang memeriksa data dan portofolio kepenulisan Anda. Waktu peninjauan umumnya memakan waktu maksimal <strong>1x24 jam</strong> pada hari kerja.
                  </p>
                </div>
              </div>

              {/* Rincian Pengajuan */}
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-3">
                <span className="text-xs font-bold text-slate-700 block uppercase tracking-wider">
                  Rincian Pengajuan Anda
                </span>
                
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <span className="text-slate-400 block">Nama Kontributor:</span>
                    <span className="font-semibold text-slate-800">{applicantData?.name || 'Pendidik'}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Fokus Niche:</span>
                    <span className="font-semibold text-teal-700">{applicantData?.primaryNiche || 'Edukasi Umum'}</span>
                  </div>
                </div>

                {applicantData?.portfolioUrl && (
                  <div className="pt-2 border-t border-slate-200 text-xs">
                    <span className="text-slate-400 block mb-1">Tautan Portofolio:</span>
                    <a
                      href={applicantData.portfolioUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-teal-600 hover:text-teal-700 hover:underline flex items-center gap-1 font-medium truncate"
                    >
                      <span>{applicantData.portfolioUrl}</span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                  </div>
                )}
              </div>

              {/* Action Buttons */}
              <div className="space-y-3 pt-2">
                <button
                  type="button"
                  onClick={handleCheckStatus}
                  disabled={isChecking}
                  className="w-full py-3.5 bg-slate-900 hover:bg-slate-800 active:scale-[0.99] text-white rounded-2xl text-sm font-bold shadow-md transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-4 h-4 ${isChecking ? 'animate-spin text-teal-400' : ''}`} />
                  <span>{isChecking ? 'Memeriksa Status...' : 'Periksa Status Pengajuan'}</span>
                </button>
              </div>

            </div>
          )}

          {/* Footer Note */}
          <div className="pt-4 border-t border-slate-100 flex items-center justify-center gap-2 text-[11px] text-slate-400 text-center">
            <ShieldCheck className="w-3.5 h-3.5 text-teal-600" />
            <span>Asisten Guru Ekosistem Pendidikan Terpercaya</span>
          </div>

        </div>

      </div>
    </div>
  );
};
