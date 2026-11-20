import { Eye, MessageCircle, Video, Flame, ShoppingBag, HelpCircle } from 'lucide-react';
import { StoreAppearanceConfig, SectionBlockType, FaqItem } from '../../types';

// Nilai dasar ekstensi modular etalase toko digital
export const BASE_EXTENSIONS = {
  sectionsOrder: [
    'profile',
    'social_links',
    'video_teaser',
    'featured_product',
    'catalog',
    'faq'
  ] as SectionBlockType[],
  socialLinks: {
    enabled: true,
    style: 'colored' as const,
    whatsapp: null as string | null,
    instagram: null as string | null,
    tiktok: null as string | null,
    youtube: null as string | null,
    linkedin: null as string | null,
    facebook: null as string | null
  },
  videoTeaser: {
    enabled: false,
    title: null as string | null,
    videoUrl: null as string | null,
    aspectRatio: '16:9' as const
  },
  featuredProduct: {
    enabled: false,
    productId: null as string | null,
    badgeText: 'UNGGULAN',
    animationStyle: 'pulse' as const
  },
  faq: {
    enabled: false,
    title: 'Pertanyaan yang Sering Diajukan (FAQ)',
    items: [] as FaqItem[]
  }
};

// Metadata seksi untuk kontrol blok modular
export const SECTION_METADATA: Record<SectionBlockType, { name: string; description: string; canDisable: boolean; icon: any }> = {
  profile: { name: 'Profil & Bio Toko', description: 'Avatar, nama toko, lencana terverifikasi & bio guru', canDisable: false, icon: Eye },
  social_links: { name: 'Ikon Media Sosial', description: 'Baris akun medsos resmi & tombol chat WhatsApp', canDisable: true, icon: MessageCircle },
  video_teaser: { name: 'Video Pengantar / Teaser', description: 'Video YouTube pengantar modul atau profil guru', canDisable: true, icon: Video },
  featured_product: { name: 'Sorot Produk Unggulan', description: 'Kartu modul pilihan dengan animasi penarik perhatian', canDisable: true, icon: Flame },
  catalog: { name: 'Katalog Produk Resmi', description: 'Pencarian & grid/list seluruh modul lolos kurasi', canDisable: false, icon: ShoppingBag },
  faq: { name: 'Tanya Jawab (FAQ)', description: 'Accordion pertanyaan seputar modul ajar & lisensi Canva', canDisable: true, icon: HelpCircle }
};

