import React, { useState, useEffect, Suspense } from 'react';
import { Article, Category, UserProfile, Tag, ArticleStats, Product, PostRevision, PostRevisionHistoryItem } from './types';
import { Navigation, ActiveTab } from './components/Navigation';
import { ErrorBoundary } from './components/ErrorBoundary';

const ArticleEditor = React.lazy(() => import('./components/ArticleEditor').then(m => ({ default: m.ArticleEditor })));
const ArticleList = React.lazy(() => import('./components/ArticleList').then(m => ({ default: m.ArticleList })));
const ProductEditor = React.lazy(() => import('./components/ProductEditor').then(m => ({ default: m.ProductEditor })));
const ProductList = React.lazy(() => import('./components/ProductList').then(m => ({ default: m.ProductList })));
const ProductCuration = React.lazy(() => import('./components/ProductCuration').then(m => ({ default: m.ProductCuration })));
const CategorySettings = React.lazy(() => import('./components/CategorySettings').then(m => ({ default: m.CategorySettings })));
const ProfileSettings = React.lazy(() => import('./components/ProfileSettings').then(m => ({ default: m.ProfileSettings })));
const UserSettings = React.lazy(() => import('./components/UserSettings').then(m => ({ default: m.UserSettings })));
const SiteSettings = React.lazy(() => import('./components/SiteSettings').then(m => ({ default: m.SiteSettings })));
const Glosarium = React.lazy(() => import('./components/Glosarium').then(m => ({ default: m.Glosarium })));
const AiIntegrationTab = React.lazy(() => import('./components/AiIntegrationTab').then(m => ({ default: m.AiIntegrationTab })));
const Dashboard = React.lazy(() => import('./components/Dashboard').then(m => ({ default: m.Dashboard })));
const LegalSettings = React.lazy(() => import('./components/LegalSettings').then(m => ({ default: m.LegalSettings })));
const EarningsAdminPanel = React.lazy(() => import('./components/EarningsAdminPanel').then(m => ({ default: m.EarningsAdminPanel })));
const SellerApprovalList = React.lazy(() => import('./components/SellerApprovalList').then(m => ({ default: m.SellerApprovalList })));
const WriterApprovalList = React.lazy(() => import('./components/WriterApprovalList').then(m => ({ default: m.WriterApprovalList })));
const WriterOnboardingForm = React.lazy(() => import('./components/WriterOnboardingForm').then(m => ({ default: m.WriterOnboardingForm })));
const PendingWriterApprovalView = React.lazy(() => import('./components/PendingWriterApprovalView').then(m => ({ default: m.PendingWriterApprovalView })));
const Login = React.lazy(() => import('./components/Login').then(m => ({ default: m.Login })));
const ForgotPassword = React.lazy(() => import('./components/ForgotPassword').then(m => ({ default: m.ForgotPassword })));
const ResetPassword = React.lazy(() => import('./components/ResetPassword').then(m => ({ default: m.ResetPassword })));

import api, { setAccessToken, handleApiError } from './utils/api';
import { Loader2 } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useToast } from './context/ToastContext';
import { useConfirm } from './context/ConfirmContext';

