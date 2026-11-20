import React, { useState, useEffect } from 'react';
import {
  UserCheck,
  UserX,
  Clock,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Search,
  Filter,
  RefreshCw,
  ExternalLink,
  Phone,
  Mail,
  BookOpen,
  PenTool,
  MessageCircle,
  Calendar,
  Sparkles,
  ChevronRight,
  ShieldCheck
} from 'lucide-react';
import api, { handleApiError } from '../utils/api';
import { WriterApplicant } from '../types';
import { useToast } from '../context/ToastContext';
import { useConfirm } from '../context/ConfirmContext';
import { formatDateTime } from '../utils/dateFormatter';
import { getMediaUrl } from '../utils/mediaUrl';

export interface WriterApprovalListProps {
  onWriterApproved?: () => void;
  onWriterRejected?: () => void;
}

export const WriterApprovalList: React.FC<WriterApprovalListProps> = ({ onWriterApproved, onWriterRejected }) => {
  const { success, error: showError, info } = useToast();
  const { show: showConfirm } = useConfirm();

  const [applicants, setApplicants] = useState<WriterApplicant[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [filterStatus, setFilterStatus] = useState<'pending' | 'approved' | 'rejected' | 'all'>('pending');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Modal Tolak
  const [rejectModalOpen, setRejectModalOpen] = useState<boolean>(false);
  const [selectedApplicant, setSelectedApplicant] = useState<WriterApplicant | null>(null);
  const [rejectionReason, setRejectionReason] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  const fetchApplicants = async () => {
    setIsLoading(true);
    try {
      const endpoint = filterStatus === 'pending'
        ? '/users/writers/pending'
        : `/users/writers?status=${filterStatus === 'all' ? '' : filterStatus}${searchQuery ? `&search=${encodeURIComponent(searchQuery)}` : ''}`;
      const res = await api.get(endpoint);
      if (res.data?.data) {
        setApplicants(res.data.data);
      }
    } catch (err) {
      console.error('Gagal memuat antrean kurasi penulis:', err);
      showError(handleApiError(err));
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchApplicants();
  }, [filterStatus]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    fetchApplicants();
  };

  const handleApprove = async (applicant: WriterApplicant) => {
    const confirmed = await showConfirm(
      'Setujui Penulis',
      `Apakah Anda yakin ingin menyetujui pendaftaran kepenulisan ${applicant.name || applicant.email}? Pengguna akan langsung diberikan hak akses Penulis resmi.`
    );
    if (!confirmed) return;

    try {
      await api.put(`/users/writers/${applicant.id}/approve`, {});
      success(`Penulis ${applicant.name || applicant.email} berhasil disetujui!`);
      fetchApplicants();
    } catch (err) {
      showError(handleApiError(err));
    }
  };

  const handleOpenReject = (applicant: WriterApplicant) => {
    setSelectedApplicant(applicant);
    setRejectionReason('');
    setRejectModalOpen(true);
  };

  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedApplicant) return;

    if (rejectionReason.trim().length < 5) {
      showError('Alasan penolakan minimal 5 karakter wajib disertakan.');
      return;
    }

    setIsSubmitting(true);
    try {
      await api.put(`/users/writers/${selectedApplicant.id}/reject`, {
        rejection_reason: rejectionReason.trim()
      });
      success(`Pendaftaran penulis ${selectedApplicant.name || selectedApplicant.email} ditolak.`);
      setRejectModalOpen(false);
      fetchApplicants();
    } catch (err) {
      showError(handleApiError(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  const filteredApplicants = applicants.filter((a) => {
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    return (
      (a.name && a.name.toLowerCase().includes(q)) ||
      a.email.toLowerCase().includes(q) ||
      (a.primary_niche && a.primary_niche.toLowerCase().includes(q))
    );
  });

  return (
    <div className="flex-1 flex flex-col h-full bg-slate-50 overflow-y-auto font-sans">
      
      {/* Top Header */}
      <div className="bg-white border-b border-slate-200 px-6 py-5 sticky top-0 z-10">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold text-slate-800 tracking-tight">Kurasi & Persetujuan Penulis</h1>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-teal-50 text-teal-700 border border-teal-200">
                Editorial Review
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Tinjau biodata, niche fokus, dan portofolio calon kontributor artikel edukasi Asisten Guru.
            </p>
          </div>

          <button
            type="button"
            onClick={fetchApplicants}
            disabled={isLoading}
            className="self-start sm:self-auto px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold flex items-center gap-2 transition cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Segarkan</span>
          </button>
        </div>

        {/* Filter Tabs & Search Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mt-5">
          <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-xl w-fit">
            <button
              type="button"
              onClick={() => setFilterStatus('pending')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                filterStatus === 'pending'
                  ? 'bg-white text-slate-800 shadow-xs'
                  : 'text-slate-600 hover:text-slate-800'
              }`}
            >
              Menunggu Kurasi
            </button>
            <button
              type="button"
              onClick={() => setFilterStatus('approved')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                filterStatus === 'approved'
                  ? 'bg-white text-slate-800 shadow-xs'
                  : 'text-slate-600 hover:text-slate-800'
              }`}
            >
              Disetujui
            </button>
            <button
              type="button"
              onClick={() => setFilterStatus('rejected')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                filterStatus === 'rejected'
                  ? 'bg-white text-slate-800 shadow-xs'
                  : 'text-slate-600 hover:text-slate-800'
              }`}
            >
              Ditolak
            </button>
            <button
              type="button"
              onClick={() => setFilterStatus('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                filterStatus === 'all'
                  ? 'bg-white text-slate-800 shadow-xs'
                  : 'text-slate-600 hover:text-slate-800'
              }`}
            >
              Semua
            </button>
          </div>

          <form onSubmit={handleSearchSubmit} className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama, email, niche..."
              className="w-full pl-9 pr-3 py-1.5 bg-slate-100 border border-transparent rounded-xl text-xs text-slate-800 focus:bg-white focus:border-slate-300 focus:outline-none transition"
            />
          </form>
        </div>
      </div>

      {/* Main List Body */}
      <div className="p-6">
        {isLoading ? (
          <div className="py-20 flex flex-col items-center justify-center text-slate-400 text-xs gap-3">
            <RefreshCw className="w-8 h-8 animate-spin text-teal-500" />
            <span>Memuat data antrean penulis...</span>
          </div>
        ) : filteredApplicants.length === 0 ? (
          <div className="py-20 bg-white rounded-3xl border border-slate-200/80 p-8 text-center max-w-md mx-auto">
            <div className="w-12 h-12 bg-slate-100 rounded-2xl flex items-center justify-center mx-auto mb-3 text-slate-400">
              <CheckCircle2 className="w-6 h-6 text-teal-600" />
            </div>
            <h3 className="text-sm font-bold text-slate-800">Tidak ada pengajuan penulis</h3>
            <p className="text-xs text-slate-500 mt-1">
              {filterStatus === 'pending'
                ? 'Semua pengajuan calon penulis telah diproses.'
                : 'Tidak ada data penulis yang sesuai dengan filter.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {filteredApplicants.map((applicant) => {
              const isPending = applicant.writer_status === 'pending';
              const isApproved = applicant.writer_status === 'approved';
              const isRejected = applicant.writer_status === 'rejected';

              const cleanPhone = applicant.phone_number?.replace(/\D/g, '') || '';
              const waLink = cleanPhone ? `https://wa.me/${cleanPhone.startsWith('0') ? '62' + cleanPhone.slice(1) : cleanPhone}` : null;

              return (
                <div
                  key={applicant.id}
                  className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs hover:border-slate-300 transition flex flex-col justify-between"
                >
                  <div className="space-y-4">
                    {/* Header Card */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-teal-500 to-emerald-400 text-white font-bold flex items-center justify-center text-sm shrink-0 overflow-hidden">
                          {applicant.avatar_url ? (
                            <img src={getMediaUrl(applicant.avatar_url)} alt="" className="w-full h-full object-cover" />
                          ) : (
                            <span>{(applicant.name || applicant.email || '?').charAt(0).toUpperCase()}</span>
                          )}
                        </div>
                        <div>
                          <h3 className="text-sm font-bold text-slate-800 leading-tight">
                            {applicant.name || 'Calon Penulis'}
                          </h3>
                          <div className="flex items-center gap-2 mt-0.5 text-xs text-slate-500">
                            <Mail className="w-3 h-3 text-slate-400" />
                            <span>{applicant.email}</span>
                          </div>
                        </div>
                      </div>

                      {/* Status Badge */}
                      <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold shrink-0 ${
                        isApproved
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : isRejected
                          ? 'bg-rose-50 text-rose-700 border border-rose-200'
                          : 'bg-amber-50 text-amber-700 border border-amber-200'
                      }`}>
                        {isApproved ? 'Disetujui' : isRejected ? 'Ditolak' : 'Menunggu Kurasi'}
                      </span>
                    </div>

                    {/* Meta Info */}
                    <div className="p-3 bg-slate-50 rounded-xl space-y-2 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500 flex items-center gap-1.5">
                          <BookOpen className="w-3.5 h-3.5 text-teal-600" />
                          <span>Fokus Niche:</span>
                        </span>
                        <span className="font-semibold text-slate-800">
                          {applicant.primary_niche || '-'}
                        </span>
                      </div>

                      {applicant.phone_number && (
                        <div className="flex items-center justify-between">
                          <span className="text-slate-500 flex items-center gap-1.5">
                            <Phone className="w-3.5 h-3.5 text-teal-600" />
                            <span>WhatsApp:</span>
                          </span>
                          {waLink ? (
                            <a
                              href={waLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-teal-600 hover:text-teal-700 hover:underline flex items-center gap-1 font-semibold"
                            >
                              <span>{applicant.phone_number}</span>
                              <MessageCircle className="w-3 h-3" />
                            </a>
                          ) : (
                            <span className="text-slate-700">{applicant.phone_number}</span>
                          )}
                        </div>
                      )}

                      {applicant.writer_applied_at && (
                        <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1 border-t border-slate-200/60">
                          <span>Diajukan pada:</span>
                          <span>{formatDateTime(applicant.writer_applied_at)}</span>
                        </div>
                      )}
                    </div>

                    {/* Bio / Motivation / Experience */}
                    {applicant.bio && (
                      <p className="text-xs text-slate-600 line-clamp-2 italic">
                        "{applicant.bio}"
                      </p>
                    )}

                    {/* Portfolio Link */}
                    {(applicant.portfolio_url || applicant.writing_sample_url) && (
                      <div className="pt-2 border-t border-slate-100">
                        <span className="text-[11px] font-semibold text-slate-500 block mb-1">
                          Tautan Portofolio / Contoh Tulisan:
                        </span>
                        <a
                          href={applicant.portfolio_url || applicant.writing_sample_url || '#'}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs text-teal-600 hover:text-teal-700 hover:underline font-medium break-all"
                        >
                          <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                          <span>{applicant.portfolio_url || applicant.writing_sample_url}</span>
                        </a>
                      </div>
                    )}

                    {/* Rejection Note if rejected */}
                    {isRejected && applicant.writer_rejection_reason && (
                      <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
                        <span className="font-bold block">Alasan Penolakan:</span>
                        <span>{applicant.writer_rejection_reason}</span>
                      </div>
                    )}
                  </div>

                  {/* Actions for Pending applicants */}
                  {isPending && (
                    <div className="flex items-center gap-2 pt-4 mt-4 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => handleApprove(applicant)}
                        className="flex-1 py-2 px-3 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                        <span>Setujui Penulis</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenReject(applicant)}
                        className="py-2 px-3 bg-slate-100 hover:bg-rose-50 text-slate-700 hover:text-rose-700 border border-slate-200 hover:border-rose-200 rounded-xl text-xs font-semibold transition flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <UserX className="w-3.5 h-3.5" />
                        <span>Tolak</span>
                      </button>
                    </div>
                  )}

                  {/* Option to re-approve if rejected */}
                  {isRejected && (
                    <div className="pt-3 mt-3 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => handleApprove(applicant)}
                        className="w-full py-1.5 px-3 bg-slate-100 hover:bg-teal-50 text-slate-700 hover:text-teal-700 rounded-xl text-xs font-semibold transition flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                        <span>Tinjau Ulang & Setujui</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Modal Tolak Pengajuan */}
      {rejectModalOpen && selectedApplicant && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200">
            <h3 className="text-base font-bold text-slate-800 mb-1">Tolak Pengajuan Penulis</h3>
            <p className="text-xs text-slate-500 mb-4">
              Berikan catatan yang jelas dan membangun untuk {selectedApplicant.name || selectedApplicant.email}.
            </p>

            <form onSubmit={handleConfirmReject} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Alasan Penolakan <span className="text-red-500">*</span>
                </label>
                <textarea
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                  rows={4}
                  placeholder="Contoh: Contoh tulisan pada portofolio belum sesuai dengan fokus edukasi Asisten Guru. Silakan lengkapi contoh modul atau artikel terkait."
                  className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 transition resize-none"
                  required
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRejectModalOpen(false)}
                  disabled={isSubmitting}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold transition cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {isSubmitting ? 'Memproses...' : 'Konfirmasi Tolak'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
};
