import React, { useState, useEffect } from 'react';
import {
  Layers,
  Plus,
  Edit2,
  Trash2,
  CheckCircle2,
  Tag as TagIcon,
  FolderPlus,
  Lightbulb,
  FileText,
  AlertCircle,
  Loader2,
  Search,
  Hash,
  X
} from 'lucide-react';
import { Category, Tag as TagType } from '../types';
import { generateSlug } from '../utils/seoAnalyzer';
import api, { handleApiError } from '../utils/api';
import { useToast } from '../context/ToastContext';
import { useConfirm } from '../context/ConfirmContext';

interface CategorySettingsProps {
  categories: Category[];
  hasMore?: boolean;
  isLoadingMore?: boolean;
  onLoadMore?: () => void;
  onAddCategory: (category: Category) => Promise<void>;
  onUpdateCategory: (category: Category) => Promise<void>;
  onDeleteCategory: (categoryId: string) => Promise<void>;
  onFilterCategoryArticles?: (categoryId: string) => void;
  tags?: TagType[];
  onTagsChange?: (newTags: TagType[]) => void;
}

export const CategorySettings: React.FC<CategorySettingsProps> = ({
  categories,
  hasMore,
  isLoadingMore,
  onLoadMore,
  onAddCategory,
  onUpdateCategory,
  onDeleteCategory,
  onFilterCategoryArticles,
  tags = [],
  onTagsChange,
}) => {
  const { success, error: showError } = useToast();
  const { show: showConfirm } = useConfirm();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);

  // Form states - Kategori
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [description, setDescription] = useState('');
  const [keywordsText, setKeywordsText] = useState('');
  const [color, setColor] = useState('#0d9488');
  const [parentId, setParentId] = useState<string>('');
  const [type, setType] = useState<'article' | 'product'>('article');
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'article' | 'product' | 'tag'>('article');

  // Tag Management states
  const [tagList, setTagList] = useState<TagType[]>(tags);
  const [tagTotal, setTagTotal] = useState<number>(tags.length);
  const [tagOffset, setTagOffset] = useState<number>(tags.length);
  const [tagSearch, setTagSearch] = useState('');
  const [isLoadingTags, setIsLoadingTags] = useState(false);
  const [isLoadingMoreTags, setIsLoadingMoreTags] = useState(false);
  const [isTagModalOpen, setIsTagModalOpen] = useState(false);
  const [editingTag, setEditingTag] = useState<TagType | null>(null);
  const [tagName, setTagName] = useState('');
  const [tagSlug, setTagSlug] = useState('');
  const [tagError, setTagError] = useState<string | null>(null);
  const [isSavingTag, setIsSavingTag] = useState(false);

  useEffect(() => {
    if (tags && tags.length > 0 && tagList.length === 0) {
      setTagList(tags);
      setTagTotal(tags.length);
    }
  }, [tags]);

  const fetchTags = async (searchQuery = '', offset = 0, isLoadMore = false) => {
    if (isLoadMore) {
      setIsLoadingMoreTags(true);
    } else {
      setIsLoadingTags(true);
    }

    try {
      const url = searchQuery
        ? `/tags?search=${encodeURIComponent(searchQuery)}&limit=50&offset=${offset}&_t=${Date.now()}`
        : `/tags?limit=50&offset=${offset}&_t=${Date.now()}`;
      const res = await api.get(url);
      if (res.data?.data) {
        if (isLoadMore) {
          setTagList(prev => [...prev, ...res.data.data]);
        } else {
          setTagList(res.data.data);
        }
        setTagTotal(res.data.total ?? res.data.data.length);
        setTagOffset(offset + res.data.data.length);

        if (!searchQuery && !isLoadMore && onTagsChange) {
          onTagsChange(res.data.data);
        }
      }
    } catch (err: any) {
      console.error('Gagal memuat daftar tag:', err);
    } finally {
      setIsLoadingTags(false);
      setIsLoadingMoreTags(false);
    }
  };

  // Selalu sinkronkan daftar tag global lengkap untuk editor artikel
  const refreshGlobalTags = async () => {
    try {
      const res = await api.get(`/tags?limit=100&_t=${Date.now()}`);
      if (res.data?.data && onTagsChange) {
        onTagsChange(res.data.data);
      }
    } catch (err) {
      console.error('Gagal menyinkronkan tag global:', err);
    }
  };

  // Debounced search saat pengguna mengetik di kotak pencarian tag
  useEffect(() => {
    if (activeTab !== 'tag') return;
    const timer = setTimeout(() => {
      fetchTags(tagSearch, 0, false);
    }, 300);
    return () => clearTimeout(timer);
  }, [tagSearch, activeTab]);

  const handleTabChange = (tab: 'article' | 'product' | 'tag') => {
    setActiveTab(tab);
    if (tab === 'tag') {
      fetchTags(tagSearch, 0, false);
    }
  };

  const openAddTagModal = () => {
    setEditingTag(null);
    setTagName('');
    setTagSlug('');
    setTagError(null);
    setIsTagModalOpen(true);
  };

  const openEditTagModal = (t: TagType) => {
    setEditingTag(t);
    setTagName(t.name);
    setTagSlug(t.slug);
    setTagError(null);
    setIsTagModalOpen(true);
  };

  const handleTagNameChange = (val: string) => {
    setTagName(val);
    if (!editingTag || !tagSlug) {
      setTagSlug(generateSlug(val));
    }
  };

  const handleSaveTag = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tagName.trim()) {
      setTagError('Nama tag tidak boleh kosong.');
      return;
    }

    const cleanSlug = tagSlug.trim() || generateSlug(tagName);
    setIsSavingTag(true);
    setTagError(null);

    try {
      if (editingTag) {
        await api.put(`/tags/${editingTag.id}`, { name: tagName.trim(), slug: cleanSlug });
        success('Tag berhasil diperbarui!');
      } else {
        await api.post('/tags', { name: tagName.trim(), slug: cleanSlug });
        success('Tag baru berhasil ditambahkan!');
      }
      setIsTagModalOpen(false);
      await Promise.all([
        fetchTags(tagSearch, 0, false),
        refreshGlobalTags()
      ]);
    } catch (err: any) {
      setTagError(handleApiError(err));
    } finally {
      setIsSavingTag(false);
    }
  };

  const handleDeleteTag = async (t: TagType) => {
    const articleMsg = t.article_count && t.article_count > 0 
      ? ` Tag ini sedang digunakan oleh ${t.article_count} artikel yang dipublikasikan.`
      : '';
    const confirmed = await showConfirm(
      'Hapus Tag',
      `Apakah Anda yakin ingin menghapus tag "${t.name}"?${articleMsg}`,
      'Hapus',
      'Batal'
    );
    if (!confirmed) return;

    try {
      await api.delete(`/tags/${t.id}`);
      success('Tag berhasil dihapus!');
      await Promise.all([
        fetchTags(tagSearch, 0, false),
        refreshGlobalTags()
      ]);
    } catch (err: any) {
      showError(handleApiError(err));
    }
  };

  const openAddModal = () => {
    setEditingCategoryId(null);
    setName('');
    setSlug('');
    setDescription('');
    setKeywordsText('');
    setColor('#0d9488');
    setParentId('');
    setType(activeTab === 'product' ? 'product' : 'article');
    setError(null);
    setIsModalOpen(true);
  };

  const openEditModal = (cat: Category) => {
    setEditingCategoryId(cat.id);
    setName(cat.name);
    setSlug(cat.slug);
    setDescription(cat.description);
    setKeywordsText(cat.targetKeywords.join(', '));
    setColor(cat.color || '#0d9488');
    setParentId(cat.parentId || '');
    setType(cat.type || 'article');
    setError(null);
    setIsModalOpen(true);
  };

  const handleNameChange = (newName: string) => {
    setName(newName);
    if (!editingCategoryId || !slug) {
      setSlug(generateSlug(newName));
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Nama kategori tidak boleh kosong.');
      return;
    }

    const targetKeywords = keywordsText
      .split(',')
      .map((k) => k.trim())
      .filter(Boolean);

    try {
      if (editingCategoryId) {
        const existing = categories.find((c) => c.id === editingCategoryId);
        if (existing) {
          await onUpdateCategory({
            ...existing,
            name: name.trim(),
            slug: slug.trim() || generateSlug(name),
            type: type,
            description: description.trim(),
            targetKeywords,
            color,
            parentId: parentId || undefined,
            parentName: parentId ? categories.find(c => c.id === parentId)?.name : undefined,
          });
          success('Kategori berhasil diperbarui!');
        }
      } else {
        const newCategory: Category = {
          id: `cat-${Date.now()}`,
          name: name.trim(),
          slug: slug.trim() || generateSlug(name),
          type: type,
          description: description.trim(),
          targetKeywords,
          color,
          parentId: parentId || undefined,
          parentName: parentId ? categories.find(c => c.id === parentId)?.name : undefined,
          articleCount: 0,
          productCount: 0,
        };
        await onAddCategory(newCategory);
        success('Kategori baru berhasil ditambahkan!');
      }

      setIsModalOpen(false);
    } catch (err: any) {
      setError(handleApiError(err));
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-800 tracking-tight">
            {activeTab === 'tag' ? 'Pengaturan Tag Artikel' : 'Pengaturan Kategori'}
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            {activeTab === 'tag'
              ? 'Kelola daftar tag artikel untuk mempermudah kategorisasi topik spesifik dan keterkaitan konten.'
              : 'Kelola topik pilar dan struktur hierarki SEO (Topic Cluster) untuk memaksimalkan otoritas situs.'}
          </p>
        </div>

        <button
          onClick={activeTab === 'tag' ? openAddTagModal : openAddModal}
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-teal-600 hover:bg-teal-700 active:bg-teal-800 text-white rounded-xl text-sm font-semibold shadow-lg shadow-teal-600/20 transition-all cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>{activeTab === 'tag' ? 'Tambah Tag Baru' : 'Tambah Kategori Baru'}</span>
        </button>
      </div>

      {/* Info Card */}
      {activeTab === 'tag' ? (
        <div className="bg-teal-50/50 border border-teal-100 rounded-2xl p-5 flex flex-col sm:flex-row items-start space-y-3 sm:space-y-0 sm:space-x-4">
          <div className="w-10 h-10 rounded-xl bg-teal-600 flex items-center justify-center text-white shrink-0 shadow-sm shadow-teal-600/20">
            <TagIcon className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-teal-950">Prinsip Tag Artikel & Taksonomi Fleksibel</h3>
            <p className="text-xs text-teal-900/85 leading-relaxed">
              Tag menghubungkan artikel dengan topik serupa lintas kategori yang berbeda. Tag yang terstruktur membantu pembaca menemukan konten terkait dan memberikan sinyal relevansi kontekstual bagi mesin pencari.
            </p>
          </div>
        </div>
      ) : (
        <div className="bg-teal-50/50 border border-teal-100 rounded-2xl p-5 flex flex-col sm:flex-row items-start space-y-3 sm:space-y-0 sm:space-x-4">
          <div className="w-10 h-10 rounded-xl bg-teal-600 flex items-center justify-center text-white shrink-0 shadow-sm shadow-teal-600/20">
            <Lightbulb className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-teal-950">Prinsip SEO Silo & Topic Clusters</h3>
            <p className="text-xs text-teal-900/85 leading-relaxed">
              Kategori bertindak sebagai halaman pilar (*pillar page*). Mengelompokkan artikel ke dalam kategori yang jelas dengan target kata kunci terfokus membantu Google memahami keahlian tematik (*topical authority*) situs Anda.
            </p>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="flex space-x-1 bg-slate-200/50 p-1 rounded-xl w-fit">
        <button
          onClick={() => handleTabChange('article')}
          className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all cursor-pointer ${
            activeTab === 'article'
              ? 'bg-white text-teal-700 shadow-sm'
              : 'text-slate-500 hover:text-slate-700'
          }`}
        >
          Kategori Artikel
        </button>
        <button
          onClick={() => handleTabChange('product')}
          className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all cursor-pointer ${
            activeTab === 'product'
              ? 'bg-white text-teal-700 shadow-sm'
              : 'text-slate-500 hover:text-slate-700'
          }`}
        >
          Kategori Produk
        </button>
        <button
          onClick={() => handleTabChange('tag')}
          className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all cursor-pointer flex items-center gap-1.5 ${
            activeTab === 'tag'
              ? 'bg-white text-teal-700 shadow-sm'
              : 'text-slate-500 hover:text-slate-700'
          }`}
        >
          <TagIcon className="w-3.5 h-3.5" />
          <span>Tag Artikel</span>
        </button>
      </div>

      {/* Content Rendering based on activeTab */}
      {activeTab === 'tag' ? (
        <div className="space-y-6">
          {/* Tag Search and Meta Bar */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={tagSearch}
                onChange={(e) => setTagSearch(e.target.value)}
                placeholder="Cari tag berdasarkan nama atau slug..."
                className="w-full pl-9 pr-9 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm focus:ring-1 focus:ring-teal-500 text-slate-800"
              />
              {tagSearch && (
                <button
                  type="button"
                  onClick={() => setTagSearch('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 rounded cursor-pointer"
                  title="Hapus pencarian"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <div className="flex items-center gap-2 text-xs text-slate-500 font-medium">
              <Hash className="w-4 h-4 text-teal-600" />
              <span>
                {tagTotal > 0 ? `Menampilkan ${tagList.length} dari ${tagTotal} tag` : `${tagList.length} tag`}
              </span>
            </div>
          </div>

          {/* Tags Table or Loading or Empty */}
          {isLoadingTags ? (
            <div className="bg-white rounded-2xl border border-slate-200/80 p-12 text-center flex flex-col items-center justify-center space-y-3">
              <Loader2 className="w-8 h-8 animate-spin text-teal-600" />
              <p className="text-xs text-slate-500">Memuat data tag artikel...</p>
            </div>
          ) : tagList.length > 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200/80 text-slate-500 font-bold uppercase tracking-wider text-[11px]">
                    <tr>
                      <th className="px-5 py-3.5">Nama Tag</th>
                      <th className="px-5 py-3.5">Slug URL</th>
                      <th className="px-5 py-3.5 text-center">Penggunaan</th>
                      <th className="px-5 py-3.5">Dibuat</th>
                      <th className="px-5 py-3.5 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {tagList.map((t) => (
                      <tr key={t.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="px-5 py-3.5 font-bold text-slate-800">
                          <div className="flex items-center gap-2">
                            <span className="p-1 rounded bg-teal-50 text-teal-600 font-mono text-xs">#</span>
                            <span>{t.name}</span>
                          </div>
                        </td>
                        <td className="px-5 py-3.5 font-mono text-xs text-slate-500">
                          <span className="bg-slate-100 text-slate-600 px-2 py-0.5 rounded-md">/{t.slug}</span>
                        </td>
                        <td className="px-5 py-3.5 text-center">
                          {t.article_count && t.article_count > 0 ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-teal-50 text-teal-700 border border-teal-200">
                              {t.article_count} artikel
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-400">
                              Belum terpakai
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-3.5 text-slate-400 text-xs">
                          {t.created_at ? new Date(t.created_at).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) : '-'}
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              onClick={() => openEditTagModal(t)}
                              className="p-1.5 text-slate-400 hover:text-teal-600 hover:bg-teal-50 rounded-lg transition-colors cursor-pointer"
                              title="Edit Tag"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleDeleteTag(t)}
                              className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                              title="Hapus Tag"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {tagList.length < tagTotal && (
                <div className="p-4 border-t border-slate-100 flex justify-center bg-slate-50/50">
                  <button
                    type="button"
                    onClick={() => fetchTags(tagSearch, tagOffset, true)}
                    disabled={isLoadingMoreTags}
                    className="flex items-center gap-2 px-5 py-2 bg-white border border-slate-200 text-slate-700 font-semibold text-xs rounded-xl shadow-2xs hover:bg-slate-50 hover:border-teal-200 hover:text-teal-700 transition-all cursor-pointer disabled:opacity-50"
                  >
                    {isLoadingMoreTags ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-600" />
                        <span>Memuat...</span>
                      </>
                    ) : (
                      <span>Muat Lebih Banyak Tag ({tagList.length} dari {tagTotal})</span>
                    )}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="text-center py-16 space-y-3 bg-white rounded-2xl border border-slate-200/80">
              <div className="w-16 h-16 mx-auto rounded-2xl bg-teal-50 text-teal-600 flex items-center justify-center">
                <TagIcon className="w-8 h-8" />
              </div>
              <h3 className="text-sm font-bold text-slate-700">
                {tagSearch ? 'Tidak ada tag yang cocok' : 'Belum ada tag artikel'}
              </h3>
              <p className="text-xs text-slate-400 max-w-sm mx-auto">
                {tagSearch ? 'Coba gunakan kata kunci pencarian lain.' : 'Klik tombol "Tambah Tag Baru" untuk membuat tag artikel pertama Anda.'}
              </p>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-12">
          {activeTab === 'article' ? (
          /* HIERARCHICAL RENDERING FOR ARTICLES */
          categories
            .filter((c) => !c.parentId && (c.type || 'article') === 'article')
            .map((parent) => {
              const children = categories.filter((c) => c.parentId === parent.id);

              return (
                <div key={parent.id} className="space-y-4">
                  {/* Header Silo */}
                  <div className="flex items-center space-x-3 border-b border-slate-200 pb-3">
                    <div 
                      className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 shadow-sm" 
                      style={{ backgroundColor: parent.color || '#0d9488' }}
                    >
                      <Layers className="w-4 h-4 text-white" />
                    </div>
                    <div>
                      <h2 className="text-lg font-extrabold text-slate-800 tracking-tight">
                        Silo: {parent.name}
                      </h2>
                      <p className="text-[11px] text-slate-500 font-medium">Topik Pilar Utama</p>
                    </div>
                  </div>

                  {/* Grid per Silo */}
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                    {[parent, ...children].map((cat) => {
                      const isParent = cat.id === parent.id;
                      return (
                        <div
                          key={cat.id}
                          className={`bg-white rounded-2xl p-5 transition-all flex flex-col justify-between ${
                            isParent 
                              ? 'border-2 border-teal-500 shadow-md shadow-teal-500/10' 
                              : 'border-l-4 border-l-slate-300 border-y border-y-slate-100 border-r border-r-slate-100 shadow-xs hover:border-l-teal-400'
                          }`}
                        >
                          <div className="space-y-3">
                            {/* Category Title & Badge */}
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center space-x-2.5">
                                <div
                                  className="w-3.5 h-3.5 rounded-full shrink-0"
                                  style={{ backgroundColor: cat.color || '#0d9488' }}
                                />
                                <h2 className={`font-bold text-slate-800 ${isParent ? 'text-lg' : 'text-base'}`}>
                                  {cat.name}
                                </h2>
                              </div>
                              <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 shrink-0">
                                {cat.articleCount || 0} artikel
                              </span>
                            </div>
                            
                            {/* Type Badge */}
                            {isParent ? (
                              <div className="inline-block text-[10px] text-teal-800 font-bold bg-teal-100 border border-teal-200 px-2 py-0.5 rounded-md w-fit">
                                ★ Pilar Utama
                              </div>
                            ) : (
                              <div className="flex items-center text-[10px] text-slate-500 bg-slate-50 border border-slate-100 px-2 py-0.5 rounded-md w-fit">
                                <Layers className="w-3 h-3 mr-1" />
                                Sub-kategori
                              </div>
                            )}

                            {/* Slug */}
                            <div className="text-xs font-mono text-slate-400 bg-slate-50 border border-slate-100 px-2.5 py-1 rounded-lg">
                              /{cat.slug}
                            </div>

                            {/* Description */}
                            <p className="text-xs text-slate-500 leading-relaxed line-clamp-2">
                              {cat.description || 'Tidak ada deskripsi kategori.'}
                            </p>

                            {/* Target Keywords / LSI */}
                            <div className="space-y-1.5 pt-2">
                              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                Target Kata Kunci Pilar:
                              </p>
                              <div className="flex flex-wrap gap-1">
                                {cat.targetKeywords.length > 0 ? (
                                  cat.targetKeywords.map((kw, i) => (
                                    <span
                                      key={i}
                                      className="text-[11px] px-2.5 py-0.5 rounded-md bg-teal-50 text-teal-800 border border-teal-100 font-medium"
                                    >
                                      {kw}
                                    </span>
                                  ))
                                ) : (
                                  <span className="text-xs text-slate-400 italic">Belum ada target kata kunci</span>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* Footer Actions */}
                          <div className="pt-4 mt-4 border-t border-slate-100 flex items-center justify-between text-xs">
                            <span className="text-slate-400">Silo Kluster SEO</span>
                            <div className="flex items-center space-x-1">
                              <button
                                onClick={() => openEditModal(cat)}
                                className="p-1.5 text-slate-400 hover:text-teal-600 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
                                title="Edit Kategori"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={async () => {
                                  const confirmed = await showConfirm('Hapus Kategori', `Apakah Anda yakin ingin menghapus kategori "${cat.name}"?`, 'Hapus', 'Batal');
                                  if (confirmed) {
                                    try {
                                      await onDeleteCategory(cat.id);
                                    } catch (err: any) {
                                      showError(handleApiError(err));
                                    }
                                  }
                                }}
                                className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                                title="Hapus Kategori"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })
        ) : (
          /* FLAT RENDERING FOR PRODUCTS */
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {categories
              .filter((c) => (c.type || 'article') === 'product')
              .map((cat) => (
                <div
                  key={cat.id}
                  className="bg-white rounded-2xl p-5 transition-all flex flex-col justify-between border border-slate-200 shadow-sm hover:border-teal-400 hover:shadow-md hover:shadow-teal-500/10"
                >
                  <div className="space-y-3">
                    {/* Category Title & Badge */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center space-x-2.5">
                        <div
                          className="w-3.5 h-3.5 rounded-full shrink-0"
                          style={{ backgroundColor: cat.color || '#0d9488' }}
                        />
                        <h2 className="font-bold text-slate-800 text-lg">
                          {cat.name}
                        </h2>
                      </div>
                      <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 shrink-0">
                        {cat.productCount || 0} produk
                      </span>
                    </div>

                    {/* Type Badge */}
                    <div className="inline-block text-[10px] text-teal-800 font-bold bg-teal-100 border border-teal-200 px-2 py-0.5 rounded-md w-fit">
                      Kategori Produk
                    </div>

                    {/* Slug */}
                    <div className="text-xs font-mono text-slate-400 bg-slate-50 border border-slate-100 px-2.5 py-1 rounded-lg">
                      /{cat.slug}
                    </div>

                    {/* Description */}
                    <p className="text-xs text-slate-500 leading-relaxed line-clamp-2">
                      {cat.description || 'Tidak ada deskripsi kategori.'}
                    </p>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center space-x-2 pt-4 mt-4 border-t border-slate-100">
                    <button
                      onClick={() => openEditModal(cat)}
                      className="flex-1 flex justify-center items-center space-x-1.5 px-3 py-1.5 bg-slate-50 hover:bg-slate-100 text-slate-600 rounded-lg text-xs font-semibold transition-colors"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>
                    <button
                      onClick={async () => {
                        const confirmed = await showConfirm('Hapus Kategori', `Apakah Anda yakin ingin menghapus kategori "${cat.name}"?`, 'Hapus', 'Batal');
                        if (confirmed) {
                          try {
                            await onDeleteCategory(cat.id);
                          } catch (err: any) {
                            showError(handleApiError(err));
                          }
                        }
                      }}
                      className="px-3 py-1.5 bg-red-50 hover:bg-red-100 text-red-600 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center"
                      title="Hapus Kategori"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
          </div>
        )}

        {/* Empty State */}
        {((activeTab === 'article' && categories.filter((c) => !c.parentId && (c.type || 'article') === 'article').length === 0) || 
          (activeTab === 'product' && categories.filter((c) => (c.type || 'article') === 'product').length === 0)) && (
          <div className="text-center py-16 space-y-3">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-slate-100 flex items-center justify-center">
              <Layers className="w-8 h-8 text-slate-300" />
            </div>
            <h3 className="text-sm font-bold text-slate-600">
              Belum ada kategori {activeTab === 'product' ? 'produk' : 'artikel'}
            </h3>
            <p className="text-xs text-slate-400 max-w-sm mx-auto">
              Klik tombol "Tambah Kategori Baru" untuk membuat kategori {activeTab === 'product' ? 'produk digital' : 'artikel blog'} pertama Anda.
            </p>
          </div>
        )}
      </div>
      )}

      {activeTab !== 'tag' && hasMore && onLoadMore && (
        <div className="mt-8 flex justify-center">
          <button
            onClick={onLoadMore}
            disabled={isLoadingMore}
            className="flex items-center gap-2 px-6 py-2.5 bg-white border border-slate-200 text-slate-700 font-medium rounded-xl shadow-xs hover:bg-slate-50 hover:border-teal-200 hover:text-teal-700 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isLoadingMore ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Memuat...
              </>
            ) : (
              'Muat Lebih Banyak Kategori'
            )}
          </button>
        </div>
      )}

      {/* Modal Add / Edit Category */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-xl border border-slate-100 animate-in fade-in zoom-in-95 duration-150 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center space-x-2">
                <FolderPlus className="w-5 h-5 text-teal-600" />
                <h3 className="text-base font-bold text-slate-800">
                  {editingCategoryId ? 'Edit Kategori' : 'Tambah Kategori Baru'}
                </h3>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 text-lg leading-none cursor-pointer"
              >
                ✕
              </button>
            </div>

            {error && (
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center space-x-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSave} className="space-y-3.5 text-xs">
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Nama Kategori</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => handleNameChange(e.target.value)}
                  placeholder="contoh: Teknologi & Artificial Intelligence"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200/80 rounded-xl focus:outline-hidden focus:ring-1 focus:ring-teal-500 focus:bg-white text-slate-800"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Slug URL (Permalink)</label>
                <input
                  type="text"
                  value={slug}
                  onChange={(e) => setSlug(e.target.value)}
                  placeholder="teknologi-ai"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200/80 rounded-xl focus:outline-hidden focus:ring-1 focus:ring-teal-500 font-mono text-slate-800"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Tipe Kategori</label>
                {(() => {
                  const isInUse = editingCategoryId ? (() => {
                    const cat = categories.find(c => c.id === editingCategoryId);
                    if (!cat) return false;
                    return (cat.type === 'article' && (cat.articleCount || 0) > 0) ||
                           (cat.type === 'product' && (cat.productCount || 0) > 0);
                  })() : false;
                  return (
                    <>
                      <div className="flex gap-4">
                        <label className={`flex items-center space-x-2 ${isInUse ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}>
                          <input
                            type="radio"
                            name="type"
                            value="article"
                            checked={type === 'article'}
                            onChange={() => { setType('article'); setParentId(''); }}
                            disabled={isInUse}
                            className="text-teal-600 focus:ring-teal-500"
                          />
                          <span className="text-slate-700 font-medium">Artikel (Blog)</span>
                        </label>
                        <label className={`flex items-center space-x-2 ${isInUse ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}>
                          <input
                            type="radio"
                            name="type"
                            value="product"
                            checked={type === 'product'}
                            onChange={() => { setType('product'); setParentId(''); }}
                            disabled={isInUse}
                            className="text-teal-600 focus:ring-teal-500"
                          />
                          <span className="text-slate-700 font-medium">Produk Digital</span>
                        </label>
                      </div>
                      {isInUse && (
                        <p className="text-[10px] text-amber-600 mt-1 font-medium">
                          <AlertCircle className="w-3 h-3 inline mr-1" />
                          Tipe tidak bisa diubah karena kategori ini sudah memiliki konten terkait.
                        </p>
                      )}
                    </>
                  );
                })()}
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">
                  Target Kata Kunci Pilar (Pisahkan dengan koma)
                </label>
                <input
                  type="text"
                  value={keywordsText}
                  onChange={(e) => setKeywordsText(e.target.value)}
                  placeholder="contoh: tools ai gratis, prompt engineering indonesia, tutorial ai"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200/80 rounded-xl focus:outline-hidden focus:ring-1 focus:ring-teal-500 focus:bg-white text-slate-800"
                />
              </div>

              {type === 'article' && (
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">
                    Kategori Induk (Opsional)
                  </label>
                  {(() => {
                    const hasChildren = editingCategoryId ? categories.some(c => c.parentId === editingCategoryId) : false;
                    return (
                      <>
                        <select
                          value={parentId}
                          onChange={(e) => setParentId(e.target.value)}
                          disabled={hasChildren}
                          className="w-full px-3 py-2 bg-slate-50 border border-slate-200/80 rounded-xl focus:outline-hidden focus:ring-1 focus:ring-teal-500 focus:bg-white text-slate-800 disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          <option value="">Tidak Ada (Jadikan Kategori Pilar)</option>
                          {categories.filter(c => !c.parentId && c.id !== editingCategoryId && (c.type || 'article') === type).map(parentCat => (
                            <option key={parentCat.id} value={parentCat.id}>{parentCat.name}</option>
                          ))}
                        </select>
                        {hasChildren && (
                          <p className="text-[10px] text-amber-600 mt-1 font-medium">
                            <AlertCircle className="w-3 h-3 inline mr-1" />
                            Kategori ini memiliki sub-kategori, sehingga tidak bisa dijadikan sub-kategori dari kategori lain.
                          </p>
                        )}
                      </>
                    );
                  })()}
                </div>
              )}

              <div>
                <label className="font-semibold text-slate-700 block mb-1">
                  Warna Kategori (Badge)
                </label>
                <div className="flex items-center space-x-3">
                  <input
                    type="color"
                    value={color}
                    onChange={(e) => setColor(e.target.value)}
                    className="w-10 h-10 p-0.5 bg-slate-50 border border-slate-200/80 rounded-lg cursor-pointer"
                  />
                  <span className="text-xs font-mono text-slate-500 uppercase">{color}</span>
                </div>
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">
                  Deskripsi Kategori (Meta Description Arsip)
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Jelaskan cakupan topik kategori ini untuk membantu mesin pencari..."
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200/80 rounded-xl focus:outline-hidden focus:ring-1 focus:ring-teal-500 focus:bg-white text-slate-800"
                />
              </div>

              <div className="flex items-center justify-end space-x-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 border border-slate-200/80 rounded-xl text-slate-600 hover:bg-slate-50 font-medium cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-xl font-semibold shadow-md shadow-teal-600/20 cursor-pointer"
                >
                  Simpan Kategori
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Add / Edit Tag */}
      {isTagModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-100 animate-in fade-in zoom-in-95 duration-150 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center space-x-2">
                <TagIcon className="w-5 h-5 text-teal-600" />
                <h3 className="text-base font-bold text-slate-800">
                  {editingTag ? 'Edit Tag Artikel' : 'Tambah Tag Baru'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsTagModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {tagError && (
              <div className="bg-red-50 border border-red-200 text-red-600 px-3 py-2 rounded-xl text-xs flex items-center space-x-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{tagError}</span>
              </div>
            )}

            <form onSubmit={handleSaveTag} className="space-y-4 text-xs">
              <div>
                <label className="font-semibold text-slate-700 block mb-1">
                  Nama Tag <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={tagName}
                  onChange={(e) => handleTagNameChange(e.target.value)}
                  placeholder="Contoh: Kurikulum Merdeka"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200/80 rounded-xl focus:outline-hidden focus:ring-1 focus:ring-teal-500 focus:bg-white text-slate-800"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">
                  Slug URL <span className="text-red-500">*</span>
                </label>
                <div className="flex items-center bg-slate-50 border border-slate-200/80 rounded-xl overflow-hidden focus-within:ring-1 focus-within:ring-teal-500 focus-within:bg-white">
                  <span className="text-slate-400 px-3 font-mono text-[11px] select-none border-r border-slate-200/60 bg-slate-100/50 py-2">
                    /tag/
                  </span>
                  <input
                    type="text"
                    required
                    value={tagSlug}
                    onChange={(e) => setTagSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
                    placeholder="kurikulum-merdeka"
                    className="w-full px-3 py-2 bg-transparent border-0 focus:outline-hidden font-mono text-[11px] text-slate-800"
                  />
                </div>
                <p className="text-[10px] text-slate-400 mt-1">
                  Hanya boleh berisi huruf kecil, angka, dan tanda hubung (-).
                </p>
              </div>

              <div className="flex items-center justify-end space-x-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsTagModalOpen(false)}
                  disabled={isSavingTag}
                  className="px-4 py-2 border border-slate-200/80 rounded-xl text-slate-600 hover:bg-slate-50 font-medium cursor-pointer disabled:opacity-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSavingTag}
                  className="inline-flex items-center gap-1.5 px-5 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-xl font-semibold shadow-md shadow-teal-600/20 cursor-pointer disabled:opacity-50"
                >
                  {isSavingTag && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{editingTag ? 'Simpan Perubahan' : 'Tambah Tag'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