export default function App() {
  const { error: showError, warning } = useToast();
  const { show: showConfirm } = useConfirm();
  
  // Auth state
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [isInitializing, setIsInitializing] = useState<boolean>(true);
  const [authView, setAuthView] = useState<'login' | 'forgot-password' | 'reset-password'>('login');
  const [resetToken, setResetToken] = useState<string | null>(null);
  
  // Data state
  const [articles, setArticles] = useState<Article[]>([]);
  const [globalStats, setGlobalStats] = useState<ArticleStats>({
    totalArticles: 0,
    totalWords: 0,
    avgScore: 0,
    avgGeoScore: 0,
    totalViews: 0,
    publishedCount: 0,
    pendingCurationCount: 0,
    revisionCount: 0,
    draftCount: 0
  });
  const [currentFilters, setCurrentFilters] = useState({ search: '', categoryId: 'all', status: 'all', sort: 'newest' });
  const [hasMoreArticles, setHasMoreArticles] = useState<boolean>(false);
  const [articleOffset, setArticleOffset] = useState<number>(0);
  const [isLoadingMore, setIsLoadingMore] = useState<boolean>(false);
  const [categories, setCategories] = useState<Category[]>([]);
  const [hasMoreCategories, setHasMoreCategories] = useState<boolean>(false);
  const [categoryOffset, setCategoryOffset] = useState<number>(0);
  const [isLoadingMoreCategories, setIsLoadingMoreCategories] = useState<boolean>(false);
  const [tags, setTags] = useState<Tag[]>([]);
  const [pendingWriterCount, setPendingWriterCount] = useState<number>(0);

  // Product state
  const [products, setProducts] = useState<Product[]>([]);
  const [currentProduct, setCurrentProduct] = useState<Product | null>(null);
  const [productOffset, setProductOffset] = useState<number>(0);
  const [hasMoreProducts, setHasMoreProducts] = useState<boolean>(false);
  const [isLoadingMoreProducts, setIsLoadingMoreProducts] = useState<boolean>(false);
  const [curationTargetProductId, setCurationTargetProductId] = useState<string | null>(null);
  const [pendingProductCurationCount, setPendingProductCurationCount] = useState<number>(0);

  const [profile, setProfile] = useState<UserProfile>({
    name: '',
    email: '',
    avatarUrl: '',
    role: '',
    targetMinWords: 1200,
    targetKeywordDensity: 1.5,
    monthlyArticleGoal: 10,
    monthlyWordGoal: 12000,
    preferredTone: 'Profesional & Inspiratif',
    mainLanguage: 'id-ID',
    bio: '',
    primaryNiche: '',
    portfolioUrl: '',
    writerStatus: 'none',
    writerRejectionReason: '',
    phoneNumber: ''
  });
  const [currentArticle, setCurrentArticle] = useState<Article | null>(null);

  const fetchGlobalStats = async () => {
    try {
      const res = await api.get('/posts/admin/stats');
      if (res.data?.data) {
        setGlobalStats({
          totalArticles: res.data.data.total_articles || 0,
          totalWords: res.data.data.total_words || 0,
          avgScore: Math.round(res.data.data.avg_score || 0),
          avgGeoScore: Math.round(res.data.data.avg_geo_score || 0),
          totalViews: res.data.data.total_views || 0,
          publishedCount: res.data.data.published_count || 0,
          pendingCurationCount: res.data.data.pending_curation_count || 0,
          revisionCount: res.data.data.revision_count || 0,
          pendingRevisionCount: res.data.data.pending_revision_count || 0,
          requestedRevisionCount: res.data.data.requested_revision_count || 0,
          draftCount: res.data.data.draft_count || 0
        });
      }
    } catch (e) {
      console.error('Failed to fetch stats', e);
    }
  };

  const fetchArticlesList = async (filters: { search: string; categoryId: string; status: string; sort: string }, isLoadMore = false, overrideOffset?: number) => {
    const offset = isLoadMore ? (overrideOffset !== undefined ? overrideOffset : articleOffset) : 0;
    const queryParams = new URLSearchParams();
    queryParams.append('limit', '50');
    queryParams.append('offset', offset.toString());
    if (filters.search) queryParams.append('search', filters.search);
    if (filters.categoryId !== 'all') queryParams.append('category_id', filters.categoryId);
    if (filters.status !== 'all') queryParams.append('status', filters.status);
    if (filters.sort) queryParams.append('sort', filters.sort);

    try {
      const postsRes = await api.get('/posts/admin/all?' + queryParams.toString());
      if (postsRes.data?.data) {
        const safeParse = (val: any) => {
          if (!val) return [];
          try {
            const parsed = typeof val === 'string' ? JSON.parse(val) : val;
            return Array.isArray(parsed) ? parsed.filter(Boolean) : [];
          } catch (e) {
            return [];
          }
        };

        const fetchedArticles = postsRes.data.data.map((p: any) => ({
          id: p.id,
          slug: p.slug,
          title: p.title,
          excerpt: p.excerpt || '',
          content: p.content || '',
          categoryId: p.category_id || '',
          focusKeyword: p.focus_keyword || '',
          secondaryKeywords: safeParse(p.secondary_keywords),
          metaTitle: p.meta_title || '',
          metaDescription: p.meta_description || '',
          status: p.status,
          seoScore: p.seo_score || 0,
          geoScore: p.geo_score || 0,
          geoOriginalAngle: p.geo_original_angle === 1,
          geoComprehensive: p.geo_comprehensive === 1,
          wordCount: p.word_count || 0,
          readingTimeMinutes: p.reading_time_minutes || 0,
          viewCount: p.view_count || 0,
          featuredImage: p.featured_image || '',
          featuredImageAlt: p.featured_image_alt || '',
          featuredImageCaption: p.featured_image_caption || '',
          tagIds: safeParse(p.tag_ids).filter((id: any) => typeof id === 'string' && id.trim().length > 0),
          createdAt: p.created_at || new Date().toISOString(),
          updatedAt: p.updated_at || new Date().toISOString(),
          authorId: p.author_id || undefined,
          authorName: p.author_name || undefined,
          curationNotes: p.curation_notes || undefined,
          version: p.version || 1,
          activeRevisionId: p.active_revision_id || null,
          activeRevisionStatus: p.active_revision_status || null,
          activeRevisionInitiatedBy: p.active_revision_initiated_by || null,
          activeRevisionNotes: p.active_revision_notes || null,
          activeRevisionSummary: p.active_revision_summary || null,
          activeRevisionUpdatedAt: p.active_revision_updated_at || null
        }));
        if (isLoadMore) {
          setArticles(prev => [...prev, ...fetchedArticles]);
        } else {
          setArticles(fetchedArticles);
          if (fetchedArticles.length > 0 && !currentArticle) setCurrentArticle(fetchedArticles[0]);
        }
        setHasMoreArticles(fetchedArticles.length === 50);
        setArticleOffset(offset + 50);
        setCurrentFilters(filters);
      }
    } catch (postsErr) {
      console.error('Failed to fetch articles', postsErr);
    }
  };

  const fetchPendingProductCurationCount = async () => {
    try {
      const res = await api.get('/products/admin/curation-queue?limit=1');
      if (res.data?.totalUnfiltered !== undefined) {
        setPendingProductCurationCount(res.data.totalUnfiltered);
      } else if (res.data?.total !== undefined) {
        setPendingProductCurationCount(res.data.total);
      }
    } catch (err) {
      console.error('Failed to fetch pending product curation count', err);
    }
  };

  const fetchProductsList = async (isLoadMore = false, overrideOffset?: number) => {
    const offset = isLoadMore ? (overrideOffset !== undefined ? overrideOffset : productOffset) : 0;
    try {
      const res = await api.get(`/products/admin/all?limit=50&offset=${offset}&include_description=true`);
      if (res.data?.data) {
        const fetchedProducts: Product[] = res.data.data.map((p: any) => ({
          id: p.id,
          slug: p.slug,
          title: p.title,
          description: p.description || '',
          price: p.price || 0,
          original_price: p.original_price ?? null,
          cover_image_key: p.cover_image_key ?? null,
          cover_image_alt: p.cover_image_alt ?? null,
          detail_image_1_key: p.detail_image_1_key ?? null,
          detail_image_1_alt: p.detail_image_1_alt ?? null,
          detail_image_2_key: p.detail_image_2_key ?? null,
          detail_image_2_alt: p.detail_image_2_alt ?? null,
          detail_image_3_key: p.detail_image_3_key ?? null,
          detail_image_3_alt: p.detail_image_3_alt ?? null,
          file_r2_key: p.file_r2_key ?? null,
          status: p.status,
          category_id: p.category_id ?? null,
          meta_title: p.meta_title ?? null,
          meta_description: p.meta_description ?? null,
          view_count: p.view_count || 0,
          sales_count: p.sales_count || 0,
          author_id: p.author_id,
          author_name: p.author_name,
          review_notes: p.review_notes ?? null,
          submitted_for_review_at: p.submitted_for_review_at ?? null,
          reviewed_at: p.reviewed_at ?? null,
          reviewed_by: p.reviewed_by ?? null,
          created_at: p.created_at || new Date().toISOString(),
        }));

        if (isLoadMore) {
          setProducts(prev => [...prev, ...fetchedProducts]);
        } else {
          setProducts(fetchedProducts);
        }
        setHasMoreProducts(fetchedProducts.length === 50);
        setProductOffset(offset + 50);
      }
    } catch (err) {
      console.error('Failed to fetch products', err);
    }
  };

  const fetchProfileAndData = async () => {
    let userRole = '';
    const fetchProfileTask = api.get('/users/me').then(profileRes => {
      let finalAvatarUrl = profileRes.data.avatar_url ?? '';
      if (finalAvatarUrl && finalAvatarUrl.startsWith('/api/')) {
        const baseUrl = api.defaults.baseURL || (import.meta.env.PROD ? '/api' : 'http://localhost:8787/api');
        const origin = baseUrl.startsWith('http') ? baseUrl.replace(/\/api\/?$/, '') : '';
        finalAvatarUrl = `${origin}${finalAvatarUrl}`;
      }

      userRole = profileRes.data.role ?? '';

      setProfile(prev => ({
        ...prev,
        id: profileRes.data.id ?? prev.id,
        name: profileRes.data.name ?? prev.name,
        email: profileRes.data.email ?? prev.email,
        role: profileRes.data.role ?? prev.role,
        avatarUrl: finalAvatarUrl,
        bio: profileRes.data.bio ?? '',
        portfolioUrl: profileRes.data.portfolio_url ?? profileRes.data.writing_sample_url ?? '',
        targetMinWords: profileRes.data.target_min_words ?? 0,
        targetKeywordDensity: profileRes.data.target_keyword_density ?? 0,
        preferredTone: profileRes.data.preferred_tone ?? '',
        mainLanguage: profileRes.data.main_language ?? '',
        monthlyArticleGoal: profileRes.data.monthly_article_goal ?? 0,
        monthlyWordGoal: profileRes.data.monthly_word_goal ?? 0,
        primaryNiche: profileRes.data.primary_niche ?? '',
        writerStatus: profileRes.data.writer_status ?? 'none',
        writerRejectionReason: profileRes.data.writer_rejection_reason ?? '',
        phoneNumber: profileRes.data.phone_number ?? '',
        socialLinkedin: profileRes.data.social_linkedin ?? '',
        socialTwitter: profileRes.data.social_twitter ?? '',
        socialInstagram: profileRes.data.social_instagram ?? '',
        socialFacebook: profileRes.data.social_facebook ?? '',
        socialTiktok: profileRes.data.social_tiktok ?? '',
        coverUrl: profileRes.data.cover_url ?? '',
        mcpBlacklisted: Number(profileRes.data.mcp_blacklisted) === 1,
        mcpBlacklistReason: profileRes.data.mcp_blacklist_reason ?? null
      }));
    }).catch(profileErr => console.error('Failed to fetch profile', profileErr));

    const fetchCategoriesTask = api.get('/categories?limit=100&offset=0').then(catRes => {
      if (catRes.data?.data) {
        const fetchedCategories = catRes.data.data.map((c: any) => ({
          id: c.id,
          name: c.name,
          slug: c.slug,
          type: c.type || 'article',
          description: c.description || '',
          targetKeywords: Array.isArray(c.target_keywords) ? c.target_keywords : (c.target_keywords ? JSON.parse(c.target_keywords) : []),
          color: c.color || '#0d9488',
          articleCount: c.article_count || 0,
          productCount: c.product_count || 0,
          parentId: c.parent_id || undefined,
          parentName: c.parent_name || undefined
        }));
        setCategories(fetchedCategories);
        setHasMoreCategories(fetchedCategories.length === 100);
        setCategoryOffset(100);
      }
    }).catch(catErr => console.error('Failed to fetch categories', catErr));

    const fetchTagsTask = api.get('/tags?limit=100').then(tagsRes => {
      if (tagsRes.data?.data) {
        setTags(tagsRes.data.data);
      }
    }).catch(tagsErr => console.error('Failed to fetch tags', tagsErr));

    await Promise.all([
      fetchProfileTask,
      fetchCategoriesTask,
      fetchTagsTask,
      fetchGlobalStats(),
      fetchArticlesList(currentFilters)
    ]);

    // Jika pengguna adalah Editor, Admin, atau Super Admin, ambil antrean calon penulis pending
    const rolesLower = (userRole || '').toLowerCase();
    const isEditorialStaff = rolesLower.includes('super admin') || rolesLower.includes('super_admin') || rolesLower.includes('admin') || rolesLower.includes('editor');
    if (isEditorialStaff) {
      try {
        const pendingWritersRes = await api.get('/users/writers/pending?limit=1');
        if (pendingWritersRes.data?.pagination?.total !== undefined) {
          setPendingWriterCount(pendingWritersRes.data.pagination.total);
        }
      } catch (err) {
        console.error('Failed to fetch pending writer count', err);
      }
    }

    // Jika pengguna adalah Admin atau Super Admin, ambil katalog produk digital dan antrean kurasi produk
    const isAdminOrSuperAdmin = rolesLower.includes('super admin') || rolesLower.includes('super_admin') || rolesLower.includes('admin') || rolesLower.includes('administrator');
    if (isAdminOrSuperAdmin) {
      await Promise.all([
        fetchProductsList(),
        fetchPendingProductCurationCount()
      ]);
    }
  };

  // Initialization: Check URL tokens (Reset password or Hub SSO callback) and Auth status
  useEffect(() => {
    const initializeApp = async () => {
      // Safeguard Domain Canonical: Lemparkan pengunjung asisten-guru.my.id, www.*, atau *.pages.dev ke domain resmi seo.asisten-guru.id
      const currentHost = window.location.hostname.toLowerCase();
      if (currentHost === 'asisten-guru.my.id' || currentHost.startsWith('www.') || currentHost.endsWith('.pages.dev')) {
        window.location.replace('https://seo.asisten-guru.id' + window.location.pathname + window.location.search + window.location.hash);
        return;
      }

      // Proteksi URL /mcp di Sisi Klien: Jalur /mcp adalah protokol mesin AI, bersihkan dari URL browser
      if (window.location.pathname === '/mcp' || window.location.pathname.startsWith('/mcp/')) {
        window.history.replaceState({}, document.title, '/');
      }

      const params = new URLSearchParams(window.location.search);
      const resetTokenParam = params.get('reset_token');
      const ssoTokenParam = params.get('token') || params.get('sso_token');
      const ssoStateParam = params.get('state');
      
      // 1. Tangani alur Reset Password via Token URL
      if (resetTokenParam) {
        setResetToken(resetTokenParam);
        setAuthView('reset-password');
        window.history.replaceState({}, document.title, window.location.pathname === '/mcp' || window.location.pathname.startsWith('/mcp/') ? '/' : window.location.pathname);
        setIsInitializing(false);
        return;
      }

      // 2. Tangani Callback SSO Hub Asisten Guru (Pendaftaran & Login Terpadu)
      if (ssoTokenParam && ssoStateParam) {
        try {
          const ssoRes = await api.post('/auth/sso/hub/callback', {
            token: ssoTokenParam,
            state: ssoStateParam
          });
          if (ssoRes.data?.access_token) {
            setAccessToken(ssoRes.data.access_token);
            setIsAuthenticated(true);
            window.history.replaceState({}, document.title, window.location.pathname === '/mcp' || window.location.pathname.startsWith('/mcp/') ? '/' : window.location.pathname);
            await fetchProfileAndData();
            setIsInitializing(false);
            return;
          }
        } catch (ssoErr) {
          console.error('Gagal memproses autentikasi SSO Hub:', ssoErr);
          showError(handleApiError(ssoErr));
          window.history.replaceState({}, document.title, window.location.pathname === '/mcp' || window.location.pathname.startsWith('/mcp/') ? '/' : window.location.pathname);
        }
      }

      // 3. Verifikasi Sesi Aktif melalui Refresh Token Cookie
      try {
        const response = await api.post('/auth/refresh', {});
        if (response.data?.access_token) {
          setAccessToken(response.data.access_token);
          setIsAuthenticated(true);
          await fetchProfileAndData();
        }
      } catch (err) {
        // Not authenticated or session expired
        setIsAuthenticated(false);
      } finally {
        setIsInitializing(false);
      }
    };

    initializeApp();
  }, []);

  // Handle Load More Categories
  const handleLoadMoreCategories = async () => {
    if (isLoadingMoreCategories || !hasMoreCategories) return;
    setIsLoadingMoreCategories(true);
    try {
      const catRes = await api.get(`/categories?limit=100&offset=${categoryOffset}`);
      if (catRes.data?.data) {
        const fetchedCategories = catRes.data.data.map((c: any) => ({
          id: c.id,
          name: c.name,
          slug: c.slug,
          type: c.type || 'article',
          description: c.description || '',
          targetKeywords: Array.isArray(c.target_keywords) ? c.target_keywords : (c.target_keywords ? JSON.parse(c.target_keywords) : []),
          color: c.color || '#0d9488',
          articleCount: c.article_count || 0,
          productCount: c.product_count || 0,
          parentId: c.parent_id || undefined,
          parentName: c.parent_name || undefined
        }));
        setCategories(prev => [...prev, ...fetchedCategories]);
        setHasMoreCategories(fetchedCategories.length === 100);
        setCategoryOffset(prev => prev + 100);
      }
    } catch (catErr) {
      console.error('Failed to fetch more categories', catErr);
    } finally {
      setIsLoadingMoreCategories(false);
    }
  };

  // Active navigation tab
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState<boolean>(false);

  // Handle Preview
  const handlePreviewArticle = async (article: Article, useRevision = false) => {
    const frontendUrl = import.meta.env.VITE_FRONTEND_URL || 'https://asisten-guru.id';

    try {
      const res = await api.get(`/posts/admin/preview-token/${article.id}${useRevision ? '?revision=1' : ''}`);
      const token = res.data.data;
      const previewSlug = (useRevision && article.activeRevision?.slug) ? article.activeRevision.slug : article.slug;
      window.open(`${frontendUrl}/blog/preview/${previewSlug}?token=${token}`, '_blank');
    } catch (err: any) {
      console.error('Gagal membuat preview token:', err);
      showError('Gagal membuat tautan pratinjau. ' + handleApiError(err));
    }
  };

  // Handle Load More
  const handleLoadMore = async () => {
    if (isLoadingMore || !hasMoreArticles) return;
    setIsLoadingMore(true);
    await fetchArticlesList(currentFilters, true, articleOffset);
    setIsLoadingMore(false);
  };

  // Handle Save / Update Article from Editor
  const handleSaveArticle = async (savedArticle: Article) => {
    try {
      const payload = {
        title: savedArticle.title,
        slug: savedArticle.slug,
        excerpt: savedArticle.excerpt,
        content: savedArticle.content,
        category_id: savedArticle.categoryId,
        focus_keyword: savedArticle.focusKeyword,
        secondary_keywords: savedArticle.secondaryKeywords,
        meta_title: savedArticle.metaTitle,
        meta_description: savedArticle.metaDescription,
        status: savedArticle.status,
        seo_score: savedArticle.seoScore,
        geo_score: savedArticle.geoScore,
        geo_original_angle: savedArticle.geoOriginalAngle ? 1 : 0,
        geo_comprehensive: savedArticle.geoComprehensive ? 1 : 0,
        word_count: savedArticle.wordCount,
        reading_time_minutes: savedArticle.readingTimeMinutes,
        featured_image: savedArticle.featuredImage,
        featured_image_alt: savedArticle.featuredImageAlt,
        featured_image_caption: savedArticle.featuredImageCaption,
        tag_ids: savedArticle.tagIds || [],
        session_media_keys: savedArticle.sessionMediaKeys || [],
        curation_notes: savedArticle.curationNotes ?? null,
        version: savedArticle.version || 1
      };

      const isNew = savedArticle.id.startsWith('art-');

      if (isNew) {
        const response = await api.post('/posts', payload);
        const newId = response.data.id;
        savedArticle.id = newId;
        savedArticle.version = response.data.version || 1;
        setArticles(prev => [savedArticle, ...prev]);
      } else {
        const response = await api.put(`/posts/${savedArticle.id}`, payload);
        savedArticle.version = response.data.version || (savedArticle.version || 1) + 1;
        setArticles(prev => prev.map(a => a.id === savedArticle.id ? savedArticle : a));
      }
      
      setCurrentArticle(savedArticle);
      fetchGlobalStats();
    } catch (err: any) {
      console.error('Gagal menyimpan artikel:', err);
      showError(handleApiError(err));
      throw err;
    }
  };

  // Handle New Article Creation
  const handleNewArticle = () => {
    const defaultArticleCatId = (categories.find(c => c.parentId && (!c.type || c.type === 'article')) || categories.find(c => !c.type || c.type === 'article'))?.id || '';
    const freshArticle: Article = {
      id: `art-${Date.now()}`,
      title: '',
      slug: '',
      content: `<h2>Judul Artikel Anda</h2><p>Tuliskan paragraf pembuka yang langsung menjawab pertanyaan pembaca dan menyertakan kata kunci utama secara alami.</p><h3>1. Sub-Topik Pertama</h3><p>Jelaskan pembahasan secara mendalam dengan contoh kasus atau langkah terstruktur.</p><h3>2. Sub-Topik Kedua</h3><p>Tambahkan wawasan tambahan atau data pendukung.</p><h3>Kesimpulan</h3><p>Berikan rangkuman dan ajakan bertindak (call to action).</p>`,
      excerpt: '',
      categoryId: defaultArticleCatId,
      focusKeyword: '',
      secondaryKeywords: [],
      metaTitle: '',
      metaDescription: '',
      status: 'draft',
      seoScore: 40,
      geoScore: 0,
      wordCount: 80,
      readingTimeMinutes: 1,
      viewCount: 0,
      tagIds: [],
      version: 1,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    setCurrentArticle(freshArticle);
    setActiveTab('buat-artikel');
  };

  const mapRawRevision = (raw: any): PostRevision | null => {
    if (!raw || !raw.id) return null;
    let secKw: string[] = [];
    if (raw.secondary_keywords) {
      try {
        const parsed = typeof raw.secondary_keywords === 'string' ? JSON.parse(raw.secondary_keywords) : raw.secondary_keywords;
        if (Array.isArray(parsed)) secKw = parsed.filter(Boolean);
      } catch {}
    }
    let revTagIds: string[] = [];
    if (raw.tag_ids) {
      try {
        const parsed = typeof raw.tag_ids === 'string' ? JSON.parse(raw.tag_ids) : raw.tag_ids;
        if (Array.isArray(parsed)) revTagIds = parsed.filter((id: any) => typeof id === 'string' && id.trim().length > 0);
      } catch {}
    }
    return {
      id: raw.id,
      postId: raw.post_id,
      title: raw.title || '',
      slug: raw.slug || '',
      content: raw.content || '',
      excerpt: raw.excerpt || '',
      categoryId: raw.category_id || '',
      focusKeyword: raw.focus_keyword || '',
      secondaryKeywords: secKw,
      metaTitle: raw.meta_title || '',
      metaDescription: raw.meta_description || '',
      seoScore: raw.seo_score ?? 0,
      geoScore: raw.geo_score ?? 0,
      geoOriginalAngle: Boolean(raw.geo_original_angle),
      geoComprehensive: Boolean(raw.geo_comprehensive),
      wordCount: raw.word_count ?? 0,
      readingTimeMinutes: raw.reading_time_minutes ?? 1,
      featuredImage: raw.featured_image || '',
      featuredImageAlt: raw.featured_image_alt || '',
      featuredImageCaption: raw.featured_image_caption || '',
      tagIds: revTagIds,
      status: raw.status || 'draft',
      initiatedBy: raw.initiated_by === 'editor' ? 'editor' : 'writer',
      writerSummary: raw.writer_summary ?? null,
      editorNotes: raw.editor_notes ?? null,
      requestedBy: raw.requested_by ?? null,
      reviewedBy: raw.reviewed_by ?? null,
      reviewedAt: raw.reviewed_at ?? null,
      baseVersion: raw.base_version || 1,
      version: raw.version || 1,
      createdAt: raw.created_at || new Date().toISOString(),
      updatedAt: raw.updated_at || new Date().toISOString()
    };
  };

  const fetchAndMapArticleDetail = async (articleId: string, fallback?: Article): Promise<Article | null> => {
    const res = await api.get(`/posts/admin/${articleId}`);
    if (!res.data?.data) return fallback || null;
    const p = res.data.data;
    let currentTagIds = fallback?.tagIds || [];

    if (p.tags_json) {
      try {
        const parsedTags = JSON.parse(p.tags_json);
        currentTagIds = Array.isArray(parsedTags) ? parsedTags.filter(Boolean).map((t: any) => t.id) : [];

        if (currentTagIds.length > 0) {
          setTags(prevTags => {
            const newTags = [...prevTags];
            let modified = false;
            parsedTags.forEach((pt: any) => {
              if (pt && pt.id && !newTags.find(t => t.id === pt.id)) {
                newTags.push({ id: pt.id, name: pt.name, slug: pt.slug });
                modified = true;
              }
            });
            return modified ? newTags : prevTags;
          });
        }
      } catch { }
    }

    let secondaryKeywords: string[] = [];
    if (p.secondary_keywords) {
      try {
        secondaryKeywords = typeof p.secondary_keywords === 'string' ? JSON.parse(p.secondary_keywords) : p.secondary_keywords;
      } catch {}
    }

    const mappedActiveRev = mapRawRevision(p.active_revision);
    const mappedHistory: PostRevisionHistoryItem[] = Array.isArray(p.revision_history)
      ? p.revision_history.map((h: any) => ({
          id: h.id,
          postId: h.post_id,
          status: h.status,
          initiatedBy: h.initiated_by === 'editor' ? 'editor' : 'writer',
          writerSummary: h.writer_summary ?? null,
          editorNotes: h.editor_notes ?? null,
          reviewedAt: h.reviewed_at ?? null,
          createdAt: h.created_at,
          updatedAt: h.updated_at
        }))
      : [];

    return {
      id: p.id,
      title: p.title || fallback?.title || '',
      slug: p.slug || fallback?.slug || '',
      content: p.content || '',
      excerpt: p.excerpt || fallback?.excerpt || '',
      categoryId: p.category_id || fallback?.categoryId || '',
      focusKeyword: p.focus_keyword || fallback?.focusKeyword || '',
      secondaryKeywords: Array.isArray(secondaryKeywords) && secondaryKeywords.length > 0 ? secondaryKeywords : (fallback?.secondaryKeywords || []),
      metaTitle: p.meta_title || fallback?.metaTitle || '',
      metaDescription: p.meta_description || fallback?.metaDescription || '',
      status: p.status || fallback?.status || 'draft',
      seoScore: p.seo_score ?? fallback?.seoScore ?? 0,
      geoScore: p.geo_score ?? fallback?.geoScore ?? 0,
      geoOriginalAngle: Boolean(p.geo_original_angle ?? fallback?.geoOriginalAngle),
      geoComprehensive: Boolean(p.geo_comprehensive ?? fallback?.geoComprehensive),
      wordCount: p.word_count ?? fallback?.wordCount ?? 0,
      readingTimeMinutes: p.reading_time_minutes ?? fallback?.readingTimeMinutes ?? 1,
      viewCount: p.view_count ?? fallback?.viewCount ?? 0,
      authorId: p.author_id || fallback?.authorId,
      authorName: p.author_name || fallback?.authorName,
      curationNotes: p.curation_notes !== undefined ? p.curation_notes : fallback?.curationNotes,
      createdAt: p.created_at || fallback?.createdAt || new Date().toISOString(),
      updatedAt: p.updated_at || fallback?.updatedAt || new Date().toISOString(),
      featuredImage: p.featured_image || fallback?.featuredImage || '',
      featuredImageAlt: p.featured_image_alt || fallback?.featuredImageAlt || '',
      featuredImageCaption: p.featured_image_caption || fallback?.featuredImageCaption || '',
      tagIds: currentTagIds,
      version: p.version || fallback?.version || 1,
      sessionMediaKeys: [],
      activeRevision: mappedActiveRev,
      activeRevisionId: mappedActiveRev?.id || null,
      activeRevisionStatus: mappedActiveRev?.status || null,
      activeRevisionInitiatedBy: mappedActiveRev?.initiatedBy || null,
      activeRevisionNotes: mappedActiveRev?.editorNotes || null,
      activeRevisionSummary: mappedActiveRev?.writerSummary || null,
      activeRevisionUpdatedAt: mappedActiveRev?.updatedAt || null,
      revisionHistory: mappedHistory
    };
  };

  // Refresh single article detail & sync list/stats (used after post-publish revision actions)
  const handleRefreshArticle = async (articleId: string): Promise<Article | null> => {
    try {
      const existingFallback = articles.find(a => a.id === articleId) || (currentArticle?.id === articleId ? currentArticle : undefined);
      const fresh = await fetchAndMapArticleDetail(articleId, existingFallback);
      if (fresh) {
        setCurrentArticle(fresh);
        setArticles(prev => prev.map(a => a.id === fresh.id ? fresh : a));
      }
      fetchGlobalStats();
      return fresh;
    } catch (err) {
      console.error('Gagal memuat ulang detail artikel:', err);
      return null;
    }
  };

  // Handle Select Article from List
  const handleSelectArticleFromList = async (article: Article) => {
    if (activeTab === 'buat-artikel' && hasUnsavedChanges) {
      const confirmed = await showConfirm('Konfirmasi', 'Ada perubahan yang belum disimpan. Yakin ingin keluar?');
      if (!confirmed) return;
    }

    try {
      const fullArticle = await fetchAndMapArticleDetail(article.id, article);
      setCurrentArticle(fullArticle || article);
    } catch (err) {
      console.error('Gagal mengambil detail artikel:', err);
      warning('Gagal mengambil detail artikel. Terbuka dengan konten kosong.');
      setCurrentArticle(article);
    }

    setActiveTab('buat-artikel');
  };

  // Handle Duplicate Article
  const handleDuplicateArticle = async (article: Article) => {
    try {
      const detailRes = await api.get(`/posts/admin/${article.id}`);
      const fullContent = detailRes.data?.data?.content || article.content || '';

      const uniqueSlugSuffix = Date.now().toString(36).slice(-4);
      const duplicateSlug = `${article.slug}-copy-${uniqueSlugSuffix}`;

      const duplicatedPayload = {
        title: `${article.title} (Copy)`,
        slug: duplicateSlug,
        excerpt: article.excerpt,
        content: fullContent,
        category_id: article.categoryId,
        focus_keyword: article.focusKeyword,
        secondary_keywords: article.secondaryKeywords,
        meta_title: article.metaTitle,
        meta_description: article.metaDescription,
        status: 'draft',
        seo_score: article.seoScore,
        geo_score: article.geoScore,
        geo_original_angle: article.geoOriginalAngle ? 1 : 0,
        geo_comprehensive: article.geoComprehensive ? 1 : 0,
        word_count: article.wordCount,
        reading_time_minutes: article.readingTimeMinutes,
        featured_image: article.featuredImage,
        featured_image_alt: article.featuredImageAlt,
        featured_image_caption: article.featuredImageCaption,
        tag_ids: article.tagIds || []
      };

      const response = await api.post('/posts', duplicatedPayload);
      const newId = response.data.id;

      const duplicatedArticle: Article = {
        ...article,
        id: newId,
        title: `${article.title} (Copy)`,
        slug: duplicateSlug,
        status: 'draft',
        viewCount: 0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      setArticles(prev => [duplicatedArticle, ...prev]);
      fetchGlobalStats();
    } catch (err: any) {
      console.error('Gagal menduplikasi artikel:', err);
      showError('Gagal menduplikasi artikel. ' + handleApiError(err));
    }
  };

  // Handle Delete Article
  const handleDeleteArticle = async (id: string) => {
    const confirmed = await showConfirm('Hapus Artikel', 'Hapus artikel ini secara permanen dari daftar?', 'Hapus', 'Batal');
    if (confirmed) {
      if (!id.startsWith('art-')) {
        try {
          await api.delete(`/posts/${id}`);
        } catch (err) {
          console.error('Gagal menghapus artikel:', err);
          showError('Gagal menghapus artikel. Silakan coba lagi.');
          return;
        }
      }
      
      setArticles((prev) => prev.filter((a) => a.id !== id));
      if (currentArticle?.id === id) {
        handleNewArticle();
      }
      fetchGlobalStats();
    }
  };

  // Handle Category operations
  const handleAddCategory = async (newCat: Category) => {
    try {
      const payload = {
        name: newCat.name,
        slug: newCat.slug,
        type: newCat.type || 'article',
        description: newCat.description,
        target_keywords: newCat.targetKeywords,
        color: newCat.color,
        parent_id: newCat.parentId || null
      };
      const res = await api.post('/categories', payload);
      setCategories([...categories, { ...newCat, id: res.data.id }]);
    } catch (err) {
      console.error('Gagal menambahkan kategori', err);
      throw err;
    }
  };

  const handleUpdateCategory = async (updatedCat: Category) => {
    try {
      const payload = {
        name: updatedCat.name,
        slug: updatedCat.slug,
        type: updatedCat.type || 'article',
        description: updatedCat.description,
        target_keywords: updatedCat.targetKeywords,
        color: updatedCat.color,
        parent_id: updatedCat.parentId || null
      };
      await api.put(`/categories/${updatedCat.id}`, payload);
      setCategories(categories.map((c) => (c.id === updatedCat.id ? updatedCat : c)));
    } catch (err) {
      console.error('Gagal memperbarui kategori', err);
      throw err;
    }
  };

  const handleDeleteCategory = async (catId: string) => {
    if (!catId.startsWith('cat-')) {
      try {
        await api.delete(`/categories/${catId}`);
      } catch (err) {
        console.error('Gagal menghapus kategori', err);
        throw err;
      }
    }
    setCategories(prev => {
      return prev.filter((c) => c.id !== catId).map(c => 
        c.parentId === catId ? { ...c, parentId: undefined, parentName: undefined } : c
      );
    });
    setArticles(prev => prev.map(a => a.categoryId === catId ? { ...a, categoryId: '' } : a));
  };

  // Handle Load More Products
  const handleLoadMoreProducts = async () => {
    if (isLoadingMoreProducts || !hasMoreProducts) return;
    setIsLoadingMoreProducts(true);
    await fetchProductsList(true, productOffset);
    setIsLoadingMoreProducts(false);
  };

  // Handle New Product Creation
  const handleNewProduct = () => {
    const productCat = categories.find(c => c.type === 'product');
    const freshProduct: Product = {
      id: `prod-${Date.now()}`,
      slug: '',
      title: '',
      description: '',
      price: 0,
      original_price: null,
      cover_image_key: null,
      cover_image_alt: '',
      detail_image_1_key: null,
      detail_image_1_alt: '',
      detail_image_2_key: null,
      detail_image_2_alt: '',
      detail_image_3_key: null,
      detail_image_3_alt: '',
      file_r2_key: null,
      status: 'draft',
      category_id: productCat?.id || null,
      meta_title: '',
      meta_description: '',
      view_count: 0,
      sales_count: 0,
      created_at: new Date().toISOString(),
      session_media_keys: []
    };
    setCurrentProduct(freshProduct);
    setActiveTab('buat-produk');
  };

  // Handle Select Product from List
  const handleSelectProductFromList = async (product: Product) => {
    if (activeTab === 'buat-produk' && hasUnsavedChanges) {
      const confirmed = await showConfirm('Konfirmasi', 'Ada perubahan yang belum disimpan. Yakin ingin keluar?');
      if (!confirmed) return;
    }

    try {
      const res = await api.get(`/products/admin/${product.id}`);
      if (res.data?.data || res.data) {
        const p = res.data?.data || res.data;
        const fullProduct: Product = {
          ...product,
          ...p,
          description: p.description !== undefined ? p.description : (product.description || ''),
          price: p.price ?? product.price,
          original_price: p.original_price ?? product.original_price ?? null,
          cover_image_key: p.cover_image_key ?? product.cover_image_key,
          file_r2_key: p.file_r2_key ?? product.file_r2_key,
          session_media_keys: []
        };
        setCurrentProduct(fullProduct);
      } else {
        setCurrentProduct(product);
      }
    } catch {
      setCurrentProduct(product);
    }
    setActiveTab('buat-produk');
  };

  // Handle Save / Update Product
  const handleSaveProduct = async (savedProduct: Product) => {
    try {
      const payload = {
        title: savedProduct.title,
        slug: savedProduct.slug,
        description: savedProduct.description,
        price: savedProduct.price,
        original_price: savedProduct.original_price,
        cover_image_key: savedProduct.cover_image_key,
        cover_image_alt: savedProduct.cover_image_alt,
        detail_image_1_key: savedProduct.detail_image_1_key,
        detail_image_1_alt: savedProduct.detail_image_1_alt,
        detail_image_2_key: savedProduct.detail_image_2_key,
        detail_image_2_alt: savedProduct.detail_image_2_alt,
        detail_image_3_key: savedProduct.detail_image_3_key,
        detail_image_3_alt: savedProduct.detail_image_3_alt,
        file_r2_key: savedProduct.file_r2_key,
        category_id: savedProduct.category_id,
        meta_title: savedProduct.meta_title,
        meta_description: savedProduct.meta_description,
        status: savedProduct.status,
        session_media_keys: savedProduct.session_media_keys || []
      };

      const isNew = savedProduct.id.startsWith('prod-');
      if (isNew) {
        const response = await api.post('/products', payload);
        const newId = response.data.id;
        savedProduct.id = newId;
        setProducts(prev => [savedProduct, ...prev]);
      } else {
        await api.put(`/products/${savedProduct.id}`, payload);
        setProducts(prev => prev.map(p => p.id === savedProduct.id ? savedProduct : p));
      }

      setCurrentProduct(savedProduct);
      fetchPendingProductCurationCount();
    } catch (err: any) {
      console.error('Gagal menyimpan produk:', err);
      showError(handleApiError(err));
      throw err;
    }
  };

  // Handle Delete Product
  const handleDeleteProduct = async (id: string) => {
    const confirmed = await showConfirm('Hapus Produk', 'Hapus produk ini secara permanen dari katalog?', 'Hapus', 'Batal');
    if (confirmed) {
      if (!id.startsWith('prod-')) {
        try {
          await api.delete(`/products/${id}`);
        } catch (err) {
          console.error('Gagal menghapus produk:', err);
          showError('Gagal menghapus produk. Silakan coba lagi.');
          return;
        }
      }

      setProducts(prev => prev.filter(p => p.id !== id));
      if (currentProduct?.id === id) {
        setCurrentProduct(null);
      }
      fetchPendingProductCurationCount();
    }
  };

  // Handle Archive Product
  const handleArchiveProduct = async (id: string) => {
    const confirmed = await showConfirm('Arsipkan Produk', 'Arsipkan produk ini dari etalase? Produk tidak akan lagi dapat dibeli pengguna.', 'Arsipkan', 'Batal');
    if (confirmed) {
      try {
        await api.put(`/products/${id}/archive`);
        setProducts(prev => prev.map(p => p.id === id ? { ...p, status: 'archived' } : p));
        if (currentProduct?.id === id) {
          setCurrentProduct(prev => prev ? { ...prev, status: 'archived' } : null);
        }
        fetchPendingProductCurationCount();
      } catch (err: any) {
        console.error('Gagal mengarsipkan produk:', err);
        showError(handleApiError(err));
      }
    }
  };

  // Handle Product Curation Approvals from List
  const handleApproveProductCuration = async (id: string) => {
    try {
      await api.put(`/products/admin/${id}/approve`);
      setProducts(prev => prev.map(p => p.id === id ? { ...p, status: 'published' } : p));
      fetchPendingProductCurationCount();
    } catch (err: any) {
      console.error('Gagal menyetujui produk:', err);
      showError(handleApiError(err));
    }
  };

  const handleRequestProductRevision = async (id: string, notes: string) => {
    try {
      await api.put(`/products/admin/${id}/request-revision`, { notes });
      setProducts(prev => prev.map(p => p.id === id ? { ...p, status: 'needs_revision', review_notes: notes } : p));
      fetchPendingProductCurationCount();
    } catch (err: any) {
      console.error('Gagal meminta revisi:', err);
      showError(handleApiError(err));
    }
  };

  const handleRejectProductCuration = async (id: string, notes: string) => {
    try {
      await api.put(`/products/admin/${id}/reject`, { notes });
      setProducts(prev => prev.map(p => p.id === id ? { ...p, status: 'rejected', review_notes: notes } : p));
      fetchPendingProductCurationCount();
    } catch (err: any) {
      console.error('Gagal menolak produk:', err);
      showError(handleApiError(err));
    }
  };

  const handleOpenCurationFromList = (productId?: string) => {
    if (productId) {
      setCurationTargetProductId(productId);
    }
    setActiveTab('kurasi-produk');
  };

  // Handle Profile update
  const handleUpdateProfile = (updatedProfile: UserProfile) => {
    setProfile(updatedProfile);
  };

  // Handle Logout
  const handleLogout = async () => {
    try {
      await api.post('/auth/logout');
    } catch (error) {
      console.error('Terjadi kesalahan saat logout dari server:', error);
    } finally {
      setAccessToken(null);
      setIsAuthenticated(false);
    }
  };

  const totalArticlesWritten = globalStats.totalArticles;
  const totalWordsWritten = globalStats.totalWords;

  if (isInitializing) {
    return (
      <div className="min-h-screen w-full bg-slate-50 flex flex-col items-center justify-center font-sans">
        <Loader2 className="w-10 h-10 animate-spin text-teal-600 mb-4" />
        <p className="text-slate-500 font-medium text-sm">Memuat sesi Studio SEO...</p>
      </div>
    );
  }

  if (!isAuthenticated) {
    const renderAuth = () => {
      if (authView === 'reset-password' && resetToken) {
        return (
          <ResetPassword 
            token={resetToken} 
            onSuccessRedirect={() => setAuthView('login')} 
          />
        );
      }

      if (authView === 'forgot-password') {
        return <ForgotPassword onBackToLogin={() => setAuthView('login')} />;
      }

      return (
        <Login 
          onLoginSuccess={async () => {
            setIsInitializing(true);
            await fetchProfileAndData();
            setIsAuthenticated(true);
            setIsInitializing(false);
          }} 
          onForgotPassword={() => setAuthView('forgot-password')}
        />
      );
    };

    return (
      <ErrorBoundary fallbackMessage="Terjadi kesalahan saat memuat halaman masuk. Silakan coba muat ulang.">
        <Suspense fallback={
          <div className="min-h-screen w-full bg-slate-50 flex flex-col items-center justify-center font-sans">
            <Loader2 className="w-10 h-10 animate-spin text-teal-500 mb-4" />
            <p className="text-slate-500">Memuat antarmuka login...</p>
          </div>
        }>
          {renderAuth()}
        </Suspense>
      </ErrorBoundary>
    );
  }

  const userRoles = profile.role ? profile.role.split(',').map(r => r.trim().toLowerCase()) : [];
  const isSuperAdmin = profile.id === 'super_admin' || userRoles.includes('super admin') || userRoles.includes('super_admin');
  const isAdmin = isSuperAdmin || userRoles.includes('admin') || userRoles.includes('administrator');
  const isEditor = isAdmin || userRoles.includes('editor');
  const isEditorialStaff = isSuperAdmin || isAdmin || isEditor;
  const isApprovedWriter = isEditorialStaff || profile.writerStatus === 'approved' || userRoles.includes('writer') || userRoles.includes('penulis');

  // GATING KURASI PENULIS:
  // Jika user BUKAN tim editorial (Super Admin, Admin, Editor) dan status penulisnya belum disetujui
  if (!isEditorialStaff && !isApprovedWriter) {
    if (profile.writerStatus === 'none' || !profile.writerStatus) {
      return (
        <ErrorBoundary fallbackMessage="Terjadi kesalahan saat memuat formulir pendaftaran penulis.">
          <Suspense fallback={
            <div className="min-h-screen w-full bg-slate-50 flex flex-col items-center justify-center font-sans">
              <Loader2 className="w-10 h-10 animate-spin text-teal-600 mb-4" />
              <p className="text-slate-500">Memuat formulir pendaftaran...</p>
            </div>
          }>
            <WriterOnboardingForm
              profile={profile}
              onSuccess={async () => {
                setIsInitializing(true);
                await fetchProfileAndData();
                setIsInitializing(false);
              }}
              onLogout={handleLogout}
            />
          </Suspense>
        </ErrorBoundary>
      );
    }

    if (profile.writerStatus === 'pending' || profile.writerStatus === 'rejected') {
      return (
        <ErrorBoundary fallbackMessage="Terjadi kesalahan saat memuat status kurasi penulis.">
          <Suspense fallback={
            <div className="min-h-screen w-full bg-slate-50 flex flex-col items-center justify-center font-sans">
              <Loader2 className="w-10 h-10 animate-spin text-teal-600 mb-4" />
              <p className="text-slate-500">Memeriksa status pengajuan...</p>
            </div>
          }>
            <PendingWriterApprovalView
              writerStatus={profile.writerStatus}
              rejectionReason={profile.writerRejectionReason}
              onStatusRefreshed={async () => {
                setIsInitializing(true);
                await fetchProfileAndData();
                setIsInitializing(false);
              }}
              onReapply={() => setProfile(p => ({ ...p, writerStatus: 'none' }))}
              onLogout={handleLogout}
            />
          </Suspense>
        </ErrorBoundary>
      );
    }
  }

  return (
    <div className="flex flex-col md:flex-row h-screen w-full bg-slate-50 font-sans text-slate-800 overflow-hidden">
      {/* Sidebar Navigation */}
      <Navigation
        activeTab={activeTab}
        onLogout={async () => {
          if ((activeTab === 'buat-artikel' || activeTab === 'buat-produk') && hasUnsavedChanges) {
            const confirmed = await showConfirm('Konfirmasi', 'Ada perubahan yang belum disimpan. Yakin ingin keluar?');
            if (!confirmed) return;
          }
          handleLogout();
        }}
        onSelectTab={async (tab) => {
          if (tab === 'persetujuan-penulis' && !isEditorialStaff) {
            return;
          }
          if ((tab === 'list-produk' || tab === 'buat-produk' || tab === 'kurasi-produk') && !isAdmin) {
            return;
          }
          const isEditorTab = activeTab === 'buat-artikel' || activeTab === 'buat-produk';
          const isChangingTab = tab !== activeTab;
          if (isEditorTab && isChangingTab && hasUnsavedChanges) {
            const confirmed = await showConfirm('Konfirmasi', 'Ada perubahan yang belum disimpan. Yakin ingin keluar?');
            if (!confirmed) return;
          }
          if (tab === 'buat-artikel' && !currentArticle) {
            handleNewArticle();
          } else if (tab === 'buat-produk' && !currentProduct) {
            handleNewProduct();
          } else {
            setActiveTab(tab);
          }
        }}
        onNewArticle={async () => {
          if ((activeTab === 'buat-artikel' || activeTab === 'buat-produk') && hasUnsavedChanges) {
            const confirmed = await showConfirm('Konfirmasi', 'Ada perubahan yang belum disimpan. Yakin ingin keluar?');
            if (!confirmed) return;
          }
          handleNewArticle();
        }}
        onNewProduct={async () => {
          if ((activeTab === 'buat-artikel' || activeTab === 'buat-produk') && hasUnsavedChanges) {
            const confirmed = await showConfirm('Konfirmasi', 'Ada perubahan yang belum disimpan. Yakin ingin keluar?');
            if (!confirmed) return;
          }
          handleNewProduct();
        }}
        profile={profile}
        articleCount={globalStats.totalArticles}
        pendingArticleCurationCount={globalStats.pendingCurationCount}
        revisionArticleCount={globalStats.revisionCount}
        pendingWriterCount={pendingWriterCount}
        productCount={products.length}
        productCurationCount={pendingProductCurationCount}
      />

      {/* Main Workspace based on Active Tab */}
      <main className="flex-1 flex flex-col h-full bg-white overflow-hidden min-w-0">
        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -15 }}
            transition={{ duration: 0.2, ease: "easeInOut" }}
            className="flex-1 flex flex-col h-full overflow-hidden"
          >
            <ErrorBoundary>
              <Suspense fallback={
                <div className="flex-1 flex flex-col items-center justify-center">
                  <Loader2 className="w-8 h-8 animate-spin text-teal-500 mb-4" />
                  <p className="text-slate-500">Memuat modul studio...</p>
                </div>
              }>
                {activeTab === 'buat-artikel' ? (
                  currentArticle ? (
                  <ArticleEditor
                    key={currentArticle.id}
                    article={currentArticle}
                    categories={categories}
                    tags={tags}
                    profile={profile}
                    onSave={handleSaveArticle}
                    onRefreshArticle={handleRefreshArticle}
                    onBack={async () => {
                      if (hasUnsavedChanges) {
                        const confirmed = await showConfirm('Konfirmasi', 'Ada perubahan yang belum disimpan. Yakin ingin keluar?');
                        if (!confirmed) return;
                      }
                      setActiveTab('list-artikel');
                    }}
                    onPreview={handlePreviewArticle}
                    onTagsChange={(newTags) => setTags(newTags)}
                    setHasUnsavedChanges={setHasUnsavedChanges}
                  />
                ) : (
                  <div className="flex-1 flex flex-col items-center justify-center">
                    <Loader2 className="w-8 h-8 animate-spin text-teal-500 mb-4" />
                    <p className="text-slate-500">Memuat editor artikel...</p>
                  </div>
                )
              ) : activeTab === 'buat-produk' ? (
                currentProduct ? (
                  <ProductEditor
                    key={currentProduct.id}
                    product={currentProduct}
                    categories={categories.filter(c => c.type === 'product')}
                    onSave={handleSaveProduct}
                    onBack={async () => {
                      if (hasUnsavedChanges) {
                        const confirmed = await showConfirm('Konfirmasi', 'Ada perubahan yang belum disimpan. Yakin ingin keluar?');
                        if (!confirmed) return;
                      }
                      setActiveTab('list-produk');
                    }}
                    setHasUnsavedChanges={setHasUnsavedChanges}
                  />
                ) : (
                  <div className="flex-1 flex flex-col items-center justify-center">
                    <Loader2 className="w-8 h-8 animate-spin text-teal-500 mb-4" />
                    <p className="text-slate-500">Memuat editor produk...</p>
                  </div>
                )
              ) : activeTab === 'kurasi-produk' && isAdmin ? (
                <div className="flex-1 h-full overflow-hidden">
                  <ProductCuration 
                    initialProductId={curationTargetProductId}
                    onProductCurated={() => {
                      fetchProductsList();
                      fetchPendingProductCurationCount();
                    }}
                  />
                </div>
              ) : (
                <div className="flex-1 overflow-y-auto bg-slate-50/50 p-4 sm:p-6 lg:p-8">
                  <div className="max-w-6xl mx-auto">
                    {activeTab === 'dashboard' && (
                      <Dashboard 
                        profile={profile} 
                        stats={globalStats} 
                        onSelectArticle={handleSelectArticleFromList}
                        onNavigateTab={(tab) => setActiveTab(tab as any)}
                      />
                    )}

                    {activeTab === 'list-artikel' && (
                      <ArticleList
                        articles={articles}
                        categories={categories}
                        profile={profile}
                        stats={globalStats}
                        hasMore={hasMoreArticles}
                        isLoadingMore={isLoadingMore}
                        onLoadMore={handleLoadMore}
                        onFilterChange={(filters) => fetchArticlesList(filters)}
                        onSelectArticle={handleSelectArticleFromList}
                        onNewArticle={handleNewArticle}
                        onDeleteArticle={handleDeleteArticle}
                        onDuplicateArticle={handleDuplicateArticle}
                        onPreviewArticle={handlePreviewArticle}
                      />
                    )}

                    {activeTab === 'list-produk' && isAdmin && (
                      <ProductList
                        products={products}
                        hasMore={hasMoreProducts}
                        isLoadingMore={isLoadingMoreProducts}
                        onLoadMore={handleLoadMoreProducts}
                        onSelectProduct={handleSelectProductFromList}
                        onNewProduct={handleNewProduct}
                        onDeleteProduct={handleDeleteProduct}
                        onArchiveProduct={handleArchiveProduct}
                        onApproveProduct={handleApproveProductCuration}
                        onRequestRevisionProduct={handleRequestProductRevision}
                        onRejectProduct={handleRejectProductCuration}
                        onOpenCurationTab={handleOpenCurationFromList}
                        userRole={profile.role || ''}
                      />
                    )}

                    {activeTab === 'persetujuan-penulis' && isEditorialStaff && (
                      <WriterApprovalList
                        onWriterApproved={() => setPendingWriterCount(prev => Math.max(0, prev - 1))}
                        onWriterRejected={() => setPendingWriterCount(prev => Math.max(0, prev - 1))}
                      />
                    )}

                    {activeTab === 'pengaturan-kategori' && (
                      <CategorySettings
                        categories={categories}
                        hasMore={hasMoreCategories}
                        isLoadingMore={isLoadingMoreCategories}
                        onLoadMore={handleLoadMoreCategories}
                        onAddCategory={handleAddCategory}
                        onUpdateCategory={handleUpdateCategory}
                        onDeleteCategory={handleDeleteCategory}
                        tags={tags}
                        onTagsChange={setTags}
                      />
                    )}

                    {activeTab === 'pengaturan-profile' && (
                      <ProfileSettings
                        profile={profile}
                        categories={categories}
                        onUpdateProfile={handleUpdateProfile}
                        totalArticlesWritten={totalArticlesWritten}
                        totalWordsWritten={totalWordsWritten}
                      />
                    )}

                    {activeTab === 'pengaturan-user' && isSuperAdmin && (
                      <UserSettings />
                    )}

                    {activeTab === 'pengaturan-situs' && (
                      <SiteSettings />
                    )}

                    {activeTab === 'pengaturan-legal' && isSuperAdmin && (
                      <LegalSettings />
                    )}

                    {activeTab === 'pengaturan-pendapatan' && isSuperAdmin && (
                      <EarningsAdminPanel />
                    )}

                    {activeTab === 'persetujuan-seller' && isSuperAdmin && (
                      <SellerApprovalList />
                    )}

                    {activeTab === 'glosarium' && (
                      <Glosarium />
                    )}

                    {activeTab === 'integrasi-ai' && (
                      <AiIntegrationTab profile={profile} />
                    )}
                  </div>
                </div>
              )}
              </Suspense>
            </ErrorBoundary>
          </motion.div>
        </AnimatePresence>
      </main>
    </div>
  );
}
