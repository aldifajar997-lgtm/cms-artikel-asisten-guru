import React, { useState } from 'react';
import { Eye, Upload, Trash2, Check, Sparkles } from 'lucide-react';
import { GRADIENT_OPTIONS, SOLID_OPTIONS, HEX_COLOR_REGEX, PRESET_WALLPAPERS } from '../constants';
import { StoreAppearanceConfig } from '../../../types';
import { getMediaUrl } from '../../../utils/mediaUrl';

interface BackgroundSectionProps {
  background: StoreAppearanceConfig['background'];
  isUploadingBg: boolean;
  bgInputRef: React.RefObject<HTMLInputElement | null>;
  setAppearance: React.Dispatch<React.SetStateAction<StoreAppearanceConfig>>;
  onSolidBgChange: (color: string) => void;
  onBgUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onRemoveBgImage: () => void;
}

export const BackgroundSection: React.FC<BackgroundSectionProps> = ({
  background,
  isUploadingBg,
  bgInputRef,
  setAppearance,
  onSolidBgChange,
  onBgUpload,
  onRemoveBgImage
}) => {
  const [selectedCategory, setSelectedCategory] = useState<'Semua' | 'Scandinavian 2D' | 'Studio & Seni'>('Semua');

  const filteredWallpapers = selectedCategory === 'Semua'
    ? PRESET_WALLPAPERS
    : PRESET_WALLPAPERS.filter(w => w.category === selectedCategory);

  const activePreset = PRESET_WALLPAPERS.find(w => w.imageUrl === background.imageUrl);
  return (
    <div className="bg-white p-6 rounded-3xl border border-stone-200/80 shadow-sm space-y-4">
      <div className="flex items-center justify-between border-b border-stone-100 pb-3">
        <div className="flex items-center gap-2">
          <Eye className="w-4 h-4 text-brand-teal" />
          <h2 className="text-sm font-bold text-stone-900 uppercase tracking-wider">
            2. Latar Belakang (Background)
          </h2>
        </div>
        <span className="text-[11px] text-stone-400 font-medium">Gradien, Warna, atau Foto</span>
      </div>

      {/* Pilihan Tipe Latar Belakang */}
      <div className="flex gap-2">
        {(['gradient', 'color', 'image'] as const).map(type => (
          <button
            key={type}
            type="button"
            onClick={() => setAppearance(prev => {
              let newValue = prev.background.value;
              let newImageUrl = prev.background.imageUrl;

              if (type === 'color' && !HEX_COLOR_REGEX.test(newValue)) {
                newValue = '#f5f5f4';
              } else if (type === 'gradient' && !newValue.startsWith('linear-gradient')) {
                newValue = 'linear-gradient(180deg, #f0fdf9 0%, #f5f5f4 100%)';
              } else if (type === 'image') {
                newValue = '#fdfbf7';
                if (!newImageUrl) {
                  newImageUrl = '/background-appearance/01-scandi-organic-waves.webp';
                }
              }

              return {
                ...prev,
                preset: 'custom',
                background: { ...prev.background, type, value: newValue, imageUrl: newImageUrl }
              };
            })}
            className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition capitalize cursor-pointer border ${
              background.type === type
                ? 'bg-stone-900 text-white border-stone-900 shadow-sm'
                : 'bg-stone-50 hover:bg-stone-100 text-stone-600 border-stone-200'
            }`}
          >
            {type === 'gradient' ? 'Gradien Halus' : type === 'color' ? 'Warna Solid' : 'Wallpaper Tema'}
          </button>
        ))}
      </div>

      {/* Konten Berdasarkan Tipe Background */}
      {background.type === 'gradient' && (
        <div className="space-y-3 pt-2">
          <label className="text-xs font-bold text-stone-700 block">Pilih Palet Gradien Halus & Nyaman</label>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {GRADIENT_OPTIONS.map((g, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  const isLight = !g.isDark;
                  setAppearance(prev => ({
                    ...prev,
                    preset: 'custom',
                    background: { ...prev.background, type: 'gradient', value: g.value },
                    typography: {
                      ...prev.typography,
                      headingColor: isLight ? '#0f172a' : '#ffffff',
                      bioColor: isLight ? '#475569' : '#cbd5e1'
                    }
                  }));
                }}
                className={`h-12 rounded-xl border flex items-center justify-center text-[10px] font-bold shadow-xs transition p-2 cursor-pointer ${
                  background.value === g.value ? 'ring-2 ring-brand-teal border-stone-800' : 'border-stone-200'
                }`}
                style={{ background: g.value, color: g.isDark ? '#ffffff' : '#1c1917' }}
              >
                <span className="drop-shadow-xs">{g.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {background.type === 'color' && (
        <div className="space-y-3 pt-2">
          <label className="text-xs font-bold text-stone-700 block">Pilihan Warna Solid</label>
          <div className="flex flex-wrap gap-2.5 items-center">
            {SOLID_OPTIONS.map((s, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => onSolidBgChange(s.value)}
                className={`w-9 h-9 rounded-xl border-2 transition cursor-pointer ${
                  background.value === s.value ? 'ring-2 ring-brand-teal border-stone-800 scale-110' : 'border-stone-200'
                }`}
                style={{ backgroundColor: s.value }}
                title={s.label}
              />
            ))}
            
            {/* Custom Color Input */}
            <div className="flex items-center gap-2 pl-2 border-l border-stone-200">
              <input
                type="color"
                value={background.value.startsWith('#') ? background.value : '#f5f5f4'}
                onChange={(e) => onSolidBgChange(e.target.value)}
                className="w-9 h-9 rounded-xl cursor-pointer border border-stone-300 p-0.5 bg-white"
              />
              <span className="text-xs text-stone-500 font-mono">Pilih Bebas</span>
            </div>
          </div>
        </div>
      )}

      {background.type === 'image' && (
        <div className="space-y-4 pt-2">
          {/* Wallpaper Aktif Banner */}
          {background.imageUrl && (
            <div className="p-3 bg-stone-50 rounded-2xl border border-stone-200 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-12 h-16 rounded-lg overflow-hidden border border-stone-200 shrink-0 shadow-xs">
                  <img 
                    src={getMediaUrl(background.imageUrl)} 
                    alt="Wallpaper preview" 
                    className="w-full h-full object-cover" 
                  />
                </div>
                <div className="truncate text-xs">
                  <span className="font-bold text-stone-800 block truncate">
                    {activePreset ? activePreset.name : 'Wallpaper Kustom Aktif'}
                  </span>
                  <span className="text-[10px] text-stone-400">
                    {activePreset ? `${activePreset.category} • Format WebP Cepat` : 'Rasio Portrait Smartphone (9:16)'}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => bgInputRef.current?.click()}
                  disabled={isUploadingBg}
                  className="py-1.5 px-3 rounded-lg bg-stone-200 hover:bg-stone-300 text-stone-800 text-xs font-bold transition cursor-pointer flex items-center gap-1.5"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Ganti File</span>
                </button>
                <button
                  type="button"
                  onClick={onRemoveBgImage}
                  className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                  title="Kembalikan ke Gradien"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* Galeri Koleksi Wallpaper Bawaan */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-stone-800 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-brand-teal" />
                <span>Pilihan Wallpaper Bawaan ({PRESET_WALLPAPERS.length} Tema)</span>
              </label>
              <span className="text-[10px] text-stone-400 font-medium">1-Klik Terapkan</span>
            </div>

            {/* Filter Kategori */}
            <div className="flex gap-1.5">
              {(['Semua', 'Scandinavian 2D', 'Studio & Seni'] as const).map(cat => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`text-[11px] font-bold px-2.5 py-1 rounded-lg transition cursor-pointer ${
                    selectedCategory === cat
                      ? 'bg-brand-teal text-white shadow-xs'
                      : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            {/* Grid Thumbnail Wallpaper */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 max-h-[360px] overflow-y-auto p-1 border border-stone-100 rounded-2xl bg-stone-50/40">
              {filteredWallpapers.map((wp) => {
                const isSelected = background.imageUrl === wp.imageUrl;
                return (
                  <div
                    key={wp.id}
                    onClick={() => {
                      setAppearance(prev => ({
                        ...prev,
                        preset: 'custom',
                        background: {
                          ...prev.background,
                          type: 'image',
                          value: wp.fallbackColor,
                          imageUrl: wp.imageUrl
                        },
                        typography: {
                          ...prev.typography,
                          headingColor: wp.recommendedHeadingColor,
                          bioColor: wp.recommendedBioColor,
                          ...(wp.recommendedCardStyle ? { cardStyle: wp.recommendedCardStyle } : {})
                        }
                      }));
                    }}
                    className={`group relative rounded-xl border-2 overflow-hidden transition-all cursor-pointer flex flex-col bg-white ${
                      isSelected
                        ? 'border-brand-teal ring-2 ring-brand-teal/40 shadow-sm'
                        : 'border-stone-200 hover:border-stone-300 hover:shadow-xs'
                    }`}
                  >
                    {/* Thumbnail Image Rasio 9:16 */}
                    <div className="w-full aspect-[9/16] bg-stone-100 relative overflow-hidden">
                      <img
                        src={getMediaUrl(wp.thumbnailUrl)}
                        alt={wp.name}
                        loading="lazy"
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />

                      {/* Badge Label */}
                      <span className="absolute top-1.5 left-1.5 text-[8px] font-bold px-1.5 py-0.5 rounded-md bg-stone-900/75 text-white backdrop-blur-xs">
                        {wp.badge}
                      </span>

                      {/* Checkmark jika dipilih */}
                      {isSelected && (
                        <div className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-brand-teal text-white flex items-center justify-center shadow-md">
                          <Check className="w-3 h-3 stroke-[3]" />
                        </div>
                      )}
                    </div>

                    {/* Metadata Singkat */}
                    <div className="p-2 flex-1 flex flex-col justify-between">
                      <span className="text-[11px] font-bold text-stone-800 line-clamp-1 block">
                        {wp.name}
                      </span>
                      <span className="text-[9px] text-stone-400 line-clamp-1 block mt-0.5">
                        {wp.category}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Opsi Unggah File Mandiri */}
          <div className="pt-2 border-t border-stone-100">
            <input
              type="file"
              ref={bgInputRef as any}
              onChange={onBgUpload}
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
            />
            <button
              type="button"
              onClick={() => !isUploadingBg && bgInputRef.current?.click()}
              disabled={isUploadingBg}
              className={`w-full py-2.5 px-4 rounded-xl border border-dashed border-stone-300 hover:border-brand-teal text-stone-600 hover:text-brand-teal text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer bg-stone-50/50 hover:bg-teal-50/20 ${
                isUploadingBg ? 'opacity-50 pointer-events-none' : ''
              }`}
            >
              <Upload className="w-4 h-4 text-stone-400" />
              <span>{isUploadingBg ? 'Mengunggah Wallpaper...' : 'Atau Unggah Wallpaper Kustom Sendiri (Maks 3MB)'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
