import React, { useState, useEffect } from 'react';
import { 
  FileText, Sparkles, BarChart3, MousePointerClick, Layers, DollarSign, 
  Percent, CreditCard, AlertCircle, History, Landmark, X, Package, 
  ShoppingCart, LayoutGrid, Eye, CheckCircle2, Clock, Archive, 
  TrendingUp, Award, Target, ShieldCheck, Activity, HardDrive, Users,
  Gift, Calendar, UserCheck, FileCheck
} from 'lucide-react';
import { UserProfile, ArticleStats, DashboardAnalytics } from '../types';
import api from '../utils/api';
import { useToast } from '../context/ToastContext';
import { ContentTrendChart } from './charts/ContentTrendChart';
import { EarningsBarChart } from './charts/EarningsBarChart';
import { ArticleStatusChart } from './charts/ArticleStatusChart';
import { formatDateTime } from '../utils/dateFormatter';

interface DashboardProps {
  profile: UserProfile;
  stats: ArticleStats;
  onSelectArticle?: (article: any) => void;
  onNavigateTab?: (tab: string) => void;
}

interface EarningsSummary {
  total_transactions: number;
  total_gross: number;
  total_admin_fee: number;
  total_net: number;
  pending_payout: number;
  processing_payout: number;
  paid_out: number;
  pending_count: number;
  processing_count: number;
  transferred_count: number;
}

interface FeePolicyOverride {
  id: string;
  label: string;
  fee_bps: number;
  valid_from: string;
  valid_until: string | null;
  waive_disbursement_fee: boolean;
}

interface FeePolicy {
  id: string;
  fee_bps: number;
  fee_percent: string;
  creator_share_percent: string;
  min_fee: number | null;
  max_fee: number | null;
  min_withdrawal_amount: number;
  min_product_price: number;
  bank_disbursement_fee: number;
  override: FeePolicyOverride | null;
  midtrans?: {
    payer: string;
    payer_label: string;
    qris_rate_bps: number;
    qris_rate_percent: string;
    va_fee: number;
    note: string;
  };
  note?: string | null;
  effective_from?: string;
}

interface WithdrawalRequest {
  id: string;
  amount: number;
  bank_details: string;
  status: 'pending' | 'completed' | 'rejected';
  created_at: string;
  processed_at: string | null;
  admin_note: string | null;
  transfer_receipt_url: string | null;
}

type DashboardViewTab = 'executive' | 'editorial' | 'writer' | 'seller' | 'partnership' | 'all';