// 5 Preset Tema Edukatif yang Seamless & Nyaman Sesuai Standar UI Asisten Guru
export const PRESET_THEMES: Record<string, {
  name: string;
  description: string;
  badge: string;
  config: StoreAppearanceConfig;
}> = {
  'emerald-scholar': {
    name: 'Asisten Guru Emerald',
    description: 'Estetika resmi Asisten Guru: bersih, menenangkan, elegan dengan aksen teal',
    badge: 'Resmi',
    config: {
      preset: 'emerald-scholar',
      background: {
        type: 'color',
        value: '#f5f5f4',
        imageUrl: null
      },
      button: {
        style: 'fill',
        radius: 'rounded',
        bgColor: '#0D5B52',
        textColor: '#ffffff',
        borderColor: null
      },
      typography: {
        fontFamily: 'Plus Jakarta Sans',
        headingColor: '#1c1917',
        bioColor: '#57534e'
      },
      catalogLayout: 'grid',
      socialLinksStyle: 'colored',
      ...BASE_EXTENSIONS
    }
  },
  'scandi-minimalist': {
    name: 'Scandinavian Boho',
    description: 'Estetika flat 2D organik Skandinavia dengan palet sage, terracotta & kanvas krem lapang',
    badge: 'Favorit',
    config: {
      preset: 'scandi-minimalist',
      background: {
        type: 'image',
        value: '#fdfbf7',
        imageUrl: '/background-appearance/01-scandi-organic-waves.webp'
      },
      button: {
        style: 'fill',
        radius: 'rounded',
        bgColor: '#0D5B52',
        textColor: '#ffffff',
        borderColor: null
      },
      typography: {
        fontFamily: 'Outfit',
        headingColor: '#1c1917',
        bioColor: '#57534e',
        cardStyle: 'none'
      },
      catalogLayout: 'grid',
      socialLinksStyle: 'colored',
      ...BASE_EXTENSIONS
    }
  },
  'scandi-botanical': {
    name: 'Nordic Sun & Flora',
    description: 'Lengkungan matahari terbit & dedaunan hangat untuk nuansa materi edukasi ramah',
    badge: 'Hangat',
    config: {
      preset: 'scandi-botanical',
      background: {
        type: 'image',
        value: '#fdfbf7',
        imageUrl: '/background-appearance/02-scandi-sun-botanical.webp'
      },
      button: {
        style: 'shadow-soft',
        radius: 'pill',
        bgColor: '#c2410c',
        textColor: '#ffffff',
        borderColor: null
      },
      typography: {
        fontFamily: 'Plus Jakarta Sans',
        headingColor: '#1c1917',
        bioColor: '#78350f',
        cardStyle: 'none'
      },
      catalogLayout: 'grid',
      socialLinksStyle: 'colored',
      ...BASE_EXTENSIONS
    }
  },
  'minimal-slate': {
    name: 'Minimalist Clean White',
    description: 'Kanvas putih bersih & modern layaknya galeri karya profesional',
    badge: 'Minimalis',
    config: {
      preset: 'minimal-slate',
      background: {
        type: 'color',
        value: '#ffffff',
        imageUrl: null
      },
      button: {
        style: 'fill',
        radius: 'rounded',
        bgColor: '#1c1917',
        textColor: '#ffffff',
        borderColor: null
      },
      typography: {
        fontFamily: 'Plus Jakarta Sans',
        headingColor: '#0f172a',
        bioColor: '#64748b'
      },
      catalogLayout: 'list',
      socialLinksStyle: 'monochrome',
      ...BASE_EXTENSIONS
    }
  },
  'pastel-mint': {
    name: 'Soft Sage & Mint',
    description: 'Nuansa gradien sage lembut yang menenangkan & ramah bagi siswa',
    badge: 'Lembut',
    config: {
      preset: 'pastel-mint',
      background: {
        type: 'gradient',
        value: 'linear-gradient(180deg, #ecfdf5 0%, #f0fdf4 100%)',
        imageUrl: null
      },
      button: {
        style: 'fill',
        radius: 'pill',
        bgColor: '#0D5B52',
        textColor: '#ffffff',
        borderColor: null
      },
      typography: {
        fontFamily: 'Outfit',
        headingColor: '#064e3b',
        bioColor: '#047857'
      },
      catalogLayout: 'grid',
      socialLinksStyle: 'colored',
      ...BASE_EXTENSIONS
    }
  },
  'academic-navy': {
    name: 'Academic Soft Blue',
    description: 'Gradien biru es halus yang formal & kredibel untuk institusi pendidikan',
    badge: 'Formal',
    config: {
      preset: 'academic-navy',
      background: {
        type: 'gradient',
        value: 'linear-gradient(180deg, #f0f7ff 0%, #f8fafc 100%)',
        imageUrl: null
      },
      button: {
        style: 'fill',
        radius: 'pill',
        bgColor: '#1e40af',
        textColor: '#ffffff',
        borderColor: null
      },
      typography: {
        fontFamily: 'Inter',
        headingColor: '#1e3a8a',
        bioColor: '#2563eb'
      },
      catalogLayout: 'grid',
      socialLinksStyle: 'pill',
      ...BASE_EXTENSIONS
    }
  },
  'warm-terracotta': {
    name: 'Warm Ivory & Sand',
    description: 'Nuansa krem hangat bersahabat, cocok untuk modul ajar PAUD/SD & materi kreatif',
    badge: 'Hangat',
    config: {
      preset: 'warm-terracotta',
      background: {
        type: 'gradient',
        value: 'linear-gradient(180deg, #fdfbf7 0%, #f9f6f0 100%)',
        imageUrl: null
      },
      button: {
        style: 'shadow-soft',
        radius: 'rounded',
        bgColor: '#c2410c',
        textColor: '#ffffff',
        borderColor: null
      },
      typography: {
        fontFamily: 'Outfit',
        headingColor: '#451a03',
        bioColor: '#78350f'
      },
      catalogLayout: 'grid',
      socialLinksStyle: 'colored',
      ...BASE_EXTENSIONS
    }
  }
};

