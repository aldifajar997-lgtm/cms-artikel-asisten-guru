import React, { useState } from 'react';
import { Search, Compass, HelpCircle, Info, Sparkles, Check, X, BookOpen, ChevronRight } from 'lucide-react';
import { Category, Tag as TagType } from '../../../types';

interface TaxonomyPanelProps {
  categories: Category[];
  tags: TagType[];
  categoryId: string;
  setCategoryId: (id: string) => void;
  tagIds: string[];
  setTagIds: (ids: string[]) => void;
  generateSlug?: (text: string) => string;
  onTagsChange?: (newTags: TagType[]) => void;
}

export const TaxonomyPanel: React.FC<TaxonomyPanelProps> = ({
  categories,
  tags,
  categoryId,
  setCategoryId,
  tagIds,
  setTagIds,
}) => {
  const [tagSearch, setTagSearch] = useState('');
  const [isGuideOpen, setIsGuideOpen] = useState(false);
  const [guideSearch, setGuideSearch] = useState('');

  const currentCategory = categories.find(c => c.id === categoryId);
  const parentCategory = currentCategory?.parentId 
    ? categories.find(c => c.id === currentCategory.parentId) 
    : null;

  const articleCategories = categories.filter(c => !c.type || c.type === 'article');

  const filteredTags = tags.filter(t => 
    t.name.toLowerCase().includes(tagSearch.toLowerCase()) || 
    t.slug.toLowerCase().includes(tagSearch.toLowerCase())
  );

  // Filter kategori untuk modal panduan
  const filteredGuideCategories = articleCategories.filter(c => {
    if (!guideSearch.trim()) return true;
    const query = guideSearch.toLowerCase();
    const nameMatch = c.name.toLowerCase().includes(query);
    const descMatch = c.description?.toLowerCase().includes(query);
    const kwMatch = c.targetKeywords?.some(k => k.toLowerCase().includes(query));
    const parentMatch = c.parentName?.toLowerCase().includes(query);
    return nameMatch || descMatch || kwMatch || parentMatch;
  });

  const parentCategories = articleCategories.filter(c => !c.parentId);

  return (
    <div className="space-y-6">
      {/* Category Selection */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-[10px] font-bold text-slate-400 uppercase tracking-widest flex items-center gap-1.5">
            <Compass className="w-3.5 h-3.5 text-teal-600" />
            <span>Category Pillar</span>
          </h3>
          <button
            type="button"
            onClick={() => setIsGuideOpen(true)}
            className="text-[11px] font-semibold text-teal-600 hover:text-teal-700 hover:underline flex items-center gap-1 cursor-pointer transition-colors"
            title="Buka panduan lengkap deskripsi dan kata kunci kategori"
          >
            <HelpCircle className="w-3.5 h-3.5" />
            <span>Panduan Memilih</span>
          </button>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-100 shadow-xs space-y-3">
          <div>
            <label className="text-xs font-bold text-slate-700 block mb-1.5">Kategori Terpilih</label>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="w-full text-xs px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg focus:ring-1 focus:ring-teal-500 font-medium text-slate-800"
            >
              <option value="">-- Pilih Kategori Artikel --</option>
              {parentCategories.map((parentCat) => {
                const subCats = articleCategories.filter(c => c.parentId === parentCat.id);
                return (
                  <optgroup key={parentCat.id} label={parentCat.name}>
                    {categoryId === parentCat.id && (
                      <option value={parentCat.id} className="text-rose-600 font-bold">
                        {parentCat.name} ⚠️ (Harap Pindah ke Sub-Kategori)
                      </option>
                    )}
                    {subCats.map((subCat) => (
                      <option key={subCat.id} value={subCat.id}>
                        -- {subCat.name} ({subCat.targetKeywords?.length || 0} pilar KW)
                      </option>
                    ))}
                  </optgroup>
                );
              })}
            </select>
          </div>

          {/* Kartu Informasi & Deskripsi Kategori Aktif */}
          {currentCategory ? (
            <div className="p-3.5 bg-gradient-to-br from-teal-50/70 to-slate-50 border border-teal-100/80 rounded-xl space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0 shadow-xs"
                    style={{ backgroundColor: currentCategory.color || '#0d9488' }}
                  />
                  <span className="text-xs font-bold text-slate-800">
                    {currentCategory.name}
                  </span>
                  {parentCategory && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-200/70 text-slate-600 font-medium">
                      Pilar: {parentCategory.name}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setIsGuideOpen(true)}
                  className="text-[10px] font-semibold text-teal-600 hover:text-teal-800 underline cursor-pointer"
                >
                  Jelajahi Lainnya
                </button>
              </div>

              {/* Peringatan jika memilih induk langsung */}
              {!currentCategory.parentId && (
                <div className="text-[11px] bg-rose-50 border border-rose-200 text-rose-700 p-2 rounded-lg leading-tight font-medium">
                  ⚠️ <strong>Perhatian:</strong> Kategori ini merupakan kategori induk. Sebaiknya pilih sub-kategori spesifik (misal: <em>Pedagogik</em>, <em>SMA</em>, atau <em>Teknologi</em>) agar artikel memiliki pilar SEO & GEO yang optimal.
                </div>
              )}

              {/* Deskripsi Fokus Tulisan */}
              {currentCategory.description && (
                <div className="text-[11px] text-slate-600 leading-relaxed bg-white/90 p-2.5 rounded-lg border border-teal-100/60 shadow-2xs">
                  <p className="font-semibold text-[10px] text-teal-700 uppercase tracking-wider mb-1 flex items-center gap-1">
                    <Info className="w-3 h-3 text-teal-600" />
                    Fokus & Cakupan Tulisan:
                  </p>
                  <p className="text-slate-700 font-normal">{currentCategory.description}</p>
                </div>
              )}

              {/* Target Keywords / Pilar SEO */}
              {currentCategory.targetKeywords && currentCategory.targetKeywords.length > 0 && (
                <div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5 flex items-center gap-1">
                    <Sparkles className="w-3 h-3 text-amber-500" />
                    Pilar Kata Kunci (Rekomendasi SEO):
                  </p>
                  <div className="flex flex-wrap gap-1">
                    {currentCategory.targetKeywords.map((kw, i) => (
                      <span
                        key={i}
                        className="text-[10px] px-2 py-0.5 bg-teal-100/70 text-teal-800 rounded-md font-medium border border-teal-200/60"
                      >
                        {kw}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="p-3 bg-amber-50/70 border border-amber-200/70 rounded-xl flex items-start gap-2.5 text-amber-800">
              <Info className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
              <div className="text-xs">
                <p className="font-bold">Belum ada kategori yang dipilih</p>
                <p className="text-[11px] text-amber-700 mt-0.5 leading-snug">
                  Pilih kategori melalui dropdown di atas, atau klik <button type="button" onClick={() => setIsGuideOpen(true)} className="font-bold underline text-amber-900 cursor-pointer">Panduan Memilih</button> untuk menemukan pilar yang paling sesuai dengan tulisan Anda.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Tags Selection */}
      <div>
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
            Tags Artikel
          </h3>
          <span className="text-[10px] font-semibold text-slate-400">
            {tagIds.length} tag dipilih
          </span>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-100 shadow-xs space-y-3">
          {/* Quick Search Tags */}
          {tags.length > 5 && (
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={tagSearch}
                onChange={(e) => setTagSearch(e.target.value)}
                placeholder="Cari tag..."
                className="w-full text-xs pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg focus:ring-1 focus:ring-teal-500 text-slate-700"
              />
            </div>
          )}

          {/* Tags Pills */}
          <div className="flex flex-wrap gap-1.5 max-h-48 overflow-y-auto pr-1">
            {filteredTags.length > 0 ? (
              filteredTags.map((t) => {
                const isSelected = tagIds.includes(t.id);
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      if (isSelected) {
                        setTagIds(tagIds.filter(id => id !== t.id));
                      } else {
                        setTagIds([...tagIds, t.id]);
                      }
                    }}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded-full border transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-teal-50 border-teal-300 text-teal-700 shadow-xs'
                        : 'bg-slate-50 border-slate-200 text-slate-500 hover:bg-slate-100'
                    }`}
                  >
                    {isSelected && <span className="mr-1 font-bold">✓</span>}
                    {t.name}
                  </button>
                );
              })
            ) : (
              <p className="text-xs text-slate-400 italic py-2">
                {tagSearch ? 'Tidak ada tag yang cocok dengan pencarian.' : 'Belum ada tag yang tersedia.'}
              </p>
            )}
          </div>

          <p className="text-[10px] text-slate-400 italic pt-1 border-t border-slate-100 leading-normal">
            Pilih tag yang relevan. Pengelolaan dan penambahan tag baru dikelola oleh Super Admin di menu <strong>Pengaturan Kategori</strong>.
          </p>
        </div>
      </div>

      {/* Modal Panduan Lengkap Kategori Tulisan */}
      {isGuideOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            {/* Header Modal */}
            <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-teal-500/10 flex items-center justify-center text-teal-600">
                  <BookOpen className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-800">Panduan Kategori & Pilar SEO</h3>
                  <p className="text-xs text-slate-500">
                    Pelajari deskripsi dan kata kunci tiap kategori untuk mencocokkan topik tulisan Anda.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsGuideOpen(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Kotak Pencarian Topik */}
            <div className="p-4 border-b border-slate-100 bg-white">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={guideSearch}
                  onChange={(e) => setGuideSearch(e.target.value)}
                  placeholder="Cari topik, jenjang, atau kata kunci (contoh: modul ajar, asesmen, tka, pedagogik)..."
                  className="w-full text-xs pl-9 pr-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 text-slate-800 placeholder:text-slate-400"
                  autoFocus
                />
              </div>
            </div>

            {/* Daftar Kategori dengan Deskripsi Lengkap */}
            <div className="p-4 sm:p-5 overflow-y-auto space-y-5 flex-1 bg-slate-50/30">
              {parentCategories.map((parent) => {
                const subCategories = filteredGuideCategories.filter(c => c.parentId === parent.id);
                const isParentMatch = filteredGuideCategories.some(c => c.id === parent.id);

                if (!isParentMatch && subCategories.length === 0) return null;

                return (
                  <div key={parent.id} className="space-y-3">
                    {/* Header Pilar Induk */}
                    <div className="flex items-center gap-2 pb-1 border-b border-slate-200/80">
                      <span
                        className="w-3 h-3 rounded-full shrink-0"
                        style={{ backgroundColor: parent.color || '#0d9488' }}
                      />
                      <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                        {parent.name}
                      </h4>
                      <span className="text-[10px] text-slate-400">
                        ({subCategories.length} sub-kategori)
                      </span>
                    </div>

                    {/* Kartu Sub-Kategori */}
                    <div className="grid grid-cols-1 gap-2.5">
                      {subCategories.map((cat) => {
                        const isSelected = categoryId === cat.id;
                        return (
                          <div
                            key={cat.id}
                            className={`p-3.5 rounded-xl border transition-all ${
                              isSelected
                                ? 'bg-teal-50/90 border-teal-300 shadow-xs ring-1 ring-teal-500/20'
                                : 'bg-white border-slate-200 hover:border-slate-300 hover:shadow-2xs'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-3 mb-2">
                              <div className="flex items-center gap-2">
                                <span
                                  className="w-2.5 h-2.5 rounded-full shrink-0"
                                  style={{ backgroundColor: cat.color || '#0d9488' }}
                                />
                                <h5 className="text-xs font-bold text-slate-800">{cat.name}</h5>
                                <span className="text-[10px] text-slate-400 font-mono">
                                  /{cat.slug}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  setCategoryId(cat.id);
                                  setIsGuideOpen(false);
                                }}
                                className={`px-3 py-1 rounded-lg text-[11px] font-semibold transition-colors flex items-center gap-1 cursor-pointer shrink-0 ${
                                  isSelected
                                    ? 'bg-teal-600 text-white shadow-xs'
                                    : 'bg-slate-100 hover:bg-teal-600 hover:text-white text-slate-700'
                                }`}
                              >
                                {isSelected ? (
                                  <>
                                    <Check className="w-3 h-3" />
                                    <span>Terpilih</span>
                                  </>
                                ) : (
                                  <>
                                    <span>Gunakan Kategori Ini</span>
                                    <ChevronRight className="w-3 h-3" />
                                  </>
                                )}
                              </button>
                            </div>

                            {/* Deskripsi panduan tulisan */}
                            <p className="text-[11px] text-slate-600 leading-relaxed mb-2.5 bg-slate-50/80 p-2 rounded-lg border border-slate-100">
                              {cat.description || 'Belum ada deskripsi khusus untuk kategori ini.'}
                            </p>

                            {/* Target Keywords Chips */}
                            {cat.targetKeywords && cat.targetKeywords.length > 0 && (
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
                                  <Sparkles className="w-2.5 h-2.5 text-amber-500" /> KW:
                                </span>
                                {cat.targetKeywords.map((kw, idx) => (
                                  <span
                                    key={idx}
                                    className="text-[10px] px-2 py-0.5 bg-slate-100 text-slate-600 rounded-md font-medium"
                                  >
                                    {kw}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}

              {filteredGuideCategories.length === 0 && (
                <div className="py-12 text-center text-slate-400">
                  <p className="text-sm font-medium">Tidak ada kategori yang sesuai dengan pencarian Anda.</p>
                  <p className="text-xs mt-1">Coba gunakan kata kunci pencarian yang lain.</p>
                </div>
              )}
            </div>

            {/* Footer Modal */}
            <div className="p-3.5 sm:p-4 border-t border-slate-100 bg-white flex items-center justify-between text-xs text-slate-500">
              <span className="flex items-center gap-1 text-[11px]">
                <Info className="w-3.5 h-3.5 text-teal-600" />
                Tips: Memilih sub-kategori yang tepat memperkuat ranking artikel di Google & AI Search (GEO).
              </span>
              <button
                type="button"
                onClick={() => setIsGuideOpen(false)}
                className="px-4 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium text-xs transition-colors cursor-pointer"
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
