import React, { useState, useMemo, useEffect } from 'react';
import api from '../utils/api';
import {
  Search,
  Filter,
  Plus,
  PenSquare,
  Eye,
  Trash2,
  Copy,
  Sparkles,
  Layers,
  FileText,
  Clock,
  CheckCircle2,
  Calendar,
  BarChart3,
  Image as ImageIcon,
  MousePointerClick,
  AlertCircle
} from 'lucide-react';
import { Article, Category, ArticleStatus, UserProfile, ArticleStats } from '../types';
import { formatDateTime } from '../utils/dateFormatter';

interface ArticleListProps {
  articles: Article[];
  categories: Category[];
  profile: UserProfile;
  stats: ArticleStats;
  hasMore: boolean;
  isLoadingMore: boolean;
  onLoadMore: () => void;
  onFilterChange: (filters: { search: string; categoryId: string; status: string; sort: string }) => void;
  onSelectArticle: (article: Article) => void;
  onNewArticle: () => void;
  onDeleteArticle: (id: string) => void;
  onDuplicateArticle: (article: Article) => void;
  onPreviewArticle: (article: Article) => void;
}

export const ArticleList: React.FC<ArticleListProps> = ({
  articles,
  categories,
  profile,
  stats,
  hasMore,
  isLoadingMore,
  onLoadMore,
  onFilterChange,
  onSelectArticle,
  onNewArticle,
  onDeleteArticle,
  onDuplicateArticle,
  onPreviewArticle,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedStatus, setSelectedStatus] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'score' | 'words'>('newest');

  useEffect(() => {
    const timeoutId = setTimeout(() => {
      onFilterChange({
        search: searchQuery,
        categoryId: selectedCategory,
        status: selectedStatus,
        sort: sortBy
      });
    }, 500);
    return () => clearTimeout(timeoutId);
  }, [searchQuery, selectedCategory, selectedStatus, sortBy]);

  const getCategoryName = (catId: string) => {
    return categories.find((c) => c.id === catId)?.name || 'Umum';
  };

  const userRoles = profile.role ? profile.role.split(',').map(r => r.trim().toLowerCase()) : [];
  const isSuperAdmin = userRoles.includes('super admin') || userRoles.includes('super_admin');
  const isAdmin = userRoles.includes('admin');
  const isEditor = userRoles.includes('editor');
  const isEditorOrAdmin = isSuperAdmin || isAdmin || isEditor;
  const isWriter = userRoles.includes('writer') || userRoles.includes('penulis');

  const getStatusBadge = (status: ArticleStatus) => {
    switch (status) {
      case 'published':
        return (
          <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-teal-50 text-teal-700 border border-teal-200">
            <span className="w-1.5 h-1.5 rounded-full bg-teal-500" />
            <span>Terbit</span>
          </span>
        );
      case 'pending_review':
      case 'review':
        return (
          <span className="inline-flex items-center space-x-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
            <span>Menunggu Kurasi</span>
          </span>
        );
      case 'revision':
        return (
          <span className="inline-flex items-center space-x-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200">
            <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
            <span>Perlu Revisi</span>
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-600 border border-slate-200">
            <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
            <span>Draft</span>
          </span>
        );
    }
  };

  const getActiveRevisionBadge = (article: Article) => {
    if (article.status !== 'published' || !article.activeRevisionStatus) return null;
    switch (article.activeRevisionStatus) {
      case 'pending_review':
        return (
          <span className="inline-flex items-center space-x-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
            <span>Pembaruan Menunggu Kurasi</span>
          </span>
        );
      case 'revision_requested':
        return (
          <span className="inline-flex items-center space-x-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200">
            <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
            <span>Perlu Pembaruan</span>
          </span>
        );
      case 'draft':
        return (
          <span className="inline-flex items-center space-x-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
            <span className="w-1.5 h-1.5 rounded-full bg-indigo-500" />
            <span>Draf Pembaruan</span>
          </span>
        );
      default:
        return null;
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Top Banner & Quick Metrics */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-800 tracking-tight">
            List Artikel yang Pernah Dibuat
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            {isEditor 
              ? 'Kurasi, evaluasi standar SEO/GEO, dan publikasikan artikel yang diajukan oleh penulis.' 
              : 'Kelola, edit, dan pantau performa skor SEO seluruh konten yang telah Anda tulis.'}
          </p>
        </div>

        <button
          onClick={onNewArticle}
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-teal-600 hover:bg-teal-700 active:bg-teal-800 text-white rounded-xl text-sm font-semibold shadow-lg shadow-teal-600/20 transition-all cursor-pointer self-start md:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Buat Artikel Baru</span>
        </button>
      </div>

      {/* Banner Khusus Kurasi untuk Editor / Admin */}
      {isEditorOrAdmin && (stats.pendingCurationCount || 0) > 0 && (
        <div className="bg-gradient-to-r from-amber-50 to-orange-50 border border-amber-200/80 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-600 shrink-0">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-amber-900">
                Terdapat {stats.pendingCurationCount} artikel yang menunggu kurasi Anda
                {(stats.pendingRevisionCount || 0) > 0 && (
                  <span className="font-semibold text-amber-700"> (termasuk {stats.pendingRevisionCount} pembaruan artikel terbit)</span>
                )}
              </p>
              <p className="text-xs text-amber-700 mt-0.5">
                Penulis telah mengajukan naskah baru maupun pembaruan artikel terbit untuk dievaluasi kelayakannya.
              </p>
            </div>
          </div>
          <button
            onClick={() => setSelectedStatus('pending_review')}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-amber-600 hover:bg-amber-700 active:bg-amber-800 text-white rounded-xl text-xs font-semibold shadow-xs transition-all cursor-pointer self-start sm:self-auto shrink-0"
          >
            <span>Tinjau Antrean</span>
          </button>
        </div>
      )}

      {/* Banner Khusus Revisi untuk Penulis */}
      {isWriter && (stats.revisionCount || 0) > 0 && (
        <div className="bg-rose-50 border border-rose-200/80 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-center text-rose-600 shrink-0">
              <AlertCircle className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-rose-900">
                Ada {stats.revisionCount} artikel yang memerlukan revisi atau pembaruan
                {(stats.requestedRevisionCount || 0) > 0 && (
                  <span className="font-semibold text-rose-700"> ({stats.requestedRevisionCount} artikel terbit tetap tayang selama diperbarui)</span>
                )}
              </p>
              <p className="text-xs text-rose-700 mt-0.5">
                Editor telah mengirimkan catatan perbaikan atau permintaan pembaruan. Buka artikel untuk menindaklanjuti.
              </p>
            </div>
          </div>
          <button
            onClick={() => setSelectedStatus('revision')}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-semibold shadow-xs transition-all cursor-pointer self-start sm:self-auto shrink-0"
          >
            <span>Lihat Artikel Revisi</span>
          </button>
        </div>
      )}

      {/* Filter and Search Bar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-100 shadow-xs space-y-3">
        <div className="flex flex-col md:flex-row items-center justify-between gap-3">
          {/* Search box */}
          <div className="relative w-full md:w-96">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari judul, kata kunci utama, atau konten..."
              className="w-full text-xs pl-9 pr-4 py-2 bg-slate-50 border border-slate-200/80 rounded-xl focus:outline-hidden focus:ring-1 focus:ring-teal-500 focus:bg-white text-slate-800 placeholder:text-slate-400 transition-all"
            />
          </div>

          {/* Filter Dropdowns */}
          <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto justify-end">
            {/* Category Filter */}
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="text-xs bg-slate-50 hover:bg-slate-100 border border-slate-200/80 rounded-xl px-3 py-2 text-slate-600 font-medium focus:outline-hidden focus:ring-1 focus:ring-teal-500 cursor-pointer"
            >
              <option value="all">Semua Kategori</option>
              {categories.filter(c => !c.parentId && (!c.type || c.type === 'article')).map((parentCat) => (
                <optgroup key={parentCat.id} label={parentCat.name}>
                  <option value={parentCat.id}>{parentCat.name} (Semua)</option>
                  {categories.filter(c => c.parentId === parentCat.id && (!c.type || c.type === 'article')).map((subCat) => (
                    <option key={subCat.id} value={subCat.id}>
                      -- {subCat.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>

            {/* Status Filter */}
            <select
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              className="text-xs bg-slate-50 hover:bg-slate-100 border border-slate-200/80 rounded-xl px-3 py-2 text-slate-600 font-medium focus:outline-hidden focus:ring-1 focus:ring-teal-500 cursor-pointer"
            >
              <option value="all">Semua Status</option>
              <option value="pending_review">Menunggu Kurasi (Baru & Pembaruan)</option>
              <option value="has_revision">Pembaruan Artikel Terbit</option>
              <option value="published">Terbit</option>
              <option value="revision">Perlu Revisi / Pembaruan</option>
              <option value="draft">Draft</option>
            </select>

            {/* Sort Filter */}
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              className="text-xs bg-slate-50 hover:bg-slate-100 border border-slate-200/80 rounded-xl px-3 py-2 text-slate-600 font-medium focus:outline-hidden focus:ring-1 focus:ring-teal-500 cursor-pointer"
            >
              <option value="newest">Terbaru Diperbarui</option>
              <option value="oldest">Terlama</option>
              <option value="popular">Tayangan Terbanyak</option>
              <option value="score">Skor SEO Tertinggi</option>
              <option value="words">Jumlah Kata Terbanyak</option>
            </select>
          </div>
        </div>
      </div>

      {/* Articles List / Table */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-xs overflow-hidden">
        {articles.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <div className="w-12 h-12 rounded-full bg-slate-100 mx-auto flex items-center justify-center text-slate-400">
              <FileText className="w-6 h-6" />
            </div>
            <p className="text-base font-semibold text-slate-700">Tidak ada artikel ditemukan</p>
            <p className="text-xs text-slate-400 max-w-sm mx-auto">
              Cobalah ubah kata kunci pencarian atau buat artikel baru untuk memulai penulisan.
            </p>
            <button
              onClick={onNewArticle}
              className="inline-flex items-center gap-1.5 px-5 py-2 bg-teal-600 text-white rounded-xl text-xs font-semibold hover:bg-teal-700 transition-all shadow-md shadow-teal-600/20 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Mulai Tulis Artikel</span>
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {articles.map((article) => (
              <div
                key={article.id}
                className="p-5 sm:p-6 hover:bg-slate-50/70 transition-colors flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                {/* Left: Thumbnail + Article Info */}
                <div className="flex flex-col sm:flex-row items-start gap-4 flex-1 min-w-0">
                  {/* Featured Image Thumbnail */}
                  <div
                    onClick={() => onSelectArticle(article)}
                    className="relative w-full sm:w-32 md:w-36 h-36 sm:h-28 rounded-xl overflow-hidden shrink-0 bg-slate-100 border border-slate-100 cursor-pointer group"
                  >
                    {article.featuredImage ? (
                      <img
                        src={article.featuredImage.startsWith('/api') ? `${api.defaults.baseURL ? api.defaults.baseURL.replace(/\/api$/, '') : ''}${article.featuredImage}` : article.featuredImage}
                        alt={article.featuredImageAlt || article.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center text-slate-300 bg-slate-50 gap-1 p-2 text-center">
                        <ImageIcon className="w-5 h-5 text-slate-300" />
                        <span className="text-[10px] text-slate-400 font-medium">Tanpa Sampul</span>
                      </div>
                    )}
                  </div>

                  {/* Article Info */}
                  <div className="space-y-2 flex-1 min-w-0 pr-0 sm:pr-4">
                    {/* Category, Status & Keyword pills */}
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="px-2.5 py-0.5 rounded-full font-medium bg-teal-50 text-teal-700 border border-teal-100">
                        {getCategoryName(article.categoryId)}
                      </span>
                      {getStatusBadge(article.status)}
                      {getActiveRevisionBadge(article)}
                      {article.focusKeyword && (
                        <span className="text-[11px] text-slate-500 bg-slate-50 border border-slate-100 px-2 py-0.5 rounded-md font-mono">
                          Target KW: <strong className="text-slate-700">{article.focusKeyword}</strong>
                        </span>
                      )}
                      {isEditorOrAdmin && article.authorName && (
                        <span className="px-2.5 py-0.5 rounded-full font-medium bg-blue-50 text-blue-700 border border-blue-100 text-[11px]">
                          Penulis: {article.authorName}
                        </span>
                      )}
                    </div>

                    {/* Title & Excerpt */}
                    <div>
                      <h3
                        onClick={() => onSelectArticle(article)}
                        className="text-base sm:text-lg font-bold text-slate-800 hover:text-teal-600 cursor-pointer transition-colors leading-snug line-clamp-2"
                      >
                        {article.title}
                      </h3>
                      <p className="text-xs sm:text-sm text-slate-500 line-clamp-2 mt-1 leading-relaxed">
                        {article.excerpt || article.content.slice(0, 150)}...
                      </p>
                      {article.status === 'published' && article.activeRevisionStatus === 'revision_requested' && article.activeRevisionNotes && (
                        <p className="text-[11px] text-rose-700 bg-rose-50/90 border border-rose-200/70 rounded-lg px-2.5 py-1 mt-1.5 line-clamp-1">
                          <strong>Catatan Pembaruan:</strong> {article.activeRevisionNotes}
                        </p>
                      )}
                      {article.status === 'published' && article.activeRevisionStatus === 'pending_review' && article.activeRevisionSummary && (
                        <p className="text-[11px] text-amber-800 bg-amber-50/90 border border-amber-200/70 rounded-lg px-2.5 py-1 mt-1.5 line-clamp-1">
                          <strong>Ringkasan Usulan:</strong> {article.activeRevisionSummary}
                        </p>
                      )}
                    </div>

                    {/* Meta footer: Words, read time, date */}
                    <div className="flex flex-wrap items-center space-x-4 text-xs text-slate-400 pt-1">
                      <span className="flex items-center space-x-1 text-slate-500">
                        <FileText className="w-3.5 h-3.5 text-slate-400" />
                        <span>{article.wordCount} kata</span>
                      </span>
                      <span className="flex items-center space-x-1 text-slate-500">
                        <Clock className="w-3.5 h-3.5 text-slate-400" />
                        <span>~{article.readingTimeMinutes || 0} mnt baca</span>
                      </span>
                      <span className="flex items-center space-x-1 text-slate-500">
                        <MousePointerClick className="w-3.5 h-3.5 text-slate-400" />
                        <span>{article.viewCount?.toLocaleString('id-ID') || 0} views</span>
                      </span>
                      <span className="flex items-center space-x-1 text-slate-400">
                        <Calendar className="w-3.5 h-3.5" />
                        <span>
                          Diperbarui {formatDateTime(article.updatedAt, false)}
                        </span>
                      </span>
                    </div>
                  </div>
                </div>

                {/* Right: SEO Score & Quick Actions */}
                <div className="flex items-center justify-between lg:justify-end space-x-4 pt-2 lg:pt-0 border-t lg:border-t-0 border-slate-100">
                  {/* SEO Score Badge */}
                  <div className="flex items-center space-x-2 px-3 py-2 rounded-xl bg-slate-50/80 border border-slate-100">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center font-bold text-xs ${
                        article.seoScore >= 85
                          ? 'bg-teal-600 text-white shadow-sm shadow-teal-600/20'
                          : article.seoScore >= 70
                          ? 'bg-emerald-600 text-white'
                          : 'bg-amber-500 text-white'
                      }`}
                    >
                      {article.seoScore}
                    </div>
                    <div className="text-left hidden sm:block">
                      <p className="text-[10px] uppercase font-bold text-slate-400">Skor SEO</p>
                      <p className="text-xs font-semibold text-slate-800">
                        {article.seoScore >= 85
                          ? 'Optimal'
                          : article.seoScore >= 70
                          ? 'Cukup'
                          : 'Perlu Revisi'}
                      </p>
                    </div>
                  </div>

                  {/* GEO Score Badge */}
                  <div className="flex items-center space-x-2 px-3 py-2 rounded-xl bg-slate-50/80 border border-slate-100">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center font-bold text-xs ${
                        (article.geoScore || 0) >= 85
                          ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-600/20'
                          : (article.geoScore || 0) >= 70
                          ? 'bg-blue-600 text-white'
                          : 'bg-amber-500 text-white'
                      }`}
                    >
                      {article.geoScore || 0}
                    </div>
                    <div className="text-left hidden sm:block">
                      <p className="text-[10px] uppercase font-bold text-slate-400">Skor GEO</p>
                      <p className="text-xs font-semibold text-slate-800">
                        {(article.geoScore || 0) >= 85
                          ? 'Optimal'
                          : (article.geoScore || 0) >= 70
                          ? 'Cukup'
                          : 'Perlu Revisi'}
                      </p>
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div className="flex items-center space-x-1">
                    <button
                      onClick={() => onSelectArticle(article)}
                      className="p-2 text-slate-400 hover:text-teal-600 hover:bg-slate-50 rounded-xl transition-colors cursor-pointer"
                      title={
                        isEditorOrAdmin && (article.status === 'pending_review' || article.activeRevisionStatus === 'pending_review')
                          ? 'Kurasi artikel / pembaruan ini'
                          : !isEditorOrAdmin && article.status === 'published'
                          ? 'Lihat atau ajukan pembaruan artikel terbit'
                          : 'Edit artikel di Editor'
                      }
                    >
                      <PenSquare className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => onPreviewArticle(article)}
                      className="p-2 text-slate-400 hover:text-teal-600 hover:bg-slate-50 rounded-xl transition-colors cursor-pointer"
                      title="Pratinjau tampilan artikel"
                    >
                      <Eye className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => onDuplicateArticle(article)}
                      className="p-2 text-slate-400 hover:text-teal-600 hover:bg-slate-50 rounded-xl transition-colors cursor-pointer"
                      title="Duplikasi artikel"
                    >
                      <Copy className="w-4 h-4" />
                    </button>
                    {(isSuperAdmin || isAdmin || (article.status !== 'published' && (article.authorId ? article.authorId === profile.id : !isEditor))) && (
                      <button
                        onClick={() => onDeleteArticle(article.id)}
                        className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors cursor-pointer"
                        title="Hapus artikel"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
            {hasMore && (
              <div className="p-6 text-center border-t border-slate-100">
                <button
                  onClick={onLoadMore}
                  disabled={isLoadingMore}
                  className="px-6 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-medium rounded-xl transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {isLoadingMore ? 'Memuat...' : 'Muat Lebih Banyak'}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
