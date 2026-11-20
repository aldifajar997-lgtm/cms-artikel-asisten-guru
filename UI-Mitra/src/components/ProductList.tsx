import React, { useState } from 'react';
import {
  Plus,
  PenSquare,
  Trash2,
  Image as ImageIcon,
  Clock,
  Package,
  Eye,
  Archive,
  Search,
  CheckCircle2,
  ExternalLink,
  ChevronRight,
  Loader2,
  Star,
  MessageSquare,
  X,
  Send,
  RotateCcw,
  Sparkles,
  AlertCircle,
  XCircle,
  FileEdit,
  Info,
  RefreshCw,
  FileCheck
} from 'lucide-react';
import { Product, ProductStatus, ProductReview } from '../types';
import { formatCurrency, formatDateTime } from '../utils/dateFormatter';
import { calculateDiscountPercentage } from '../utils/financialCalculations';
import { getMediaUrl } from '../utils/mediaUrl';
import api, { handleApiError } from '../utils/api';
import { useToast } from '../context/ToastContext';
import { useConfirm } from '../context/ConfirmContext';

interface ProductListProps {
  products: Product[];
  hasMore: boolean;
  isLoadingMore: boolean;
  onLoadMore: () => void;
  onSelectProduct: (product: Product) => void;
  onNewProduct: () => void;
  onDeleteProduct: (id: string) => void;
  onArchiveProduct: (id: string) => void;
  onSubmitReview?: (id: string) => Promise<void>;
  onCancelReview?: (id: string) => Promise<void>;
  onRefresh?: () => Promise<void>;
  userRole: string;
  isLoading?: boolean;
  onOpenCurationTab?: (productId?: string) => void;
}