export const GRADIENT_OPTIONS = [
  { label: 'Asisten Guru Mint', value: 'linear-gradient(180deg, #f0fdf9 0%, #f5f5f4 100%)', isDark: false },
  { label: 'Airy Sage', value: 'linear-gradient(180deg, #ecfdf5 0%, #f0fdf4 100%)', isDark: false },
  { label: 'Warm Sand', value: 'linear-gradient(180deg, #fdfbf7 0%, #f9f6f0 100%)', isDark: false },
  { label: 'Academic Soft Blue', value: 'linear-gradient(180deg, #f0f7ff 0%, #f8fafc 100%)', isDark: false },
  { label: 'Clean Slate Fog', value: 'linear-gradient(180deg, #f8fafc 0%, #e2e8f0 100%)', isDark: false },
  { label: 'Executive Deep Teal', value: 'linear-gradient(180deg, #073832 0%, #0d5b52 100%)', isDark: true }
];

export const SOLID_OPTIONS = [
  { label: 'Stone Light (Asisten Guru)', value: '#f5f5f4' },
  { label: 'Pure White', value: '#ffffff' },
  { label: 'Soft Ivory', value: '#fdfbf7' },
  { label: 'Soft Sage', value: '#f0fdf4' },
  { label: 'Deep Brand Teal', value: '#073832' },
  { label: 'Minimal Dark', value: '#0f172a' }
];

export const HEX_COLOR_REGEX = /^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$/;

export interface PresetWallpaper {
  id: string;
  name: string;
  category: 'Scandinavian 2D' | 'Studio & Seni';
  badge: string;
  description: string;
  thumbnailUrl: string;
  imageUrl: string;
  fallbackColor: string;
  recommendedHeadingColor: string;
  recommendedBioColor: string;
  recommendedCardStyle?: 'none' | 'glass' | 'solid' | 'soft';
}