export const Dashboard: React.FC<DashboardProps> = ({ 
  profile, 
  stats: fallbackStats,
  onSelectArticle,
  onNavigateTab 
}) => {
  const { success, error: showError } = useToast();
  
  // Real Analytics State
  const [analytics, setAnalytics] = useState<DashboardAnalytics | null>(null);
  const [loadingAnalytics, setLoadingAnalytics] = useState<boolean>(true);
  
  // Peran Pengguna
  const roles = profile.role ? profile.role.split(',').map(r => r.trim().toLowerCase()) : [];
  const isSuperAdmin = roles.includes('super admin') || roles.includes('super_admin');
  const isAdmin = isSuperAdmin || roles.includes('admin');
  const isPureEditor = !isAdmin && roles.includes('editor');
  const isEditor = isAdmin || roles.includes('editor');
  const isPartnershipManager = isAdmin;
  const isSeller = false;
  const isWriter = true;

  // Menentukan tab awal yang paling relevan secara otomatis sesuai peran (Smart Role Default)
  const getInitialTab = (): DashboardViewTab => {
    if (isSuperAdmin || isAdmin) return 'executive';
    if (isPureEditor || isEditor) return 'editorial';
    return 'writer';
  };

  const [activeTab, setActiveTab] = useState<DashboardViewTab>(getInitialTab);

  // Earnings & Withdrawal State
  const [summary, setSummary] = useState<EarningsSummary | null>(null);
  const [feePolicy, setFeePolicy] = useState<FeePolicy | null>(null);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRequest[]>([]);
  const [loadingEarnings, setLoadingEarnings] = useState(false);
  
  // Withdrawal Modal State
  const [showWithdrawModal, setShowWithdrawModal] = useState(false);
  const [bankDetails, setBankDetails] = useState('');
  const [submittingWithdraw, setSubmittingWithdraw] = useState(false);

  useEffect(() => {
    fetchRealAnalytics();
  }, [profile.role]);

  // Sesuaikan tab otomatis jika profil role berubah
  useEffect(() => {
    setActiveTab(getInitialTab());
  }, [profile.role]);

  const fetchRealAnalytics = async () => {
    setLoadingAnalytics(true);
    try {
      const res = await api.get('/dashboard/analytics');
      if (res.data?.data) {
        setAnalytics(res.data.data);
      }
    } catch (err) {
      console.error('Failed to fetch dashboard analytics', err);
    } finally {
      setLoadingAnalytics(false);
    }
  };

  const fetchEarningsData = async () => {
    setLoadingEarnings(true);
    try {
      const summaryRes = await api.get('/earnings/summary');
      if (summaryRes.data?.summary) {
        setSummary(summaryRes.data.summary);
      }
      if (summaryRes.data?.current_fee_policy) {
        setFeePolicy(summaryRes.data.current_fee_policy);
      }
      
      const withdrawalsRes = await api.get('/earnings/withdrawals');
      if (withdrawalsRes.data?.data) {
        setWithdrawals(withdrawalsRes.data.data);
      }
    } catch (err) {
      console.error('Failed to fetch earnings data', err);
    } finally {
      setLoadingEarnings(false);
    }
  };

  const handleWithdrawSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bankDetails.trim() || bankDetails.length < 5) {
      showError('Detail rekening tidak valid. Harap isi dengan lengkap (Misal: BCA 1234567 a/n Budi)');
      return;
    }

    setSubmittingWithdraw(true);
    try {
      await api.post('/earnings/withdrawals', { bank_details: bankDetails });
      success('Permintaan penarikan dana berhasil diajukan!');
      setShowWithdrawModal(false);
      setBankDetails('');
      fetchEarningsData();
      fetchRealAnalytics();
    } catch (err: any) {
      console.error('Withdrawal error', err);
      showError(err.response?.data?.message || 'Gagal mengajukan penarikan dana.');
    } finally {
      setSubmittingWithdraw(false);
    }
  };

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0 }).format(amount);
  };

  const formatDate = (dateString: string) => {
    return formatDateTime(dateString, true, false);
  };

  const formatPromoDate = (dateStr: string | null) => {
    if (!dateStr) return 'Permanen (Tanpa Batas Waktu)';
    try {
      const utcNormalized = dateStr.includes('T') ? dateStr : dateStr.replace(' ', 'T') + 'Z';
      const d = new Date(utcNormalized);
      if (isNaN(d.getTime())) return dateStr;
      return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) + ' ' +
        d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) + ' WIB';
    } catch {
      return dateStr;
    }
  };

  const getPromoRemainingDays = (validUntil: string | null) => {
    if (!validUntil) return null;
    try {
      const utcNormalized = validUntil.includes('T') ? validUntil : validUntil.replace(' ', 'T') + 'Z';
      const target = new Date(utcNormalized).getTime();
      if (isNaN(target)) return null;
      const now = new Date().getTime();
      const diffMs = target - now;
      if (diffMs <= 0) return 'Berakhir hari ini';
      const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
      if (diffDays === 1) return 'Tersisa 1 hari lagi';
      return `Tersisa ${diffDays} hari lagi`;
    } catch {
      return null;
    }
  };

  // Safe fallback statistics
  const articleData = analytics?.articles || {
    total_articles: fallbackStats.totalArticles,
    published_count: fallbackStats.publishedCount,
    draft_count: fallbackStats.draftCount,
    total_words: fallbackStats.totalWords,
    avg_words: Math.round(fallbackStats.totalWords / Math.max(1, fallbackStats.totalArticles)),
    avg_score: fallbackStats.avgScore,
    avg_geo_score: fallbackStats.avgGeoScore,
    total_views: fallbackStats.totalViews || 0,
    status_distribution: [
      { name: 'Terpublikasi', value: fallbackStats.publishedCount, color: '#0d9488' },
      { name: 'Draf', value: fallbackStats.draftCount, color: '#94a3b8' }
    ],
    trend: [],
    top_articles: []
  };

  const productData = analytics?.products || {
    total_products: 0,
    published_count: 0,
    draft_count: 0,
    pending_review_count: 0,
    revision_count: 0,
    archived_count: 0,
    total_views: 0,
    total_sales: summary?.total_transactions || 0,
    avg_price: 0,
    total_gross_revenue: summary?.total_gross || 0,
    total_net_revenue: summary?.total_net || 0,
    pending_payout: summary?.pending_payout || 0,
    paid_out: summary?.paid_out || 0,
    status_distribution: [
      { name: 'Terpublikasi', value: 0, color: '#10b981' },
      { name: 'Draf', value: 0, color: '#f59e0b' },
      { name: 'Diarsipkan', value: 0, color: '#94a3b8' }
    ],
    trend: [],
    top_products: []
  };

  const overviewData = analytics?.overview || {
    total_content: articleData.total_articles + productData.total_products,
    total_views: articleData.total_views + productData.total_views,
    total_sales: productData.total_sales,
    total_earnings: productData.total_net_revenue
  };

  const executiveMetrics = analytics?.executive_metrics;
  const editorialDesk = analytics?.editorial_desk;
  const creatorGoals = analytics?.creator_goals;
  const sellerMetrics = analytics?.seller_metrics;

  return (
    <div className="max-w-[90rem] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-8 animate-in fade-in duration-500">
      
      {/* --- Welcome Banner Berbasis Peran --- */}
      <div className="bg-gradient-to-r from-teal-800 via-slate-900 to-slate-950 rounded-3xl p-6 sm:p-8 text-white shadow-xl shadow-slate-950/20 relative overflow-hidden border border-teal-900/40">
        <div className="absolute top-0 right-0 p-8 opacity-10 pointer-events-none">
          <Sparkles className="w-48 h-48" />
        </div>
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-teal-500/20 border border-teal-400/30 text-teal-200 text-xs font-semibold mb-3">
              {isAdmin && <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />}
              {isEditor && !isAdmin && <Award className="w-3.5 h-3.5 text-indigo-400" />}
              {!isAdmin && !isEditor && <Target className="w-3.5 h-3.5 text-teal-400" />}
              
              <span>
                {isAdmin 
                  ? 'Panel Eksekutif & Manajemen Platform' 
                  : isEditor 
                    ? 'Meja Redaksi & Quality Governance' 
                    : 'Studio Kreator Jurnalistik'}
              </span>
            </div>

            <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight mb-2">
              Selamat datang, {profile.name ? profile.name.split(' ')[0] : 'Kreator'}! 👋
            </h1>
            <p className="text-slate-300 text-xs sm:text-sm max-w-2xl leading-relaxed">
              {isAdmin 
                ? 'Pantau kesehatan platform, performa artikel, dan koordinasi antrean editorial seluruh media.'
                : isEditor 
                  ? 'Tinjau draf penulis, pantau produktivitas redaksi, dan jaga standar kualitas SEO konten.'
                  : 'Fokus pada pencapaian target menulis bulanan dan tingkatkan jangkauan pembaca setia Anda.'}
            </p>
          </div>

          {/* Quick Info Box di Kanan Banner */}
          <div className="flex md:flex-col items-center md:items-end justify-between gap-2 bg-white/5 border border-white/10 px-4 py-3 rounded-2xl backdrop-blur-sm self-start md:self-auto">
            <span className="text-[11px] text-slate-300 font-medium">Peran Terverifikasi:</span>
            <span className="text-xs font-bold text-teal-300 uppercase tracking-wider bg-teal-950/60 px-2.5 py-1 rounded-lg border border-teal-500/30">
              {profile.role || 'Member'}
            </span>
          </div>
        </div>
      </div>

      {/* --- Role-Tailored Navigation Switcher --- */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-3 sm:p-4 rounded-2xl border border-slate-200/80 shadow-sm">
        <div className="flex items-center gap-2">
          <div className="w-9 h-9 rounded-xl bg-teal-50 flex items-center justify-center text-teal-600 shrink-0">
            <BarChart3 className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-800 leading-tight">Navigasi Sudut Pandang Peran</h2>
            <p className="text-xs text-slate-500">Pilih perspektif dashboard yang disesuaikan dengan wewenang Anda</p>
          </div>
        </div>

        <div className="inline-flex flex-wrap p-1 bg-slate-100/80 rounded-xl border border-slate-200/80 text-xs font-semibold gap-1">
          {/* Opsi Tab Super Admin & Admin */}
          {isAdmin && (
            <button 
              type="button"
              onClick={() => setActiveTab('executive')}
              className={`px-3.5 py-1.5 rounded-lg transition-all flex items-center gap-1.5 ${
                activeTab === 'executive' 
                  ? 'bg-white text-teal-800 shadow-sm font-bold' 
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" /> Eksekutif
            </button>
          )}

          {/* Opsi Tab Editor / Redaktur */}
          {isEditor && (
            <button 
              type="button"
              onClick={() => setActiveTab('editorial')}
              className={`px-3.5 py-1.5 rounded-lg transition-all flex items-center gap-1.5 ${
                activeTab === 'editorial' 
                  ? 'bg-white text-teal-800 shadow-sm font-bold' 
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Award className="w-3.5 h-3.5 text-indigo-600" /> Meja Redaksi
            </button>
          )}

          {/* Opsi Tab Kemitraan & Kurasi Produk (Admin & Super Admin) */}
          {isPartnershipManager && (
            <button 
              type="button"
              onClick={() => setActiveTab('partnership')}
              className={`px-3.5 py-1.5 rounded-lg transition-all flex items-center gap-1.5 ${
                activeTab === 'partnership' 
                  ? 'bg-white text-teal-800 shadow-sm font-bold' 
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Package className="w-3.5 h-3.5 text-amber-600" /> Produk & Kurasi
            </button>
          )}

          {/* Opsi Tab Penulis */}
          {isWriter && (
            <button 
              type="button"
              onClick={() => setActiveTab('writer')}
              className={`px-3.5 py-1.5 rounded-lg transition-all flex items-center gap-1.5 ${
                activeTab === 'writer' 
                  ? 'bg-white text-teal-800 shadow-sm font-bold' 
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Target className="w-3.5 h-3.5 text-teal-600" /> Studio Penulis
            </button>
          )}


          {/* Opsi Ringkasan Global (Semua) */}
          {!isPureEditor && (
            <button 
              type="button"
              onClick={() => setActiveTab('all')}
              className={`px-3.5 py-1.5 rounded-lg transition-all flex items-center gap-1.5 ${
                activeTab === 'all' 
                  ? 'bg-white text-teal-800 shadow-sm font-bold' 
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" /> Ringkasan Global
            </button>
          )}
        </div>
      </div>

      {/* ==================================================================== */}
      {/* VIEW 1: SUPER ADMIN & MANAJEMEN (EXECUTIVE COCKPIT)                  */}
      {/* ==================================================================== */}
      {activeTab === 'executive' && isAdmin && (
        <div className="space-y-6 animate-in fade-in duration-300">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-slate-800 flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-emerald-600" /> Ringkasan Keuangan Platform & Ekosistem
            </h3>
            <span className="text-xs text-slate-500 font-medium">Data real-time seluruh sistem</span>
          </div>

          {/* 4 Kartu Metrik Eksekutif */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm flex flex-col justify-between">
              <div>
                <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1 flex items-center gap-1.5">
                  <CreditCard className="w-3.5 h-3.5 text-emerald-600" /> Omset Platform (GMV)
                </p>
                <p className="text-2xl font-black text-slate-900">
                  {formatCurrency(executiveMetrics?.total_gross_gmv || 0)}
                </p>
              </div>
              <p className="text-[11px] text-emerald-600 font-medium mt-2">Seluruh transaksi sukses</p>
            </div>

            <div className="bg-emerald-50/70 p-5 rounded-2xl border border-emerald-100 shadow-sm flex flex-col justify-between">
              <div>
                <p className="text-[11px] font-bold text-emerald-700 uppercase tracking-wider mb-1 flex items-center gap-1.5">
                  <Percent className="w-3.5 h-3.5 text-emerald-700" /> Pendapatan Platform
                </p>
                <p className="text-2xl font-black text-emerald-800">
                  {formatCurrency(executiveMetrics?.total_platform_fee_collected || 0)}
                </p>
              </div>
              <p className="text-[11px] text-emerald-600 font-medium mt-2">Akumulasi potongan admin</p>
            </div>

            <div className="bg-amber-50/70 p-5 rounded-2xl border border-amber-100 shadow-sm flex flex-col justify-between">
              <div>
                <p className="text-[11px] font-bold text-amber-700 uppercase tracking-wider mb-1 flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 text-amber-700" /> Kewajiban Payout
                </p>
                <p className="text-2xl font-black text-amber-800">
                  {formatCurrency(executiveMetrics?.total_pending_seller_payout || 0)}
                </p>
              </div>
              <p className="text-[11px] text-amber-600 font-medium mt-2">Saldo seller yang belum ditarik</p>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm flex flex-col justify-between">
              <div>
                <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-indigo-600" /> Ekosistem Kreator
                </p>
                <p className="text-2xl font-black text-slate-900">
                  {executiveMetrics?.total_users_count || 0}
                </p>
              </div>
              <p className="text-[11px] text-indigo-600 font-medium mt-2">
                {executiveMetrics?.active_authors_count || 0} Penulis • {executiveMetrics?.active_sellers_count || 0} Seller
              </p>
            </div>
          </div>

          {/* Status Sinkronisasi & Infrastruktur */}
          <div className="bg-slate-900 text-white p-5 rounded-2xl shadow-sm border border-slate-800 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0 border border-emerald-500/30">
                <Activity className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-sm font-bold flex items-center gap-2">
                  Status S2S Hub Sync Queue 
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-950 text-emerald-400 border border-emerald-800">
                    🟢 Normal & Sinkron
                  </span>
                </h4>
                <p className="text-xs text-slate-400">Sinkronisasi pembayaran otomatis berjalan setiap 15 menit melalui Cloudflare Worker Cron.</p>
              </div>
            </div>

            <div className="flex items-center gap-4 text-xs font-semibold text-slate-300">
              <div className="flex items-center gap-1.5 bg-slate-800 px-3 py-1.5 rounded-lg border border-slate-700">
                <HardDrive className="w-3.5 h-3.5 text-teal-400" />
                <span>{executiveMetrics?.total_media_count || 0} Aset Media di Cloudflare R2</span>
              </div>
            </div>
          </div>

          {/* Grafik Gabungan: Artikel vs Pendapatan */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <ContentTrendChart 
              title="Volume Aktivitas Publikasi Platform"
              data={articleData.trend} 
              loading={loadingAnalytics} 
            />
            <EarningsBarChart 
              title="Tren Penjualan Produk Platform"
              data={productData.trend} 
              loading={loadingAnalytics} 
            />
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* VIEW 2: EDITOR-IN-CHIEF / REDAKTUR (EDITORIAL DESK)                 */}
      {/* ==================================================================== */}
      {activeTab === 'editorial' && isEditor && (
        <div className="space-y-6 animate-in fade-in duration-300">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-slate-800 flex items-center gap-2">
              <Award className="w-5 h-5 text-indigo-600" /> Meja Redaksi & Manajemen Kualitas Konten
            </h3>
            <span className="text-xs text-slate-500 font-medium">Tata kelola penerbitan artikel</span>
          </div>

          {/* 4 Kartu Metrik Redaksi */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-indigo-50/70 p-4 rounded-xl border border-indigo-100 shadow-sm flex items-center space-x-3">
              <div className="w-10 h-10 rounded-lg bg-indigo-100 flex items-center justify-center text-indigo-600 shrink-0">
                <Clock className="w-4 h-4" />
              </div>
              <div>
                <p className="text-[10px] font-semibold text-indigo-600 uppercase tracking-wider">Antrean Kurasi</p>
                <p className="text-lg font-bold text-indigo-900 leading-tight">{editorialDesk?.pending_drafts_count || 0}</p>
                <p className="text-[10px] text-indigo-500 font-medium">Perlu kurasi redaksi</p>
              </div>
            </div>

            <div className="bg-white p-4 rounded-xl border border-slate-100 shadow-sm flex items-center space-x-3">
              <div className="w-10 h-10 rounded-lg bg-teal-50 flex items-center justify-center text-teal-600 shrink-0">
                <FileText className="w-4 h-4" />
              </div>
              <div>
                <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Artikel Terbit</p>
                <p className="text-lg font-bold text-slate-800 leading-tight">{articleData.published_count}</p>
                <p className="text-[10px] text-teal-600 font-medium">Aktif dibaca publik</p>
              </div>
            </div>

            <div className="bg-white p-4 rounded-xl border border-slate-100 shadow-sm flex items-center space-x-3">
              <div className="w-10 h-10 rounded-lg bg-emerald-50 flex items-center justify-center text-emerald-600 shrink-0">
                <Sparkles className="w-4 h-4" />
              </div>
              <div>
                <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Rata-rata SEO Redaksi</p>
                <p className="text-lg font-bold text-slate-800 leading-tight">{articleData.avg_score} / 100</p>
                <p className="text-[10px] text-emerald-600 font-medium">Standar optimasi</p>
              </div>
            </div>

            <div className="bg-white p-4 rounded-xl border border-slate-100 shadow-sm flex items-center space-x-3">
              <div className="w-10 h-10 rounded-lg bg-sky-50 flex items-center justify-center text-sky-600 shrink-0">
                <Eye className="w-4 h-4" />
              </div>
              <div>
                <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Total Pembaca</p>
                <p className="text-lg font-bold text-slate-800 leading-tight">{articleData.total_views.toLocaleString('id-ID')}</p>
                <p className="text-[10px] text-sky-600 font-medium">Tayangan kumulatif</p>
              </div>
            </div>
          </div>

          {/* Antrean Kurasi & Leaderboard Penulis (Side by Side) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            
            {/* Widget 1: Antrean Kurasi Redaksi */}
            <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm flex flex-col justify-between">
              <div>
                <h4 className="text-sm font-bold text-slate-800 mb-3 flex items-center gap-2">
                  <Clock className="w-4 h-4 text-amber-500" /> Antrean Artikel yang Menunggu Kurasi
                </h4>
                {editorialDesk?.pending_review_queue && editorialDesk.pending_review_queue.length > 0 ? (
                  <div className="divide-y divide-slate-100">
                    {editorialDesk.pending_review_queue.map((item) => (
                      <div 
                        key={item.id} 
                        onClick={() => onSelectArticle ? onSelectArticle(item) : onNavigateTab?.('list-artikel')}
                        className="py-2.5 px-2 -mx-2 rounded-xl flex items-center justify-between gap-3 hover:bg-indigo-50/70 cursor-pointer transition-all group"
                        title="Klik untuk membuka dan mengkurasi naskah ini"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <p className="text-xs font-bold text-slate-900 group-hover:text-indigo-600 transition-colors truncate">{item.title}</p>
                            {item.is_revision_update && (
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 shrink-0">
                                Pembaruan Terbit
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-400 flex items-center gap-2 mt-0.5">
                            <span>Oleh: <strong className="text-slate-600">{item.author_name || 'Penulis'}</strong></span>
                            <span>•</span>
                            <span>{item.word_count || 0} kata</span>
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="inline-flex px-2 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                            SEO: {item.seo_score || 0}
                          </span>
                          <span className="text-[11px] font-semibold text-indigo-600 group-hover:underline">
                            Kurasi &rarr;
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-center py-8 text-slate-400 text-xs bg-slate-50 rounded-xl">
                    Semua artikel yang diajukan telah selesai dikurasi. Kerja bagus tim redaksi!
                  </div>
                )}
              </div>
            </div>

            {/* Widget 2: Leaderboard Produktivitas Penulis */}
            <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm flex flex-col justify-between">
              <div>
                <h4 className="text-sm font-bold text-slate-800 mb-3 flex items-center gap-2">
                  <Award className="w-4 h-4 text-indigo-600" /> Penulis Paling Produktif (Leaderboard)
                </h4>
                {editorialDesk?.author_leaderboard && editorialDesk.author_leaderboard.length > 0 ? (
                  <div className="divide-y divide-slate-100">
                    {editorialDesk.author_leaderboard.map((author, idx) => (
                      <div key={author.author_id} className="py-2.5 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-extrabold ${
                            idx === 0 ? 'bg-amber-100 text-amber-800' : idx === 1 ? 'bg-slate-200 text-slate-700' : 'bg-slate-100 text-slate-500'
                          }`}>
                            {idx + 1}
                          </span>
                          <div>
                            <p className="text-xs font-bold text-slate-900">{author.author_name}</p>
                            <p className="text-[11px] text-slate-400">{author.total_words.toLocaleString('id-ID')} kata diproduksi</p>
                          </div>
                        </div>
                        <div className="text-right">
                          <span className="text-xs font-extrabold text-teal-700">{author.published_count} Terbit</span>
                          <p className="text-[10px] text-slate-400">Avg SEO: {author.avg_seo_score}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-center py-8 text-slate-400 text-xs bg-slate-50 rounded-xl">
                    Belum ada data artikel terbit dari para penulis.
                  </div>
                )}
              </div>
            </div>

          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2">
              <ContentTrendChart 
                title="Tren Penerbitan Konten Editorial"
                data={articleData.trend} 
                loading={loadingAnalytics} 
              />
            </div>
            <div className="lg:col-span-1">
              <ArticleStatusChart 
                title="Rasio Status Naskah Redaksi"
                data={articleData.status_distribution}
                loading={loadingAnalytics}
              />
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* VIEW: MANAGER KEMITRAAN & PRODUK (PARTNERSHIP & PRODUCT DESK)        */}
      {/* ==================================================================== */}
      {activeTab === 'partnership' && isPartnershipManager && (
        <div className="space-y-6 animate-in fade-in duration-300">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-slate-800 flex items-center gap-2">
              <UserCheck className="w-5 h-5 text-teal-600" /> Meja Kemitraan & Kurasi Produk Marketplace
            </h3>
            <span className="text-xs text-slate-500 font-medium">Tata kelola verifikasi mitra seller & kurasi modul</span>
          </div>

          {/* 4 Kartu Metrik Kemitraan & Produk */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-amber-50/70 p-4 rounded-xl border border-amber-100 shadow-sm flex items-center space-x-3">
              <div className="w-10 h-10 rounded-lg bg-amber-100 flex items-center justify-center text-amber-700 shrink-0">
                <Clock className="w-4 h-4" />
              </div>
              <div>
                <p className="text-[10px] font-semibold text-amber-700 uppercase tracking-wider">Antrean Produk</p>
                <p className="text-lg font-bold text-amber-900 leading-tight">
                  {analytics?.partnership_desk?.pending_products_count ?? productData.pending_review_count ?? 0}
                </p>
                <p className="text-[10px] text-amber-600 font-medium">Perlu kurasi mutu</p>
              </div>
            </div>

            <div className="bg-teal-50/70 p-4 rounded-xl border border-teal-100 shadow-sm flex items-center space-x-3">
              <div className="w-10 h-10 rounded-lg bg-teal-100 flex items-center justify-center text-teal-700 shrink-0">
                <UserCheck className="w-4 h-4" />
              </div>
              <div>
                <p className="text-[10px] font-semibold text-teal-700 uppercase tracking-wider">Verifikasi Seller</p>
                <p className="text-lg font-bold text-teal-900 leading-tight">
                  {analytics?.partnership_desk?.pending_sellers_count ?? 0}
                </p>
                <p className="text-[10px] text-teal-600 font-medium">Calon mitra antre</p>
              </div>
            </div>

            <div className="bg-emerald-50/70 p-4 rounded-xl border border-emerald-100 shadow-sm flex items-center space-x-3">
              <div className="w-10 h-10 rounded-lg bg-emerald-100 flex items-center justify-center text-emerald-700 shrink-0">
                <Users className="w-4 h-4" />
              </div>
              <div>
                <p className="text-[10px] font-semibold text-emerald-700 uppercase tracking-wider">Seller Terverifikasi</p>
                <p className="text-lg font-bold text-emerald-900 leading-tight">
                  {analytics?.partnership_desk?.active_sellers_count ?? 0}
                </p>
                <p className="text-[10px] text-emerald-600 font-medium">Mitra resmi aktif</p>
              </div>
            </div>

            <div className="bg-sky-50/70 p-4 rounded-xl border border-sky-100 shadow-sm flex items-center space-x-3">
              <div className="w-10 h-10 rounded-lg bg-sky-100 flex items-center justify-center text-sky-700 shrink-0">
                <Package className="w-4 h-4" />
              </div>
              <div>
                <p className="text-[10px] font-semibold text-sky-700 uppercase tracking-wider">Produk Terbit</p>
                <p className="text-lg font-bold text-sky-900 leading-tight">
                  {productData.published_count}
                </p>
                <p className="text-[10px] text-sky-600 font-medium">Etalase Hub aktif</p>
              </div>
            </div>
          </div>

          {/* Antrean Verifikasi Seller & Antrean Kurasi Produk (Side by Side) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            
            {/* Widget 1: Antrean Verifikasi Seller Baru */}
            <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-3">
                  <h4 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                    <UserCheck className="w-4 h-4 text-teal-600" /> Pengajuan Kemitraan Seller Baru
                  </h4>
                  <button 
                    onClick={() => onNavigateTab?.('persetujuan-seller')}
                    className="text-xs font-semibold text-teal-700 hover:underline cursor-pointer"
                  >
                    Buka Semua &rarr;
                  </button>
                </div>
                {analytics?.partnership_desk?.pending_sellers_queue && analytics.partnership_desk.pending_sellers_queue.length > 0 ? (
                  <div className="divide-y divide-slate-100">
                    {analytics.partnership_desk.pending_sellers_queue.map((seller) => (
                      <div 
                        key={seller.id} 
                        onClick={() => onNavigateTab?.('persetujuan-seller')}
                        className="py-3 px-2 -mx-2 rounded-xl flex items-center justify-between gap-3 hover:bg-teal-50/60 cursor-pointer transition-all group"
                        title="Klik untuk meninjau dan verifikasi data seller ini"
                      >
                        <div className="min-w-0 flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl bg-teal-100 text-teal-800 flex items-center justify-center text-xs font-bold shrink-0">
                            {seller.name ? seller.name.slice(0, 2).toUpperCase() : 'SE'}
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-900 group-hover:text-teal-700 transition-colors truncate">
                              {seller.store_name || seller.name || 'Calon Mitra'}
                            </p>
                            <p className="text-[11px] text-slate-400 truncate">
                              {seller.email} • {seller.primary_niche || 'Materi Pendidikan'}
                            </p>
                          </div>
                        </div>
                        <span className="text-[11px] font-semibold text-teal-700 group-hover:underline shrink-0">
                          Tinjau &rarr;
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-center py-8 text-slate-400 text-xs bg-slate-50 rounded-xl">
                    Semua pendaftaran calon seller telah diverifikasi. Antrean bersih!
                  </div>
                )}
              </div>
            </div>

            {/* Widget 2: Antrean Kurasi Produk Digital */}
            <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-3">
                  <h4 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                    <FileCheck className="w-4 h-4 text-amber-600" /> Antrean Produk Menunggu Kurasi
                  </h4>
                  <button 
                    onClick={() => onNavigateTab?.('kurasi-produk')}
                    className="text-xs font-semibold text-teal-700 hover:underline cursor-pointer"
                  >
                    Buka Semua &rarr;
                  </button>
                </div>
                {analytics?.partnership_desk?.pending_products_queue && analytics.partnership_desk.pending_products_queue.length > 0 ? (
                  <div className="divide-y divide-slate-100">
                    {analytics.partnership_desk.pending_products_queue.map((prod) => (
                      <div 
                        key={prod.id} 
                        onClick={() => onNavigateTab?.('kurasi-produk')}
                        className="py-3 px-2 -mx-2 rounded-xl flex items-center justify-between gap-3 hover:bg-amber-50/60 cursor-pointer transition-all group"
                        title="Klik untuk membuka ruang kurasi produk ini"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 group-hover:text-teal-700 transition-colors truncate">
                            {prod.title}
                          </p>
                          <p className="text-[11px] text-slate-400 truncate mt-0.5">
                            Oleh: <strong className="text-slate-600">{prod.store_name || prod.author_name || 'Mitra'}</strong> • {formatCurrency(prod.price || 0)}
                          </p>
                        </div>
                        <span className="text-[11px] font-semibold text-amber-700 group-hover:underline shrink-0">
                          Kurasi &rarr;
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-center py-8 text-slate-400 text-xs bg-slate-50 rounded-xl">
                    Tidak ada produk dalam antrean kurasi. Semua produk siap tayang!
                  </div>
                )}
              </div>
            </div>

          </div>

          {/* Tren Produk & Distribusi Mutu Marketplace */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <EarningsBarChart 
              title="Aktivitas Volume Transaksi Marketplace"
              data={productData.trend} 
              loading={loadingAnalytics} 
            />
            <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm flex flex-col justify-between">
              <div>
                <h4 className="text-sm font-bold text-slate-800 mb-4 flex items-center gap-2">
                  <Package className="w-4 h-4 text-teal-600" /> Status Katalog Produk Platform
                </h4>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="p-3 bg-teal-50 rounded-xl border border-teal-100">
                    <p className="text-slate-500 text-[11px]">Terpublikasi</p>
                    <p className="text-lg font-bold text-teal-800 mt-1">{productData.published_count}</p>
                  </div>
                  <div className="p-3 bg-amber-50 rounded-xl border border-amber-100">
                    <p className="text-slate-500 text-[11px]">Menunggu Kurasi</p>
                    <p className="text-lg font-bold text-amber-800 mt-1">{productData.pending_review_count || 0}</p>
                  </div>
                  <div className="p-3 bg-rose-50 rounded-xl border border-rose-100">
                    <p className="text-slate-500 text-[11px]">Perlu Revisi / Ditolak</p>
                    <p className="text-lg font-bold text-rose-800 mt-1">{productData.revision_count || 0}</p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                    <p className="text-slate-500 text-[11px]">Diarsipkan</p>
                    <p className="text-lg font-bold text-slate-800 mt-1">{productData.archived_count || 0}</p>
                  </div>
                </div>
              </div>

              <div className="mt-4 pt-4 border-t border-slate-100 flex items-center justify-between text-xs">
                <span className="text-slate-500">Aksi Cepat:</span>
                <div className="flex items-center gap-2">
                  <button 
                    onClick={() => onNavigateTab?.('kurasi-produk')}
                    className="px-3 py-1.5 bg-teal-600 hover:bg-teal-700 text-white font-bold rounded-lg transition cursor-pointer"
                  >
                    Buka Kurasi Produk
                  </button>
                  <button 
                    onClick={() => onNavigateTab?.('persetujuan-seller')}
                    className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-white font-bold rounded-lg transition cursor-pointer"
                  >
                    Verifikasi Seller
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* VIEW 3: PENULIS / KREATOR KONTEN (CREATOR STUDIO)                    */}
      {/* ==================================================================== */}
      {activeTab === 'writer' && isWriter && (
        <div className="space-y-6 animate-in fade-in duration-300">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-slate-800 flex items-center gap-2">
              <Target className="w-5 h-5 text-teal-600" /> Target Pencapaian & Performa Karya Saya
            </h3>
            <span className="text-xs text-slate-500 font-medium">Bulan Berjalan ({new Date().toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })})</span>
          </div>

          {/* Widget Progress Bar Target Bulanan Penulis */}
          {creatorGoals && (
            <div className="bg-gradient-to-r from-teal-50 to-indigo-50 p-5 rounded-2xl border border-teal-100 shadow-sm">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
                <div>
                  <h4 className="text-sm font-bold text-teal-900 flex items-center gap-1.5">
                    <Target className="w-4 h-4 text-teal-600" /> Progres Target Menulis Bulan Ini
                  </h4>
                  <p className="text-xs text-slate-600">Disinkronkan dengan preferensi profil penulis Anda</p>
                </div>
                <span className="text-xs font-bold text-teal-700 bg-teal-100 px-3 py-1 rounded-full self-start sm:self-auto">
                  Minimal {creatorGoals.target_min_words} kata / artikel
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <div className="flex justify-between text-xs font-semibold text-slate-700 mb-1.5">
                    <span>Target Artikel: {creatorGoals.articles_published_this_month} / {creatorGoals.monthly_article_goal} terbit</span>
                    <span className="text-teal-700 font-bold">{creatorGoals.article_goal_percentage}%</span>
                  </div>
                  <div className="w-full bg-slate-200/80 rounded-full h-3 overflow-hidden">
                    <div 
                      className="bg-teal-600 h-3 rounded-full transition-all duration-500" 
                      style={{ width: `${creatorGoals.article_goal_percentage}%` }}
                    ></div>
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-xs font-semibold text-slate-700 mb-1.5">
                    <span>Target Kata: {creatorGoals.words_written_this_month.toLocaleString('id-ID')} / {creatorGoals.monthly_word_goal.toLocaleString('id-ID')} kata</span>
                    <span className="text-indigo-700 font-bold">{creatorGoals.word_goal_percentage}%</span>
                  </div>
                  <div className="w-full bg-slate-200/80 rounded-full h-3 overflow-hidden">
                    <div 
                      className="bg-indigo-600 h-3 rounded-full transition-all duration-500" 
                      style={{ width: `${creatorGoals.word_goal_percentage}%` }}
                    ></div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 5 Kartu Metrik Penulis Pribadi */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="bg-white p-4 rounded-xl border border-slate-100 shadow-sm flex items-center space-x-3">
              <div className="w-10 h-10 rounded-lg bg-teal-50 flex items-center justify-center text-teal-600 shrink-0">
                <FileText className="w-4 h-4" />
              </div>
              <div>
                <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Artikel Saya</p>
                <p className="text-lg font-bold text-slate-800 leading-tight">{articleData.total_articles}</p>
                <p className="text-[10px] text-teal-600 font-medium">{articleData.published_count} Terbit</p>
              </div>
            </div>

            <div className="bg-white p-4 rounded-xl border border-slate-100 shadow-sm flex items-center space-x-3">
              <div className="w-10 h-10 rounded-lg bg-teal-50 flex items-center justify-center text-teal-600 shrink-0">
                <Sparkles className="w-4 h-4" />
              </div>
              <div>
                <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Skor Kualitas</p>
                <p className="text-lg font-bold text-slate-800 leading-tight">S:{articleData.avg_score} <span className="text-slate-300">|</span> G:{articleData.avg_geo_score}</p>
                <p className="text-[10px] text-teal-600 font-medium">SEO & GEO Kualitas</p>
              </div>
            </div>

            <div className="bg-white p-4 rounded-xl border border-slate-100 shadow-sm flex items-center space-x-3">
              <div className="w-10 h-10 rounded-lg bg-teal-50 flex items-center justify-center text-teal-600 shrink-0">
                <BarChart3 className="w-4 h-4" />
              </div>
              <div>
                <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Total Kata</p>
                <p className="text-lg font-bold text-slate-800 leading-tight">{articleData.total_words.toLocaleString('id-ID')}</p>
                <p className="text-[10px] text-teal-600 font-medium">~{articleData.avg_words} kata / artikel</p>
              </div>
            </div>

            <div className="bg-white p-4 rounded-xl border border-slate-100 shadow-sm flex items-center space-x-3">
              <div className="w-10 h-10 rounded-lg bg-teal-50 flex items-center justify-center text-teal-600 shrink-0">
                <MousePointerClick className="w-4 h-4" />
              </div>
              <div>
                <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Pembaca Karya</p>
                <p className="text-lg font-bold text-slate-800 leading-tight">{articleData.total_views.toLocaleString('id-ID')}</p>
                <p className="text-[10px] text-teal-600 font-medium">Pengunjung</p>
              </div>
            </div>

            <div className="bg-white p-4 rounded-xl border border-slate-100 shadow-sm flex items-center space-x-3">
              <div className="w-10 h-10 rounded-lg bg-slate-100 flex items-center justify-center text-slate-500 shrink-0">
                <Layers className="w-4 h-4" />
              </div>
              <div>
                <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Draf Pengerjaan</p>
                <p className="text-lg font-bold text-slate-800 leading-tight">{articleData.draft_count}</p>
                <p className="text-[10px] text-slate-400 font-medium">Belum terbit</p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2">
              <ContentTrendChart 
                title="Tren Pembaca Tulisan Saya (6 Bulan)"
                data={articleData.trend} 
                loading={loadingAnalytics} 
              />
            </div>
            <div className="lg:col-span-1">
              <ArticleStatusChart 
                title="Rasio Status Naskah Saya"
                data={articleData.status_distribution}
                loading={loadingAnalytics}
              />
            </div>
          </div>

          {/* Tabel 5 Artikel Saya Paling Banyak Dilihat */}
          <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm">
            <h3 className="text-sm font-bold text-slate-800 mb-4 flex items-center gap-2">
              <Eye className="w-4 h-4 text-teal-600" /> 5 Artikel Saya Paling Populer
            </h3>
            {articleData.top_articles && articleData.top_articles.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 font-semibold">
                    <tr>
                      <th className="px-4 py-3">Judul Artikel</th>
                      <th className="px-4 py-3 text-center">Skor SEO</th>
                      <th className="px-4 py-3 text-center">Skor GEO</th>
                      <th className="px-4 py-3 text-right">Tayangan</th>
                      <th className="px-4 py-3 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700">
                    {articleData.top_articles.map((art) => (
                      <tr key={art.id} className="hover:bg-slate-50/80 transition">
                        <td className="px-4 py-3 font-semibold text-slate-900 max-w-md truncate">{art.title}</td>
                        <td className="px-4 py-3 text-center">
                          <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold bg-teal-50 text-teal-700">
                            {art.seo_score || 0}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700">
                            {art.geo_score || 0}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right font-bold text-slate-800">
                          {(art.view_count || 0).toLocaleString('id-ID')}
                        </td>
                        <td className="px-4 py-3 text-center">
                          {art.status === 'published' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800">
                              <CheckCircle2 className="w-3 h-3" /> Terbit
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-600">
                              <Clock className="w-3 h-3" /> Draf
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="text-center py-8 text-slate-400 text-xs bg-slate-50 rounded-xl">
                Belum ada data artikel. Publikasikan karya pertama Anda hari ini!
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* VIEW 4: SELLER (MERCHANT CENTER & PUSAT NIAGA)                      */}
      {/* ==================================================================== */}
      {activeTab === 'seller' && isSeller && (
        <div className="space-y-6 animate-in fade-in duration-300">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-slate-800 flex items-center gap-2">
              <Package className="w-5 h-5 text-amber-600" /> Pusat Niaga & Konversi Produk Digital
            </h3>
            <span className="text-xs text-slate-500 font-medium">Performa katalog & penjualan produk</span>
          </div>

          {/* Banner Promo Komisi Khusus Mitra (Jika Sedang Aktif) */}
          {feePolicy?.override ? (
            <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-emerald-600 via-teal-700 to-indigo-900 p-6 text-white shadow-lg shadow-emerald-900/20 border border-emerald-400/30">
              <div className="absolute -top-12 -right-12 w-48 h-48 rounded-full bg-white/10 blur-2xl pointer-events-none"></div>
              <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-black bg-amber-400 text-slate-950 uppercase tracking-wide shadow-sm">
                      <Sparkles className="w-3.5 h-3.5 text-amber-950 fill-amber-950" /> Promo Komisi Spesial Aktif
                    </span>
                    {getPromoRemainingDays(feePolicy.override.valid_until) && (
                      <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold bg-white/20 backdrop-blur-md text-white border border-white/20">
                        <Clock className="w-3.5 h-3.5 text-amber-300" />
                        {getPromoRemainingDays(feePolicy.override.valid_until)}
                      </span>
                    )}
                  </div>
                  <h4 className="text-xl font-black tracking-tight text-white flex items-center gap-2">
                    {feePolicy.override.label}
                  </h4>
                  <p className="text-xs text-emerald-100 max-w-xl leading-relaxed">
                    Selamat! Akun Anda mendapatkan perlakuan komisi khusus. Nikmati potongan platform super hemat dan maksimalkan penghasilan produk digital Anda selama periode promo berlangsung.
                  </p>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 shrink-0">
                  <div className="bg-white/10 backdrop-blur-md border border-white/15 rounded-xl p-3 text-center">
                    <p className="text-[10px] font-bold text-emerald-200 uppercase tracking-wider">Potongan Platform</p>
                    <p className="text-2xl font-black text-amber-300">{feePolicy.fee_percent}</p>
                    <p className="text-[10px] text-emerald-200">Standar: 15%</p>
                  </div>
                  <div className="bg-white/10 backdrop-blur-md border border-white/15 rounded-xl p-3 text-center">
                    <p className="text-[10px] font-bold text-emerald-200 uppercase tracking-wider">Hak Bersih Anda</p>
                    <p className="text-2xl font-black text-white">{feePolicy.creator_share_percent}</p>
                    <p className="text-[10px] text-emerald-200">Dari harga jual</p>
                  </div>
                  <div className="col-span-2 sm:col-span-1 bg-white/10 backdrop-blur-md border border-white/15 rounded-xl p-3 text-center flex flex-col justify-center">
                    <p className="text-[10px] font-bold text-emerald-200 uppercase tracking-wider">Biaya Transfer WD</p>
                    <p className={`text-base font-black ${feePolicy.override.waive_disbursement_fee ? 'text-amber-300' : 'text-white'}`}>
                      {feePolicy.override.waive_disbursement_fee ? 'GRATIS' : 'Rp 2.500'}
                    </p>
                    <p className="text-[10px] text-emerald-200">
                      {feePolicy.override.waive_disbursement_fee ? 'Bebas biaya' : 'Per penarikan'}
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-4 pt-4 border-t border-white/15 flex flex-wrap items-center justify-between text-xs text-emerald-100/90 gap-2">
                <span className="flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-amber-300" />
                  Masa Berlaku Promo: <strong>{formatPromoDate(feePolicy.override.valid_until)}</strong>
                </span>
                <span className="text-[11px] text-emerald-200 italic">
                  *Setelah periode promo berakhir, skema komisi otomatis kembali ke tarif standar platform.
                </span>
              </div>
            </div>
          ) : (
            <div className="bg-slate-50 border border-slate-200/80 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between text-xs text-slate-600 gap-2">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                <span>Skema Tarif Platform Aktif: <strong>{feePolicy?.fee_percent || '15%'}</strong> (Hak Anda: <strong>{feePolicy?.creator_share_percent || '85%'}</strong>)</span>
              </div>
              <span className="text-slate-400 text-[11px]">Biaya transfer penarikan dana: Rp 2.500 / transaksi</span>
            </div>
          )}

          {/* 4 Kartu Metrik Merchant */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm flex items-center space-x-4">
              <div className="w-12 h-12 rounded-xl bg-amber-50 flex items-center justify-center text-amber-600 shrink-0">
                <Package className="w-6 h-6" />
              </div>
              <div>
                <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Total Produk</p>
                <p className="text-2xl font-extrabold text-slate-800 leading-tight">{productData.total_products}</p>
                <p className="text-[11px] text-emerald-600 font-medium">{productData.published_count} Terpublikasi</p>
              </div>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm flex items-center space-x-4">
              <div className="w-12 h-12 rounded-xl bg-emerald-50 flex items-center justify-center text-emerald-600 shrink-0">
                <ShoppingCart className="w-6 h-6" />
              </div>
              <div>
                <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Unit Terjual</p>
                <p className="text-2xl font-extrabold text-slate-800 leading-tight">{productData.total_sales}</p>
                <p className="text-[11px] text-emerald-600 font-medium">Transaksi Berhasil</p>
              </div>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm flex items-center space-x-4">
              <div className="w-12 h-12 rounded-xl bg-indigo-50 flex items-center justify-center text-indigo-600 shrink-0">
                <TrendingUp className="w-6 h-6" />
              </div>
              <div>
                <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Konversi (CVR)</p>
                <p className="text-2xl font-extrabold text-slate-800 leading-tight">{sellerMetrics?.conversion_rate || 0}%</p>
                <p className="text-[11px] text-indigo-600 font-medium">Pembeli vs Tayangan</p>
              </div>
            </div>

            <div className="bg-emerald-50/70 p-5 rounded-2xl border border-emerald-100 shadow-sm flex items-center space-x-4">
              <div className="w-12 h-12 rounded-xl bg-emerald-100 flex items-center justify-center text-emerald-700 shrink-0">
                <DollarSign className="w-6 h-6" />
              </div>
              <div>
                <p className="text-[11px] font-bold text-emerald-700 uppercase tracking-wider">Pendapatan Bersih</p>
                <p className="text-2xl font-black text-emerald-800 leading-tight">{formatCurrency(productData.total_net_revenue)}</p>
                <p className="text-[11px] text-emerald-600 font-medium">Hak bersih seller</p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2">
              <EarningsBarChart 
                title="Tren Penjualan Produk Saya (6 Bulan)"
                data={productData.trend} 
                loading={loadingAnalytics} 
              />
            </div>
            <div className="lg:col-span-1">
              <ArticleStatusChart 
                title="Rasio Status Produk"
                data={productData.status_distribution}
                loading={loadingAnalytics}
              />
            </div>
          </div>

          {/* Tabel 5 Produk Unggulan */}
          <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm">
            <h3 className="text-sm font-bold text-slate-800 mb-4 flex items-center gap-2">
              <Package className="w-4 h-4 text-emerald-600" /> 5 Produk Digital Terlaris Saya
            </h3>
            {productData.top_products && productData.top_products.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 font-semibold">
                    <tr>
                      <th className="px-4 py-3">Nama Produk Digital</th>
                      <th className="px-4 py-3 text-right">Harga Satuan</th>
                      <th className="px-4 py-3 text-center">Terjual</th>
                      <th className="px-4 py-3 text-right">Tayangan</th>
                      <th className="px-4 py-3 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700">
                    {productData.top_products.map((prod) => (
                      <tr key={prod.id} className="hover:bg-slate-50/80 transition">
                        <td className="px-4 py-3 font-semibold text-slate-900 max-w-md truncate">{prod.title}</td>
                        <td className="px-4 py-3 text-right font-bold text-slate-800">{formatCurrency(prod.price)}</td>
                        <td className="px-4 py-3 text-center">
                          <span className="inline-flex px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                            {prod.sales_count || 0} unit
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right font-medium text-slate-600">{(prod.view_count || 0).toLocaleString('id-ID')}</td>
                        <td className="px-4 py-3 text-center">
                          {prod.status === 'published' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800">
                              <CheckCircle2 className="w-3 h-3" /> Terbit
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800">
                              <Clock className="w-3 h-3" /> Draf
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="text-center py-8 text-slate-400 text-xs bg-slate-50 rounded-xl">
                Belum ada produk digital yang dibuat. Tambahkan produk Anda di menu Produk!
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* VIEW 5: RINGKASAN GLOBAL (ALL / MULTI-ROLE)                         */}
      {/* ==================================================================== */}
      {activeTab === 'all' && (
        <div className="space-y-6 animate-in fade-in duration-300">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm flex items-center space-x-4">
              <div className="w-12 h-12 rounded-xl bg-teal-50 flex items-center justify-center text-teal-600 shrink-0">
                <LayoutGrid className="w-6 h-6" />
              </div>
              <div>
                <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Total Konten</p>
                <p className="text-2xl font-extrabold text-slate-800 leading-tight">{overviewData.total_content}</p>
                <p className="text-[11px] text-teal-600 font-medium">{articleData.total_articles} Artikel • {productData.total_products} Produk</p>
              </div>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm flex items-center space-x-4">
              <div className="w-12 h-12 rounded-xl bg-sky-50 flex items-center justify-center text-sky-600 shrink-0">
                <MousePointerClick className="w-6 h-6" />
              </div>
              <div>
                <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Total Tayangan</p>
                <p className="text-2xl font-extrabold text-slate-800 leading-tight">{overviewData.total_views.toLocaleString('id-ID')}</p>
                <p className="text-[11px] text-sky-600 font-medium">Pengunjung Website</p>
              </div>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm flex items-center space-x-4">
              <div className="w-12 h-12 rounded-xl bg-emerald-50 flex items-center justify-center text-emerald-600 shrink-0">
                <ShoppingCart className="w-6 h-6" />
              </div>
              <div>
                <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Total Penjualan</p>
                <p className="text-2xl font-extrabold text-slate-800 leading-tight">{overviewData.total_sales}</p>
                <p className="text-[11px] text-emerald-600 font-medium">Transaksi Produk</p>
              </div>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm flex items-center space-x-4">
              <div className="w-12 h-12 rounded-xl bg-amber-50 flex items-center justify-center text-amber-600 shrink-0">
                <DollarSign className="w-6 h-6" />
              </div>
              <div>
                <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Pendapatan Bersih</p>
                <p className="text-2xl font-extrabold text-slate-800 leading-tight">{formatCurrency(overviewData.total_earnings)}</p>
                <p className="text-[11px] text-amber-600 font-medium">Saldo Hak Seller</p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <ContentTrendChart 
              title="Tren Aktivitas Artikel (6 Bulan)"
              data={articleData.trend} 
              loading={loadingAnalytics} 
            />
            <EarningsBarChart 
              title="Tren Pendapatan Produk (6 Bulan)"
              data={productData.trend} 
              loading={loadingAnalytics} 
            />
          </div>
          
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <ArticleStatusChart 
              title="Rasio Status Konten Artikel"
              data={articleData.status_distribution}
              loading={loadingAnalytics}
            />
            <ArticleStatusChart 
              title="Rasio Status Katalog Produk"
              data={productData.status_distribution}
              loading={loadingAnalytics}
            />
          </div>
        </div>
      )}

      {/* --- PANEL SALDO & PENARIKAN DANA SELLER (Bagi Pengguna dengan Peran Seller) --- */}
      {isSeller && (
        <div className="space-y-6 pt-4 border-t border-slate-200/80">
          <div className="flex flex-col sm:flex-row justify-between sm:items-end gap-3 mb-2">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold text-slate-800 tracking-tight flex items-center gap-2">
                  <DollarSign className="w-5 h-5 text-emerald-600" /> Ringkasan Keuangan & Saldo Penjualan
                </h2>
                {feePolicy?.override && (
                  <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-300">
                    <Sparkles className="w-3 h-3 text-emerald-700" /> Promo {feePolicy.fee_percent}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500">Kelola saldo hak seller dan ajukan penarikan dana ke rekening Anda</p>
            </div>
            {summary && summary.pending_payout >= 10000 && (
              <button 
                type="button"
                onClick={() => setShowWithdrawModal(true)}
                className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2.5 rounded-xl font-bold text-xs shadow-sm shadow-emerald-700/20 transition flex items-center gap-2 self-start sm:self-auto"
              >
                <Landmark className="w-4 h-4" /> Tarik Dana ({formatCurrency(summary.pending_payout)})
              </button>
            )}
          </div>

          {loadingEarnings ? (
            <div className="animate-pulse flex space-x-4"><div className="h-24 bg-slate-200 rounded-xl w-full"></div></div>
          ) : summary ? (
            <div className="grid grid-cols-2 md:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5 gap-3">
              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col justify-center">
                <p className="text-slate-500 text-[10px] sm:text-xs font-semibold uppercase tracking-wider mb-1 flex items-center gap-1">
                  <CreditCard className="w-4 h-4" /> Omset Kotor
                </p>
                <p className="text-lg sm:text-xl font-bold text-slate-800">{formatCurrency(summary.total_gross)}</p>
                <p className="text-[10px] text-slate-400 mt-1">{summary.total_transactions} sukses</p>
              </div>

              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col justify-center">
                <p className="text-slate-500 text-[10px] sm:text-xs font-semibold uppercase tracking-wider mb-1 flex items-center gap-1">
                  <Percent className="w-4 h-4" /> Biaya Admin
                </p>
                <p className="text-lg sm:text-xl font-bold text-rose-600">-{formatCurrency(summary.total_admin_fee)}</p>
                <p className="text-[10px] text-slate-400 mt-1">
                  {feePolicy?.override ? `Tarif promo aktif ${feePolicy.fee_percent}` : 'Biaya platform'}
                </p>
              </div>

              <div className="bg-emerald-50 p-4 rounded-xl border border-emerald-100 shadow-sm flex flex-col justify-center">
                <p className="text-emerald-700 text-[10px] sm:text-xs font-semibold uppercase tracking-wider mb-1 flex items-center gap-1">
                  <DollarSign className="w-4 h-4" /> Bersih (Net)
                </p>
                <p className="text-lg sm:text-xl font-bold text-emerald-800">{formatCurrency(summary.total_net)}</p>
                <p className="text-[10px] text-emerald-600 mt-1">Total hak seller</p>
              </div>

              <div className={`p-4 rounded-xl border shadow-sm flex flex-col justify-center ${summary.pending_payout > 0 ? 'bg-amber-50 border-amber-200' : 'bg-white border-slate-200'}`}>
                <p className="text-slate-600 text-[10px] sm:text-xs font-semibold uppercase tracking-wider mb-1 flex items-center gap-1">
                  <AlertCircle className="w-4 h-4" /> Saldo Dapat Ditarik
                </p>
                <p className="text-lg sm:text-xl font-bold text-slate-800">{formatCurrency(summary.pending_payout)}</p>
                <p className="text-[10px] text-slate-500 mt-1">{summary.pending_count} transaksi</p>
              </div>

              {summary.processing_payout > 0 && (
                <div className="bg-blue-50 p-4 rounded-xl border border-blue-200 shadow-sm flex flex-col justify-center">
                  <p className="text-blue-700 text-[10px] sm:text-xs font-semibold uppercase tracking-wider mb-1 flex items-center gap-1">
                    <History className="w-4 h-4" /> Sedang Diproses
                  </p>
                  <p className="text-lg sm:text-xl font-bold text-blue-800">{formatCurrency(summary.processing_payout)}</p>
                  <p className="text-[10px] text-blue-600 mt-1">Menunggu transfer</p>
                </div>
              )}
            </div>
          ) : (
            <div className="bg-white p-6 rounded-xl border border-slate-200 text-center text-slate-500 text-xs">
              Belum ada data pendapatan. Mulai publikasikan produk untuk mendapatkan penghasilan!
            </div>
          )}
        </div>
      )}

      {/* --- Riwayat Penarikan Dana --- */}
      {isSeller && withdrawals.length > 0 && (
        <div>
          <h3 className="text-base font-bold text-slate-800 mb-3 flex items-center gap-2">
            <History className="w-4 h-4 text-slate-500" /> Riwayat Penarikan Dana
          </h3>
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                  <tr>
                    <th className="px-4 py-3">Tanggal Pengajuan</th>
                    <th className="px-4 py-3 text-right">Jumlah (Rp)</th>
                    <th className="px-4 py-3">Tujuan Transfer</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Catatan Admin</th>
                    <th className="px-4 py-3">Bukti Transfer</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {withdrawals.map((w) => (
                    <tr key={w.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3">{formatDate(w.created_at)}</td>
                      <td className="px-4 py-3 text-right font-bold text-slate-800">{formatCurrency(w.amount)}</td>
                      <td className="px-4 py-3 text-slate-600">{w.bank_details}</td>
                      <td className="px-4 py-3">
                        {w.status === 'pending' && <span className="inline-flex px-2 py-0.5 rounded bg-amber-100 text-amber-700 text-[10px] font-bold">Diproses</span>}
                        {w.status === 'completed' && <span className="inline-flex px-2 py-0.5 rounded bg-emerald-100 text-emerald-700 text-[10px] font-bold">Selesai</span>}
                        {w.status === 'rejected' && <span className="inline-flex px-2 py-0.5 rounded bg-rose-100 text-rose-700 text-[10px] font-bold">Ditolak</span>}
                      </td>
                      <td className="px-4 py-3 text-slate-500 text-[11px]">{w.admin_note || '-'}</td>
                      <td className="px-4 py-3">
                        {w.transfer_receipt_url ? (
                          <a href={w.transfer_receipt_url} target="_blank" rel="noreferrer" className="text-teal-600 hover:underline font-semibold">
                            Lihat Bukti
                          </a>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* --- Modal Withdrawal --- */}
      {showWithdrawModal && summary && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="p-4 border-b border-slate-100 flex justify-between items-center bg-slate-50">
              <h3 className="font-bold text-slate-800 flex items-center gap-2"><Landmark className="w-5 h-5 text-emerald-600" /> Tarik Dana Pendapatan</h3>
              <button onClick={() => setShowWithdrawModal(false)} className="text-slate-400 hover:text-slate-600"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-6">
              <div className="bg-emerald-50 rounded-lg p-4 mb-3 border border-emerald-100 text-center">
                <p className="text-xs text-emerald-700 mb-1 font-medium">Total Saldo yang Akan Ditarik</p>
                <p className="text-2xl font-extrabold text-emerald-700">{formatCurrency(summary.pending_payout)}</p>
              </div>

              {feePolicy?.override?.waive_disbursement_fee ? (
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 mb-4 flex items-center gap-2.5 text-xs text-amber-900">
                  <Gift className="w-4 h-4 text-amber-600 shrink-0" />
                  <p>
                    <strong>Fasilitas Promo Aktif:</strong> Bebas biaya transfer antar bank! Saldo Anda akan ditransfer <strong>utuh tanpa potongan Rp 2.500</strong>.
                  </p>
                </div>
              ) : (
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 mb-4 flex items-center gap-2.5 text-xs text-slate-600">
                  <Landmark className="w-4 h-4 text-slate-500 shrink-0" />
                  <p>
                    Biaya administrasi transfer antar-bank: <strong>Rp 2.500</strong> (akan dipotong otomatis dari transfer penarikan).
                  </p>
                </div>
              )}

              <form onSubmit={handleWithdrawSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Informasi Rekening Tujuan</label>
                  <textarea 
                    required
                    value={bankDetails}
                    onChange={(e) => setBankDetails(e.target.value)}
                    placeholder="Contoh: Bank BCA 123456789 a/n Nama Lengkap Anda"
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-teal-500 h-24 resize-none"
                  ></textarea>
                  <p className="text-[11px] text-slate-500 mt-1">Pastikan nama pemilik rekening sesuai dengan identitas Anda.</p>
                </div>

                <div className="flex justify-end gap-3 pt-4 border-t border-slate-100">
                  <button type="button" onClick={() => setShowWithdrawModal(false)} className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg">Batal</button>
                  <button type="submit" disabled={submittingWithdraw} className="px-5 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg disabled:opacity-50">
                    {submittingWithdraw ? 'Mengajukan...' : 'Ajukan Penarikan'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