export const ProductList: React.FC<ProductListProps> = ({
  products,
  hasMore,
  isLoadingMore,
  onLoadMore,
  onSelectProduct,
  onNewProduct,
  onDeleteProduct,
  onArchiveProduct,
  onSubmitReview,
  onCancelReview,
  onRefresh,
  userRole,
  isLoading = false,
  onOpenCurationTab,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ProductStatus>('all');
  const [previewLoadingId, setPreviewLoadingId] = useState<string | null>(null);
  const [reviewModalProduct, setReviewModalProduct] = useState<Product | null>(null);
  const [reviewsList, setReviewsList] = useState<ProductReview[]>([]);
  const [isLoadingReviews, setIsLoadingReviews] = useState(false);
  const [submittingReviewId, setSubmittingReviewId] = useState<string | null>(null);
  const [cancellingReviewId, setCancellingReviewId] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [selectedReviewNotes, setSelectedReviewNotes] = useState<{ title: string; notes: string; status: ProductStatus; product: Product } | null>(null);

  const { error: showError, success: showSuccess, info: showInfo } = useToast();
  const { show: showConfirm } = useConfirm();

  const handleRefresh = async () => {
    if (!onRefresh || isRefreshing) return;
    setIsRefreshing(true);
    try {
      await onRefresh();
      showSuccess('Daftar katalog produk berhasil diperbarui.');
    } catch (err) {
      showError(handleApiError(err, 'Gagal menyegarkan katalog produk.'));
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleDirectSubmitReview = async (product: Product) => {
    // Validasi kelayakan sebelum mengajukan kurasi
    const missing: string[] = [];
    if (!product.title || product.title.trim().length === 0) missing.push('Judul Produk');
    if (!product.price || product.price < 10000) missing.push('Harga Jual minimal Rp10.000');
    if (!product.category_id) missing.push('Kategori Produk');
    if (!product.cover_image_key) missing.push('Foto Cover Utama');
    if (!product.file_r2_key) missing.push('Berkas Digital Produk (.zip)');

    if (missing.length > 0) {
      const wantToEdit = await showConfirm(
        'Produk Belum Lengkap',
        `Sebelum mengajukan kurasi, kelengkapan berkas berikut wajib dipenuhi:\n• ${missing.join('\n• ')}\n\nBuka formulir editor produk sekarang untuk melengkapi?`,
        'Buka Editor',
        'Nanti Saja'
      );
      if (wantToEdit) {
        onSelectProduct(product);
      }
      return;
    }

    const confirmed = await showConfirm(
      'Ajukan Kurasi Produk',
      `Ajukan produk "${product.title}" ke antrean kurasi Super Admin?\n\nSetelah diajukan, produk akan dikunci sementara selama proses peninjauan kelayakan mutu dan orisinalitas sebelum tayang di etalase utama Asisten Guru.`,
      'Ajukan Kurasi',
      'Batal'
    );
    if (!confirmed) return;

    if (!onSubmitReview) return;
    try {
      setSubmittingReviewId(product.id);
      await onSubmitReview(product.id);
    } catch (err) {
      // Error sudah ditangani di parent
    } finally {
      setSubmittingReviewId(null);
    }
  };

  const handleDirectCancelReview = async (product: Product) => {
    const confirmed = await showConfirm(
      'Batalkan Pengajuan Kurasi',
      `Batalkan pengajuan kurasi untuk produk "${product.title}"?\n\nStatus produk akan dikembalikan menjadi Draf dan kunci pengeditan akan dibuka kembali sehingga Anda bebas memperbaiki berkas dan data produk.`,
      'Batalkan Pengajuan',
      'Tetap Kurasi',
      true
    );
    if (!confirmed) return;

    if (!onCancelReview) return;
    try {
      setCancellingReviewId(product.id);
      await onCancelReview(product.id);
    } catch (err) {
      // Error sudah ditangani di parent
    } finally {
      setCancellingReviewId(null);
    }
  };

  const handleOpenReviews = async (product: Product) => {
    setReviewModalProduct(product);
    setIsLoadingReviews(true);
    setReviewsList([]);
    try {
      const res = await api.get(`/products/admin/${product.id}/reviews?limit=50`);
      const list = res.data?.data?.reviews || res.data?.reviews || [];
      setReviewsList(list);
    } catch (err) {
      showError(handleApiError(err, 'Gagal memuat ulasan produk'));
    } finally {
      setIsLoadingReviews(false);
    }
  };

  const handlePreviewProduct = async (product: Product) => {
    try {
      setPreviewLoadingId(product.id);
      const res = await api.get(`/products/admin/preview-token/${product.id}`);
      const token = res.data?.data || res.data;
      if (!token) {
        throw new Error('Gagal membuat sesi pratinjau.');
      }
      const previewUrl = `https://asisten-guru.id/toko/preview/${product.id}?token=${encodeURIComponent(token)}`;
      window.open(previewUrl, '_blank', 'noopener,noreferrer');
    } catch (err: any) {
      console.error('Preview product error:', err);
      showError(handleApiError(err) || 'Gagal membuka pratinjau produk.');
    } finally {
      setPreviewLoadingId(null);
    }
  };

  const filteredProducts = products.filter((p) => {
    const matchesSearch = p.title.toLowerCase().includes(searchQuery.toLowerCase()) || 
                          p.slug.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesStatus = statusFilter === 'all' 
      ? true 
      : statusFilter === 'needs_revision'
        ? (p.status === 'needs_revision' || p.status === 'rejected')
        : p.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const getStatusBadge = (status: ProductStatus) => {
    switch (status) {
      case 'published':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-teal-50 text-brand-teal border border-teal-200 shadow-2xs">
            <span className="w-1.5 h-1.5 rounded-full bg-brand-teal animate-pulse" />
            <span>Terbit</span>
          </span>
        );
      case 'pending_review':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 shadow-2xs" title="Produk berada dalam antrean kurasi Super Admin">
            <Clock className="w-3.5 h-3.5 text-indigo-600 animate-spin-slow" />
            <span>Diajukan Kurasi</span>
          </span>
        );
      case 'needs_revision':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-300 shadow-2xs">
            <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            <span>Perlu Revisi</span>
          </span>
        );
      case 'rejected':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200 shadow-2xs">
            <XCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
            <span>Ditolak</span>
          </span>
        );
      case 'archived':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-stone-100 text-stone-600 border border-stone-200 shadow-2xs">
            <Archive className="w-3.5 h-3.5 text-stone-400" />
            <span>Diarsipkan</span>
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-stone-100 text-stone-600 border border-stone-200 shadow-2xs">
            <FileEdit className="w-3.5 h-3.5 text-stone-400" />
            <span>Draf</span>
          </span>
        );
    }
  };

  const publishedCount = products.filter(p => p.status === 'published').length;
  const pendingCount = products.filter(p => p.status === 'pending_review').length;
  const needsRevisionCount = products.filter(p => p.status === 'needs_revision' || p.status === 'rejected').length;
  const draftCount = products.filter(p => p.status === 'draft').length;
  const archivedCount = products.filter(p => p.status === 'archived').length;

  const roles = userRole ? userRole.split(',').map(r => r.trim().toLowerCase()) : [];
  const isAdminOrEditor = roles.includes('super_admin') || roles.includes('super admin') || roles.includes('admin') || roles.includes('editor');

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6 animate-in fade-in duration-300">
      
      {/* Alert Banner jika ada produk menunggu kurasi (Khusus Admin / Super Admin) */}
      {isAdminOrEditor && pendingCount > 0 && onOpenCurationTab && (
        <div className="bg-amber-50 border border-amber-200/80 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-amber-900 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-100 flex items-center justify-center text-amber-600 shrink-0">
              <FileCheck className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-xs sm:text-sm font-bold text-amber-950">
                Terdapat {pendingCount} produk mitra yang menunggu kurasi admin
              </h4>
              <p className="text-[11px] text-amber-700 mt-0.5">
                Buka tab Kurasi Produk untuk memeriksa struktur berkas dan menerbitkan produk ke marketplace.
              </p>
            </div>
          </div>
          <button
            onClick={() => onOpenCurationTab()}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-amber-600 hover:bg-amber-700 active:bg-amber-800 text-white rounded-xl text-xs font-bold shadow-sm transition-all cursor-pointer self-start sm:self-auto shrink-0"
          >
            <FileCheck className="w-4 h-4" />
            <span>Buka Tab Kurasi Produk</span>
            <span className="bg-amber-700 text-amber-100 px-1.5 py-0.2 rounded-full text-[10px]">
              {pendingCount}
            </span>
          </button>
        </div>
      )}
      
      {/* Top Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-stone-900 tracking-tight font-sans flex items-center gap-2">
            <span>Katalog & Etalase Produk Digital</span>
            <span className="text-xs font-bold text-stone-500 bg-stone-100 px-2.5 py-0.5 rounded-full border border-stone-200">
              {products.length} Total
            </span>
          </h1>
          <p className="text-xs sm:text-sm text-stone-500 mt-1">
            Kelola file digital, ajukan kurasi, atur harga jual, dan pantau status produk di etalase Anda.
          </p>
        </div>

        <div className="flex items-center gap-2.5 self-start md:self-auto">
          {onRefresh && (
            <button
              type="button"
              onClick={handleRefresh}
              disabled={isRefreshing}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl text-xs sm:text-sm font-bold border border-stone-200/80 transition-all cursor-pointer disabled:opacity-50"
              title="Perbarui daftar katalog produk dari server"
            >
              <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin text-brand-teal' : 'text-stone-500'}`} />
              <span className="hidden sm:inline">Segarkan</span>
            </button>
          )}

          <button
            onClick={onNewProduct}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-brand-teal hover:bg-brand-teal-light active:bg-brand-teal-dark text-white rounded-xl text-xs sm:text-sm font-bold shadow-md shadow-brand-teal/20 transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah Produk Baru</span>
          </button>
        </div>
      </div>

      {/* Filter Tabs & Search Bar */}
      <div className="bg-white p-4 rounded-3xl border border-stone-200/80 card-shadow flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        
        {/* Status Filter Tabs */}
        <div className="inline-flex flex-wrap p-1 bg-stone-100/80 rounded-2xl border border-stone-200/60 text-xs font-semibold gap-1">
          <button
            type="button"
            onClick={() => setStatusFilter('all')}
            className={`px-3.5 py-1.5 rounded-xl transition ${
              statusFilter === 'all' 
                ? 'bg-white text-stone-900 shadow-xs font-bold' 
                : 'text-stone-500 hover:text-stone-900'
            }`}
          >
            Semua ({products.length})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('published')}
            className={`px-3.5 py-1.5 rounded-xl transition ${
              statusFilter === 'published' 
                ? 'bg-white text-brand-teal shadow-xs font-bold' 
                : 'text-stone-500 hover:text-stone-900'
            }`}
          >
            Terbit ({publishedCount})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('pending_review')}
            className={`px-3.5 py-1.5 rounded-xl transition ${
              statusFilter === 'pending_review' 
                ? 'bg-white text-indigo-700 shadow-xs font-bold' 
                : 'text-stone-500 hover:text-stone-900'
            }`}
          >
            Diajukan Kurasi ({pendingCount})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('needs_revision')}
            className={`px-3.5 py-1.5 rounded-xl transition ${
              statusFilter === 'needs_revision' 
                ? 'bg-white text-amber-700 shadow-xs font-bold' 
                : 'text-stone-500 hover:text-stone-900'
            }`}
          >
            Revisi & Ditolak ({needsRevisionCount})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('draft')}
            className={`px-3.5 py-1.5 rounded-xl transition ${
              statusFilter === 'draft' 
                ? 'bg-white text-stone-900 shadow-xs font-bold' 
                : 'text-stone-500 hover:text-stone-900'
            }`}
          >
            Draf ({draftCount})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('archived')}
            className={`px-3.5 py-1.5 rounded-xl transition ${
              statusFilter === 'archived' 
                ? 'bg-white text-stone-700 shadow-xs font-bold' 
                : 'text-stone-500 hover:text-stone-900'
            }`}
          >
            Diarsipkan ({archivedCount})
          </button>
        </div>

        {/* Search Field */}
        <div className="relative max-w-xs w-full">
          <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari judul produk atau slug..."
            className="w-full pl-9 pr-4 py-2 text-xs border border-stone-200 rounded-xl bg-stone-50/50 focus:bg-white focus:ring-2 focus:ring-brand-teal focus:border-brand-teal transition font-sans placeholder:text-stone-400"
          />
        </div>

      </div>

      {/* Banner Kontekstual Alur Status Produk */}
      {statusFilter === 'pending_review' && (
        <div className="p-4 rounded-2xl bg-indigo-50 border border-indigo-200 text-indigo-950 flex items-start gap-3 animate-in slide-in-from-top-1">
          <div className="w-8 h-8 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0 mt-0.5">
            <Clock className="w-4 h-4" />
          </div>
          <div className="text-xs leading-relaxed">
            <p className="font-bold text-indigo-900">Skema Diajukan Kurasi (Menunggu Peninjauan)</p>
            <p className="text-indigo-800/90 mt-0.5">
              Produk pada tab ini sedang berada di antrean kurasi Super Admin untuk diperiksa mutu berkas digital, orisinalitas, dan kelayakan jual. Selama kurasi, berkas produk terkunci. Jika perlu memperbaiki rincian sebelum ditinjau, gunakan tombol <strong>Batalkan Pengajuan</strong> pada kolom aksi.
            </p>
          </div>
        </div>
      )}

      {statusFilter === 'needs_revision' && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-950 flex items-start gap-3 animate-in slide-in-from-top-1">
          <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0 mt-0.5">
            <AlertCircle className="w-4 h-4" />
          </div>
          <div className="text-xs leading-relaxed">
            <p className="font-bold text-amber-900">Perlu Tindakan Revisi / Pengajuan Ulang</p>
            <p className="text-amber-800/90 mt-0.5">
              Terdapat produk yang memerlukan perbaikan sesuai catatan kurator. Klik <strong>"Baca Catatan"</strong> pada produk terkait atau buka formulir edit, lakukan perbaikan yang diminta, lalu klik tombol <strong>"Kirim Ulang Revisi"</strong> atau tombol ajukan di kolom aksi.
            </p>
          </div>
        </div>
      )}

      {statusFilter === 'draft' && (
        <div className="p-4 rounded-2xl bg-stone-100 border border-stone-200 text-stone-800 flex items-start gap-3 animate-in slide-in-from-top-1">
          <div className="w-8 h-8 rounded-xl bg-stone-200 text-stone-700 flex items-center justify-center shrink-0 mt-0.5">
            <FileEdit className="w-4 h-4" />
          </div>
          <div className="text-xs leading-relaxed">
            <p className="font-bold text-stone-900">Draf Rancangan Produk Digital</p>
            <p className="text-stone-600 mt-0.5">
              Rancangan produk Anda tersimpan aman dan belum dapat dibeli oleh publik. Pastikan judul, harga (min. Rp10.000), foto cover utama, dan file arsip .zip telah lengkap sebelum menekan tombol <strong>Ajukan Kurasi</strong> (ikon pesawat kertas).
            </p>
          </div>
        </div>
      )}

      {statusFilter === 'published' && (
        <div className="p-4 rounded-2xl bg-teal-50 border border-teal-200 text-teal-950 flex items-start gap-3 animate-in slide-in-from-top-1">
          <div className="w-8 h-8 rounded-xl bg-teal-100 text-brand-teal flex items-center justify-center shrink-0 mt-0.5">
            <Sparkles className="w-4 h-4" />
          </div>
          <div className="text-xs leading-relaxed">
            <p className="font-bold text-teal-900">Produk Resmi Terbit di Etalase Toko</p>
            <p className="text-teal-800/90 mt-0.5">
              Produk-produk ini telah lolos kurasi kurator Super Admin dan sedang tayang aktif di etalase toko profil Anda serta marketplace publik Asisten Guru.
            </p>
          </div>
        </div>
      )}

      {/* Products Table Container */}
      <div className="bg-white rounded-3xl border border-stone-200/80 card-shadow overflow-hidden">
        {isLoading ? (
          <div className="p-16 text-center space-y-3">
            <Loader2 className="w-8 h-8 animate-spin text-brand-teal mx-auto" />
            <p className="text-xs text-stone-500 font-medium">Memuat katalog produk...</p>
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-stone-100 mx-auto flex items-center justify-center text-stone-400">
              <Package className="w-6 h-6" />
            </div>
            <h3 className="text-sm font-bold text-stone-800">Tidak ada produk ditemukan</h3>
            <p className="text-xs text-stone-500 max-w-sm mx-auto">
              {searchQuery ? 'Coba ubah kata kunci pencarian Anda.' : 'Anda belum memiliki produk digital pada filter status ini.'}
            </p>
            {!searchQuery && (
              <button
                onClick={onNewProduct}
                className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 bg-brand-teal text-white rounded-xl text-xs font-bold hover:bg-brand-teal-light transition cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Buat Produk Pertama</span>
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-stone-50 border-b border-stone-200/80 text-stone-500 font-semibold">
                <tr>
                  <th className="px-6 py-4">Produk Digital</th>
                  <th className="px-6 py-4 text-right">Harga Jual</th>
                  <th className="px-6 py-4 text-center">Status</th>
                  <th className="px-6 py-4 text-center">Rating & Ulasan</th>
                  <th className="px-6 py-4 text-center">Terjual</th>
                  <th className="px-6 py-4 text-center">Tayangan</th>
                  <th className="px-6 py-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 text-stone-700">
                {filteredProducts.map((product) => (
                  <tr key={product.id} className="hover:bg-stone-50/70 transition group">
                    
                    {/* Produk Info */}
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3.5">
                        <div className="w-12 h-12 rounded-xl bg-stone-100 overflow-hidden shrink-0 border border-stone-200 flex items-center justify-center">
                          {product.cover_image_key ? (
                            <img
                              src={getMediaUrl(product.cover_image_key)}
                              alt={product.title}
                              className="w-full h-full object-cover"
                              onError={(e) => {
                                (e.target as HTMLElement).style.display = 'none';
                              }}
                            />
                          ) : (
                            <ImageIcon className="w-5 h-5 text-stone-400" />
                          )}
                        </div>
                        <div className="min-w-0 max-w-sm">
                          <button
                            onClick={() => onSelectProduct(product)}
                            className="text-xs font-bold text-stone-900 hover:text-brand-teal transition truncate block text-left cursor-pointer"
                          >
                            {product.title}
                          </button>
                          <span className="text-[11px] text-stone-400 block truncate mt-0.5">
                            /{product.slug}
                          </span>
                        </div>
                      </div>
                    </td>

                    {/* Harga Jual */}
                    <td className="px-6 py-4 text-right">
                      <div className="font-extrabold text-stone-900 text-sm">
                        {formatCurrency(product.price)}
                      </div>
                      {product.original_price && product.original_price > product.price && (
                        <div className="flex items-center justify-end gap-1.5 mt-0.5">
                          <span className="text-[11px] text-stone-400 line-through">
                            {formatCurrency(product.original_price)}
                          </span>
                          <span className="inline-flex px-1.5 py-0.2 rounded text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                            -{calculateDiscountPercentage(product.original_price, product.price)}%
                          </span>
                        </div>
                      )}
                    </td>

                    {/* Status Badge */}
                    <td className="px-6 py-4 text-center">
                      <div className="flex flex-col items-center gap-1">
                        {getStatusBadge(product.status)}
                        {product.status === 'pending_review' && product.submitted_for_review_at && (
                          <span className="text-[10px] text-stone-400 font-medium">
                            {formatDateTime(product.submitted_for_review_at)}
                          </span>
                        )}
                        {product.review_notes && (product.status === 'needs_revision' || product.status === 'rejected') && (
                          <button
                            type="button"
                            onClick={() => setSelectedReviewNotes({
                              title: product.title,
                              notes: product.review_notes!,
                              status: product.status,
                              product
                            })}
                            className="inline-flex items-center gap-1 text-[10.5px] font-bold text-amber-800 hover:text-amber-950 bg-amber-100/70 hover:bg-amber-100 px-2 py-0.5 rounded-lg border border-amber-200 transition cursor-pointer"
                            title="Klik untuk membaca catatan dari kurator Super Admin"
                          >
                            <MessageSquare className="w-3 h-3 text-amber-700 shrink-0" />
                            <span>Baca Catatan</span>
                          </button>
                        )}
                      </div>
                    </td>

                    {/* Rating & Ulasan Produk */}
                    <td className="px-6 py-4 text-center">
                      {(product.total_reviews ?? 0) > 0 ? (
                        <button
                          type="button"
                          onClick={() => handleOpenReviews(product)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-amber-50 hover:bg-amber-100/80 text-amber-900 border border-amber-200/80 transition cursor-pointer group/rate"
                          title="Klik untuk membaca ulasan pembeli"
                        >
                          <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-400 shrink-0" />
                          <span className="font-bold text-xs">{(Number(product.average_rating) || 0).toFixed(1)}</span>
                          <span className="text-[10px] text-amber-700/80 underline decoration-amber-300">
                            ({product.total_reviews} ulasan)
                          </span>
                        </button>
                      ) : (
                        <span className="text-[11px] text-stone-400">Belum diulas</span>
                      )}
                    </td>

                    {/* Terjual */}
                    <td className="px-6 py-4 text-center">
                      <span className="inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-800">
                        {product.sales_count || 0} unit
                      </span>
                    </td>

                    {/* Tayangan */}
                    <td className="px-6 py-4 text-center text-stone-600 font-medium">
                      {(product.view_count || 0).toLocaleString('id-ID')}
                    </td>

                    {/* Aksi Buttons */}
                    <td className="px-6 py-4 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        
                        {/* Tombol Ajukan Kurasi Cepat (untuk draft, needs_revision, rejected) */}
                        {onSubmitReview && (product.status === 'draft' || product.status === 'needs_revision' || product.status === 'rejected') && (
                          <button
                            onClick={() => handleDirectSubmitReview(product)}
                            disabled={submittingReviewId === product.id}
                            title={
                              product.status === 'needs_revision' 
                                ? 'Kirim Ulang Revisi Kurasi' 
                                : product.status === 'rejected'
                                  ? 'Ajukan Ulang Kurasi'
                                  : 'Ajukan Kurasi ke Super Admin'
                            }
                            className="p-1.5 text-brand-teal hover:bg-teal-50 rounded-lg transition cursor-pointer disabled:opacity-50"
                          >
                            {submittingReviewId === product.id ? (
                              <Loader2 className="w-4 h-4 animate-spin text-brand-teal" />
                            ) : (
                              <Send className="w-4 h-4 text-brand-teal" />
                            )}
                          </button>
                        )}

                        {/* Tombol Batalkan Pengajuan Kurasi (untuk pending_review) */}
                        {onCancelReview && product.status === 'pending_review' && (
                          <button
                            onClick={() => handleDirectCancelReview(product)}
                            disabled={cancellingReviewId === product.id}
                            title="Batalkan Pengajuan Kurasi (Kembali ke Draf untuk diedit)"
                            className="p-1.5 text-indigo-600 hover:bg-indigo-50 rounded-lg transition cursor-pointer disabled:opacity-50"
                          >
                            {cancellingReviewId === product.id ? (
                              <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
                            ) : (
                              <RotateCcw className="w-4 h-4 text-indigo-600" />
                            )}
                          </button>
                        )}

                        {/* Tombol Langsung Kurasi Berkas untuk Admin */}
                        {isAdminOrEditor && onOpenCurationTab && product.status === 'pending_review' && (
                          <button
                            onClick={() => onOpenCurationTab(product.id)}
                            title="Buka Meja Kurasi untuk Produk Ini"
                            className="p-1.5 text-amber-600 hover:bg-amber-50 rounded-lg transition cursor-pointer"
                          >
                            <FileCheck className="w-4 h-4 text-amber-600" />
                          </button>
                        )}

                        <button
                          onClick={() => handleOpenReviews(product)}
                          title="Lihat Ulasan Pembeli"
                          className="p-1.5 text-stone-500 hover:text-amber-700 hover:bg-amber-50 rounded-lg transition cursor-pointer"
                        >
                          <MessageSquare className="w-4 h-4" />
                        </button>
                        
                        <button
                          onClick={() => handlePreviewProduct(product)}
                          disabled={previewLoadingId === product.id}
                          title="Pratinjau Produk di Toko"
                          className="p-1.5 text-stone-500 hover:text-amber-600 hover:bg-amber-50 rounded-lg transition cursor-pointer disabled:opacity-50"
                        >
                          {previewLoadingId === product.id ? (
                            <Loader2 className="w-4 h-4 animate-spin text-amber-600" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>

                        <button
                          onClick={() => onSelectProduct(product)}
                          title={product.status === 'pending_review' ? 'Lihat Detail Produk (Terkunci Kurasi)' : 'Edit Produk'}
                          className="p-1.5 text-stone-500 hover:text-brand-teal hover:bg-emerald-50 rounded-lg transition cursor-pointer"
                        >
                          <PenSquare className="w-4 h-4" />
                        </button>
                        
                        {product.status !== 'archived' && product.status !== 'pending_review' && (
                          <button
                            onClick={() => onArchiveProduct(product.id)}
                            title="Arsipkan Produk (Sembunyikan dari Toko)"
                            className="p-1.5 text-stone-400 hover:text-amber-600 hover:bg-amber-50 rounded-lg transition cursor-pointer"
                          >
                            <Archive className="w-4 h-4" />
                          </button>
                        )}

                        {product.status === 'draft' && (
                          <button
                            onClick={() => onDeleteProduct(product.id)}
                            title="Hapus Draf Produk"
                            className="p-1.5 text-stone-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>

                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Load More Button */}
        {hasMore && (
          <div className="p-4 border-t border-stone-100 text-center bg-stone-50/50">
            <button
              onClick={onLoadMore}
              disabled={isLoadingMore}
              className="px-5 py-2 text-xs font-bold text-brand-teal hover:bg-white rounded-xl border border-stone-200 transition disabled:opacity-50 cursor-pointer shadow-xs"
            >
              {isLoadingMore ? 'Memuat produk...' : 'Muat Lebih Banyak Produk'}
            </button>
          </div>
        )}
      </div>

      {/* Modal Catatan Kurator Super Admin */}
      {selectedReviewNotes && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-900/50 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl max-w-lg w-full shadow-2xl border border-stone-200 overflow-hidden">
            <div className="p-5 border-b border-stone-100 flex items-center justify-between bg-amber-50/70">
              <div className="flex items-center gap-2 text-amber-900 font-extrabold text-sm">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  {selectedReviewNotes.status === 'rejected' 
                    ? 'Catatan Penolakan Kurator' 
                    : 'Catatan Revisi Kurator Super Admin'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedReviewNotes(null)}
                className="w-8 h-8 rounded-full bg-stone-100 hover:bg-stone-200 text-stone-500 hover:text-stone-800 flex items-center justify-center transition cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            
            <div className="p-6 space-y-4">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400 block mb-1">
                  Nama Produk
                </span>
                <p className="text-xs font-bold text-stone-900 leading-snug">
                  {selectedReviewNotes.title}
                </p>
              </div>

              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-amber-700 block mb-1.5">
                  Arahan Perbaikan dari Kurator:
                </span>
                <div className="p-4 rounded-2xl bg-amber-50/80 border border-amber-200 text-xs text-stone-800 leading-relaxed font-medium">
                  "{selectedReviewNotes.notes}"
                </div>
              </div>

              <p className="text-[11px] text-stone-500">
                Silakan buka formulir produk untuk melakukan perbaikan, lalu ajukan kembali ke antrean kurasi.
              </p>
            </div>

            <div className="p-4 border-t border-stone-100 bg-stone-50 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setSelectedReviewNotes(null)}
                className="px-4 py-2 bg-stone-200 hover:bg-stone-300 text-stone-700 text-xs rounded-xl font-bold transition cursor-pointer"
              >
                Tutup
              </button>
              <button
                type="button"
                onClick={() => {
                  const targetProd = selectedReviewNotes.product;
                  setSelectedReviewNotes(null);
                  onSelectProduct(targetProd);
                }}
                className="px-4.5 py-2 bg-brand-teal hover:bg-brand-teal-light text-white text-xs rounded-xl font-bold shadow-xs transition cursor-pointer flex items-center gap-1.5"
              >
                <PenSquare className="w-3.5 h-3.5" />
                <span>Buka Editor & Perbaiki</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Ulasan Produk Pembeli */}
      {reviewModalProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-900/50 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl max-w-xl w-full max-h-[85vh] flex flex-col shadow-2xl border border-stone-200 overflow-hidden">
            
            {/* Header Modal */}
            <div className="p-6 border-b border-stone-100 flex items-center justify-between bg-stone-50/70">
              <div className="min-w-0 pr-4">
                <div className="flex items-center gap-2 mb-1">
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-900">
                    <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-400" />
                    <span>{(Number(reviewModalProduct.average_rating) || 0).toFixed(1)} / 5.0</span>
                  </span>
                  <span className="text-xs text-stone-500">
                    ({reviewModalProduct.total_reviews || 0} Ulasan)
                  </span>
                </div>
                <h3 className="text-sm font-extrabold text-stone-900 truncate">
                  {reviewModalProduct.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setReviewModalProduct(null)}
                className="w-8 h-8 rounded-full bg-stone-100 hover:bg-stone-200 text-stone-500 hover:text-stone-800 flex items-center justify-center transition cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* List Ulasan */}
            <div className="p-6 overflow-y-auto space-y-4 flex-1">
              {isLoadingReviews ? (
                <div className="py-12 text-center space-y-2">
                  <Loader2 className="w-6 h-6 animate-spin text-brand-teal mx-auto" />
                  <p className="text-xs text-stone-500 font-medium">Mengambil ulasan pembeli...</p>
                </div>
              ) : reviewsList.length === 0 ? (
                <div className="py-12 text-center space-y-2">
                  <div className="w-10 h-10 rounded-2xl bg-stone-100 text-stone-400 flex items-center justify-center mx-auto">
                    <MessageSquare className="w-5 h-5" />
                  </div>
                  <p className="text-xs font-bold text-stone-700">Belum ada ulasan untuk produk ini</p>
                  <p className="text-[11px] text-stone-500 max-w-xs mx-auto">
                    Ulasan dan penilaian bintang dari pembeli terverifikasi akan muncul otomatis di sini setelah pesanan selesai.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-stone-100 space-y-4">
                  {reviewsList.map((rev) => (
                    <div key={rev.id} className="pt-4 first:pt-0 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1">
                          {[1, 2, 3, 4, 5].map((star) => (
                            <Star
                              key={star}
                              className={`w-3.5 h-3.5 ${
                                star <= rev.rating
                                  ? 'text-amber-500 fill-amber-400'
                                  : 'text-stone-200 fill-stone-100'
                              }`}
                            />
                          ))}
                          <span className="text-xs font-bold text-stone-800 ml-1.5">
                            {rev.rating}.0
                          </span>
                        </div>
                        <span className="text-[11px] text-stone-400">
                          {formatDateTime(rev.created_at)}
                        </span>
                      </div>
                      <p className="text-xs text-stone-700 leading-relaxed bg-stone-50/70 p-3 rounded-2xl border border-stone-100">
                        {rev.comment ? rev.comment : <span className="italic text-stone-400">Pembeli tidak meninggalkan komentar tertulis.</span>}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Footer Modal */}
            <div className="p-4 border-t border-stone-100 bg-stone-50 flex items-center justify-between text-xs text-stone-500">
              <span className="text-[11px]">
                Menampilkan ulasan terverifikasi pembeli
              </span>
              <button
                type="button"
                onClick={() => setReviewModalProduct(null)}
                className="px-4 py-2 bg-stone-200 hover:bg-stone-300 text-stone-800 rounded-xl font-bold transition cursor-pointer"
              >
                Tutup
              </button>
            </div>

          </div>
        </div>
      )}

    </div>
  );
};