export const PRESET_WALLPAPERS: PresetWallpaper[] = [
  {
    id: 'scandi-organic-waves',
    name: 'Scandi Organic Waves',
    category: 'Scandinavian 2D',
    badge: 'Favorit',
    description: 'Kurva organik dinamis khas seni Matisse / Scandinavian Boho palet sage, terracotta & mustard',
    thumbnailUrl: '/background-appearance/01-scandi-organic-waves.webp',
    imageUrl: '/background-appearance/01-scandi-organic-waves.webp',
    fallbackColor: '#fdfbf7',
    recommendedHeadingColor: '#1c1917',
    recommendedBioColor: '#57534e',
    recommendedCardStyle: 'none'
  },
  {
    id: 'scandi-sun-botanical',
    name: 'Nordic Sun & Flora',
    category: 'Scandinavian 2D',
    badge: 'Hangat',
    description: 'Lengkungan matahari terbit & dedaunan hangat untuk nuansa ramah materi edukasi',
    thumbnailUrl: '/background-appearance/02-scandi-sun-botanical.webp',
    imageUrl: '/background-appearance/02-scandi-sun-botanical.webp',
    fallbackColor: '#fdfbf7',
    recommendedHeadingColor: '#1c1917',
    recommendedBioColor: '#78350f',
    recommendedCardStyle: 'none'
  },
  {
    id: 'scandi-pebbles-teal',
    name: 'Zen River Stones',
    category: 'Scandinavian 2D',
    badge: 'Resmi',
    description: 'Batu sungai organik beraksen deep teal khas Asisten Guru, sage, & oker hangat',
    thumbnailUrl: '/background-appearance/03-scandi-pebbles-teal.webp',
    imageUrl: '/background-appearance/03-scandi-pebbles-teal.webp',
    fallbackColor: '#f8fafc',
    recommendedHeadingColor: '#0f172a',
    recommendedBioColor: '#334155',
    recommendedCardStyle: 'none'
  },
  {
    id: 'scandi-hills-arch',
    name: 'Scandinavian Hills',
    category: 'Scandinavian 2D',
    badge: 'Tenang',
    description: 'Pemandangan bukit landai berlapis & jendela lengkung minimalis bernuansa damai',
    thumbnailUrl: '/background-appearance/04-scandi-hills-arch.webp',
    imageUrl: '/background-appearance/04-scandi-hills-arch.webp',
    fallbackColor: '#fdfbf7',
    recommendedHeadingColor: '#1c1917',
    recommendedBioColor: '#57534e',
    recommendedCardStyle: 'none'
  },
  {
    id: 'scandi-modern-curves',
    name: 'Modern Nordic Flora',
    category: 'Scandinavian 2D',
    badge: 'Estetik',
    description: 'Blok lengkung asimetris modern yang dipadukan dengan ilustrasi garis botani estetik',
    thumbnailUrl: '/background-appearance/05-scandi-modern-curves.webp',
    imageUrl: '/background-appearance/05-scandi-modern-curves.webp',
    fallbackColor: '#fdfbf7',
    recommendedHeadingColor: '#1c1917',
    recommendedBioColor: '#57534e',
    recommendedCardStyle: 'none'
  },
  {
    id: 'flat-bauhaus-arches',
    name: 'Bauhaus Geometric 2D',
    category: 'Scandinavian 2D',
    badge: 'Modern',
    description: 'Bingkai geometris busur 2D datar presisi bernuansa forest teal dan sandstone',
    thumbnailUrl: '/background-appearance/06-flat-2d-bauhaus-arches.webp',
    imageUrl: '/background-appearance/06-flat-2d-bauhaus-arches.webp',
    fallbackColor: '#fdfbf7',
    recommendedHeadingColor: '#0f172a',
    recommendedBioColor: '#334155',
    recommendedCardStyle: 'none'
  },
  {
    id: 'emerald-scholar-luxury',
    name: 'Emerald Glass Ribbon',
    category: 'Studio & Seni',
    badge: 'Signature',
    description: 'Kurva kaca zamrud elegan & mewah standar resmi Asisten Guru',
    thumbnailUrl: '/background-appearance/07-emerald-scholar-signature.webp',
    imageUrl: '/background-appearance/07-emerald-scholar-signature.webp',
    fallbackColor: '#073832',
    recommendedHeadingColor: '#064e3b',
    recommendedBioColor: '#047857',
    recommendedCardStyle: 'glass'
  },
  {
    id: 'academic-navy-tech',
    name: 'Academic Blueprint',
    category: 'Studio & Seni',
    badge: 'Formal',
    description: 'Garis isometrik cetak biru modern untuk sains, IT & MIPA',
    thumbnailUrl: '/background-appearance/08-academic-navy-tech.webp',
    imageUrl: '/background-appearance/08-academic-navy-tech.webp',
    fallbackColor: '#0f172a',
    recommendedHeadingColor: '#1e3a8a',
    recommendedBioColor: '#2563eb',
    recommendedCardStyle: 'glass'
  },
  {
    id: 'fluid-pastel-waves',
    name: 'Fluid Silk Pastel',
    category: 'Studio & Seni',
    badge: 'Dinamis',
    description: 'Pita sutra dinamis gradasi pastel sage, peach & lavender',
    thumbnailUrl: '/background-appearance/09-fluid-pastel-waves.webp',
    imageUrl: '/background-appearance/09-fluid-pastel-waves.webp',
    fallbackColor: '#f8fafc',
    recommendedHeadingColor: '#1c1917',
    recommendedBioColor: '#475569',
    recommendedCardStyle: 'soft'
  },
  {
    id: 'minimalist-studio-linen',
    name: 'Minimalist Studio Linen',
    category: 'Studio & Seni',
    badge: 'Netral',
    description: 'Kain linen jatuh elegan dengan bayangan jendela pagi yang tenang',
    thumbnailUrl: '/background-appearance/10-minimalist-studio-linen.webp',
    imageUrl: '/background-appearance/10-minimalist-studio-linen.webp',
    fallbackColor: '#f5f5f4',
    recommendedHeadingColor: '#1c1917',
    recommendedBioColor: '#57534e',
    recommendedCardStyle: 'none'
  },
  {
    id: 'warm-paper-botanical',
    name: 'Warm Paper & Botanicals',
    category: 'Studio & Seni',
    badge: 'Kreatif',
    description: 'Tekstur kertas seni dengan ornamen cat air floral alami hangat',
    thumbnailUrl: '/background-appearance/11-warm-paper-botanical.webp',
    imageUrl: '/background-appearance/11-warm-paper-botanical.webp',
    fallbackColor: '#fdfbf7',
    recommendedHeadingColor: '#451a03',
    recommendedBioColor: '#78350f',
    recommendedCardStyle: 'none'
  }
];
