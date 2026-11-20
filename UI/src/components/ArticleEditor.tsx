import React, { useMemo, useState, useCallback, useRef, useEffect } from 'react';
import {
  ArrowLeft, CheckCircle2, AlertCircle, Sparkles, Sliders, Loader2, Send, RefreshCw,
  Tag, Link2, RotateCcw, Clock, FileCheck, User, X, Lock, ShieldCheck, BookOpen,
  GitBranch, EyeOff, Ban, History, PenSquare, ArrowRightLeft
} from 'lucide-react';
import SunEditor from './editor/SunEditorWrapper';

import { Article, Category, UserProfile, Tag as TagType } from '../types';
import { generateSlug } from '../utils/seoAnalyzer';
import { FeaturedImageUploader } from './FeaturedImageUploader';
import { useToast } from '../context/ToastContext';
import { useConfirm } from '../context/ConfirmContext';
import { WriterSopModal } from './WriterSopModal';
import api, { handleApiError } from '../utils/api';
import { formatDateTime } from '../utils/dateFormatter';

// Hooks
import { useArticleForm, ArticleFormBaseline } from './editor/hooks/useArticleForm';
import { useLiveTrends } from './editor/hooks/useLiveTrends';
import { useSeoGeoAnalysis } from './editor/hooks/useSeoGeoAnalysis';
import { useSunEditor } from './editor/hooks/useSunEditor';

// UI Subcomponents
import { AnalysisPanel, SeoTab } from './editor/ui/AnalysisPanel';
import { extractInternalLinks } from './editor/ui/InternalLinkHelper';

interface ArticleEditorProps {
  article: Article;
  categories: Category[];
  tags: TagType[];
  profile: UserProfile;
  onSave: (data: Partial<Article>) => Promise<void>;
  onRefreshArticle?: (articleId: string) => Promise<Article | null>;
  onBack: () => void;
  onPreview: (data: Partial<Article>, useRevision?: boolean) => void;
  onTagsChange: (newTags: TagType[]) => void;
  setHasUnsavedChanges?: (hasChanges: boolean) => void;
}

const OFFICIAL_MEDIA_HOSTS_UI = new Set([
  'cms.asisten-guru.my.id',
  'seo.asisten-guru.id',
  'asisten-guru.id',
  'mitra.asisten-guru.id',
]);

function extractExternalImgUrlsUi(html: string | null | undefined): string[] {
  if (!html) return [];
  const results = new Set<string>();
  const imgTagRegex = /<img\b[^>]{0,2000}>/gi;
  let match: RegExpExecArray | null;
  while ((match = imgTagRegex.exec(html)) !== null) {
    const tag = match[0];
    const srcMatch = tag.match(/\bsrc\s*=\s*(?:"([^"]{1,2000})"|'([^']{1,2000})'|([^\s"'=<>`]{1,2000}))/i);
    const rawSrc = (srcMatch?.[1] || srcMatch?.[2] || srcMatch?.[3] || '').replace(/&amp;/gi, '&').trim();
    if (!rawSrc) continue;
    if (rawSrc.startsWith('/api/media/') || rawSrc.startsWith('/media/')) continue;
    let isOfficial = false;
    try {
      const parsed = new URL(rawSrc);
      if (
        (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
        OFFICIAL_MEDIA_HOSTS_UI.has(parsed.hostname.toLowerCase()) &&
        (parsed.pathname.startsWith('/api/media/') || parsed.pathname.startsWith('/media/'))
      ) {
        isOfficial = true;
      }
    } catch {}
    if (!isOfficial) {
      results.add(rawSrc);
    }
  }
  return Array.from(results);
}

function hasUnauthorizedNewExternalImagesUi(
  liveHtml: string,
  allowedBaselineHtmls: Array<string | null | undefined>
): boolean {
  const newExternal = extractExternalImgUrlsUi(liveHtml);
  if (newExternal.length === 0) return false;
  const allowedSet = new Set<string>();
  for (const baseHtml of allowedBaselineHtmls) {
    for (const url of extractExternalImgUrlsUi(baseHtml)) {
      allowedSet.add(url);
    }
  }
  return newExternal.some((url) => !allowedSet.has(url));
}

export const ArticleEditor: React.FC<ArticleEditorProps> = ({
  article,
  categories,
  tags,
  profile,
  onSave,
  onRefreshArticle,
  onBack,
  onPreview,
  onTagsChange,
  setHasUnsavedChanges,
}) => {
  const { success, error: showError, info } = useToast();
  const { show: showConfirm } = useConfirm();
  const sunEditorRef = useRef<any>(null);
  const lastSelectedTextRef = useRef<string>('');

  // Deteksi Hak Akses Kurasi
  const userRoles = profile.role ? profile.role.split(',').map(r => r.trim().toLowerCase()) : [];
  const isSuperAdmin = userRoles.includes('super admin') || userRoles.includes('super_admin');
  const isAdmin = userRoles.includes('admin');
  const isEditor = userRoles.includes('editor');
  const canPublishDirectly = isSuperAdmin || isAdmin || isEditor;

  // Post-Publish Staged Revision Mode
  const isPublished = article.status === 'published';
  const activeRevision = isPublished ? (article.activeRevision || null) : null;
  const [editorMode, setEditorMode] = useState<'live' | 'revision'>(() =>
    article.status === 'published' && article.activeRevision ? 'revision' : 'live'
  );

  // Jika artikel bukan published (misal baru ditarik ke revisi penuh), pastikan kembali ke mode live
  useEffect(() => {
    if (article.status !== 'published' && editorMode === 'revision') {
      setEditorMode('live');
    }
  }, [article.status, editorMode]);

  const isRevisionMode = isPublished && editorMode === 'revision';
  const isWriterReadOnlyLive = isPublished && !canPublishDirectly && !isRevisionMode;

  const formBaseline: ArticleFormBaseline = useMemo(() => {
    if (isRevisionMode && activeRevision) {
      return {
        title: activeRevision.title || '',
        slug: activeRevision.slug || '',
        content: activeRevision.content || '',
        categoryId: activeRevision.categoryId || '',
        focusKeyword: activeRevision.focusKeyword || '',
        secondaryKeywords: activeRevision.secondaryKeywords || [],
        metaTitle: activeRevision.metaTitle || '',
        metaDescription: activeRevision.metaDescription || '',
        status: article.status,
        featuredImage: activeRevision.featuredImage || '',
        featuredImageAlt: activeRevision.featuredImageAlt || '',
        featuredImageCaption: activeRevision.featuredImageCaption || '',
        tagIds: activeRevision.tagIds || [],
        geoOriginalAngle: activeRevision.geoOriginalAngle || false,
        geoComprehensive: activeRevision.geoComprehensive || false,
      };
    }
    return {
      title: article.title || '',
      slug: article.slug || '',
      content: article.content || '',
      categoryId: article.categoryId || '',
      focusKeyword: article.focusKeyword || '',
      secondaryKeywords: article.secondaryKeywords || [],
      metaTitle: article.metaTitle || '',
      metaDescription: article.metaDescription || '',
      status: article.status,
      featuredImage: article.featuredImage || '',
      featuredImageAlt: article.featuredImageAlt || '',
      featuredImageCaption: article.featuredImageCaption || '',
      tagIds: article.tagIds || [],
      geoOriginalAngle: article.geoOriginalAngle || false,
      geoComprehensive: article.geoComprehensive || false,
    };
  }, [isRevisionMode, activeRevision, article]);

  const formSourceKey = `${article.id}::${editorMode}::${article.status}::${article.version || 1}::${activeRevision?.id || 'none'}::${activeRevision?.version || 0}`;

  // 1. Form State Management (Custom Hook)
  const { formState, setters, localHasUnsavedChanges, handleAutoSlug } = useArticleForm({
    article,
    baseline: formBaseline,
    sourceKey: formSourceKey,
    readOnly: isWriterReadOnlyLive,
    categories,
    setHasUnsavedChanges
  });

  // Extract from formState
  const {
    title, slug, content, categoryId, focusKeyword, secondaryKeywords,
    metaTitle, metaDescription, status, featuredImage, featuredImageAlt, featuredImageCaption,
    tagIds, hasOriginalAngle, isComprehensive
  } = formState;

  const {
    setTitle, setSlug, setContent, setCategoryId, setFocusKeyword, setSecondaryKeywords,
    setMetaTitle, setMetaDescription, setStatus, setFeaturedImage, setFeaturedImageAlt, setFeaturedImageCaption,
    setTagIds, setHasOriginalAngle, setIsComprehensive
  } = setters;

  // UI Modes
  const [isSeoPanelOpen, setIsSeoPanelOpen] = useState(true);
  const [serpDevice, setSerpDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [activeSeoTab, setActiveSeoTab] = useState<SeoTab>('checklist');
  const [lastSavedTime, setLastSavedTime] = useState<string>(
    article.updatedAt ? new Date(article.updatedAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : 'Baru saja'
  );
  const [savingAction, setSavingAction] = useState<string | null>(null);
  const isSaving = savingAction !== null;
  const [showNotification, setShowNotification] = useState<string | null>(null);

  // Pre-publish Curation & Revision State
  const [curationNotes, setCurationNotes] = useState<string | null>(article.curationNotes || null);
  useEffect(() => {
    setCurationNotes(article.curationNotes || null);
  }, [article.curationNotes]);

  const [showRevisionModal, setShowRevisionModal] = useState<boolean>(false);
  const [revisionNoteInput, setRevisionNoteInput] = useState<string>('');

  // Post-Publish Staged Revision Modals
  const [showSubmitUpdateModal, setShowSubmitUpdateModal] = useState<boolean>(false);
  const [writerSummaryInput, setWriterSummaryInput] = useState<string>(activeRevision?.writerSummary || '');
  const [showRequestUpdateModal, setShowRequestUpdateModal] = useState<boolean>(false);
  const [requestUpdateNoteInput, setRequestUpdateNoteInput] = useState<string>('');
  const [showRejectUpdateModal, setShowRejectUpdateModal] = useState<boolean>(false);
  const [rejectUpdateNoteInput, setRejectUpdateNoteInput] = useState<string>('');
  const [showUnpublishModal, setShowUnpublishModal] = useState<boolean>(false);
  const [unpublishReasonInput, setUnpublishReasonInput] = useState<string>('');
  const [showRevisionHistory, setShowRevisionHistory] = useState<boolean>(false);
  const [showDiffSummary, setShowDiffSummary] = useState<boolean>(true);

  useEffect(() => {
    setWriterSummaryInput(activeRevision?.writerSummary || '');
  }, [activeRevision?.writerSummary]);

  // SOP & Quality Gate State
  const [showSopModal, setShowSopModal] = useState<boolean>(false);
  const [showQualityGateModal, setShowQualityGateModal] = useState<boolean>(false);

  const flashNotification = (msg: string) => {
    setShowNotification(msg);
    setTimeout(() => setShowNotification(null), 3500);
  };

  // Link Assistant: Hitung tautan internal yang sudah terdeteksi di konten saat ini
  const detectedInternalLinks = useMemo(() => extractInternalLinks(content), [content]);

  // Link Assistant: Callback untuk menyisipkan tautan internal langsung ke SunEditor
  const handleInsertInternalLink = useCallback((targetTitle: string, targetSlug: string, customAnchor?: string) => {
    if (isWriterReadOnlyLive) {
      info('Klik "Ajukan Pembaruan" terlebih dahulu untuk menyunting artikel yang sudah terbit.');
      return;
    }
    const url = `https://asisten-guru.id/blog/${targetSlug}`;

    let anchorText = customAnchor?.trim();
    if (!anchorText) {
      try {
        const liveSelection = sunEditorRef.current?.getSelection()?.toString()?.trim();
        anchorText = liveSelection || lastSelectedTextRef.current || targetTitle;
      } catch (e) {
        anchorText = lastSelectedTextRef.current || targetTitle;
      }
    }

    if (sunEditorRef.current) {
      try {
        sunEditorRef.current.focus();
      } catch (e) {}

      const safeAnchor = anchorText.replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const safeTitle = targetTitle.replace(/"/g, '&quot;');
      const linkHtml = `<a href="${url}" title="${safeTitle}">${safeAnchor}</a>`;

      try {
        sunEditorRef.current.insertHTML(linkHtml);
        const newContent = sunEditorRef.current.getContents();
        if (newContent) {
          setContent(newContent);
        }
      } catch (err) {
        setContent((prev: string) => prev + ` ${linkHtml}`);
      }

      lastSelectedTextRef.current = '';
      if (setHasUnsavedChanges) setHasUnsavedChanges(true);
      success(`Tautan internal disisipkan: "${anchorText}"`);
    } else {
      navigator.clipboard.writeText(url);
      info(`Tautan disalin ke clipboard: ${url}`);
    }
  }, [isWriterReadOnlyLive, setContent, setHasUnsavedChanges, success, info]);

  // 2. Live Trends API (Custom Hook)
  const { lsiKeywords, isTrendLoading, trendStatus } = useLiveTrends(focusKeyword);

  // 3. SEO & GEO Calculations (Custom Hook)
  const { seoAnalysis, geoAnalysis } = useSeoGeoAnalysis({
    title, content, focusKeyword, metaTitle, metaDescription,
    secondaryKeywords, featuredImage, featuredImageAlt,
    hasOriginalAngle, isComprehensive, profile
  });

  const [sessionMediaKeys, setSessionMediaKeys] = useState<string[]>([]);
  const addSessionMediaKey = useCallback((key: string) => {
    setSessionMediaKeys(prev => [...new Set([...prev, key])]);
  }, []);

  useEffect(() => {
    setSessionMediaKeys([]);
  }, [formSourceKey]);

  // 4. SunEditor Config (Custom Hook)
  const { EDITOR_OPTIONS, handleImageUploadBefore } = useSunEditor(addSessionMediaKey);

  // Score color helper
  const getScoreBadge = (score: number) => {
    if (score >= 85) return { bg: 'bg-teal-50 text-teal-800 border-teal-200', label: 'Optimal' };
    if (score >= 70) return { bg: 'bg-emerald-50 text-emerald-800 border-emerald-200', label: 'Cukup' };
    return { bg: 'bg-amber-50 text-amber-800 border-amber-200', label: 'Perlu Ditingkatkan' };
  };

  const scoreBadge = getScoreBadge(seoAnalysis.score);
  const geoScoreBadge = getScoreBadge(geoAnalysis.score);

  // Helper membaca konten terbaru langsung dari SunEditor
  const readLiveEditorContent = (): string => {
    let currentLiveContent = content;
    if (sunEditorRef.current) {
      try {
        const liveContents = sunEditorRef.current.getContents(false);
        if (typeof liveContents === 'string') {
          currentLiveContent = liveContents;
          if (currentLiveContent !== content) {
            setContent(currentLiveContent);
          }
        }
      } catch (e) {
        console.warn('Gagal membaca getContents langsung dari SunEditor instance:', e);
      }
    }
    return currentLiveContent;
  };

  const buildRevisionApiPayload = (targetRevStatus: 'draft' | 'pending_review' | 'revision_requested', explicitWriterSummary?: string | null) => {
    const currentLiveContent = readLiveEditorContent();
    if (currentLiveContent.includes('data:image/')) {
      showError('Artikel mengandung gambar copy-paste (Base64). Harap hapus dan unggah melalui tombol gambar di editor.');
      return null;
    }
    if (hasUnauthorizedNewExternalImagesUi(currentLiveContent, [article.content, activeRevision?.content, formBaseline.content])) {
      showError('Penyematan gambar baru melalui tautan eksternal tidak diizinkan melalui editor web. Harap unggah gambar langsung menggunakan tombol Insert Image.');
      return null;
    }
    if (secondaryKeywords.length > 5) {
      showError('Maksimal 5 Secondary Keywords per artikel. Hapus kelebihan kata kunci di tab Keywords sebelum menyimpan.');
      return null;
    }
    if (!title.trim()) {
      showError('Judul artikel wajib diisi!');
      return null;
    }
    let finalSlug = slug.trim();
    if (!finalSlug) {
      finalSlug = generateSlug(title);
      setSlug(finalSlug);
    }

    return {
      title: title.trim(),
      slug: finalSlug,
      excerpt: metaDescription || '',
      content: currentLiveContent,
      category_id: categoryId || null,
      focus_keyword: focusKeyword || null,
      secondary_keywords: secondaryKeywords || [],
      meta_title: metaTitle || null,
      meta_description: metaDescription || null,
      seo_score: seoAnalysis.score,
      geo_score: geoAnalysis.score,
      geo_original_angle: hasOriginalAngle ? 1 : 0,
      geo_comprehensive: isComprehensive ? 1 : 0,
      word_count: seoAnalysis.wordCount,
      reading_time_minutes: seoAnalysis.readingTime,
      featured_image: featuredImage || null,
      featured_image_alt: featuredImageAlt || null,
      featured_image_caption: featuredImageCaption || null,
      tag_ids: tagIds || [],
      session_media_keys: sessionMediaKeys,
      status: targetRevStatus,
      writer_summary: explicitWriterSummary !== undefined ? explicitWriterSummary : (writerSummaryInput.trim() || null),
      ...(activeRevision ? { version: activeRevision.version } : {})
    };
  };

  // Switch Mode Handler (Live <-> Revision)
  const handleSwitchMode = async (nextMode: 'live' | 'revision') => {
    if (nextMode === editorMode) return;
    if (localHasUnsavedChanges) {
      const ok = await showConfirm(
        'Pindah Tampilan',
        'Ada perubahan yang belum disimpan pada tampilan saat ini. Yakin ingin berpindah tanpa menyimpan?',
        'Pindah',
        'Batal'
      );
      if (!ok) return;
    }
    setEditorMode(nextMode);
  };

  // --- POST-PUBLISH REVISION HANDLERS ---

  // Simpan / Ajukan Draf Pembaruan (Writer atau Editor evaluasi)
  const handleSaveRevision = async (
    targetRevStatus: 'draft' | 'pending_review' | 'revision_requested',
    explicitWriterSummary?: string | null
  ): Promise<boolean> => {
    const payload = buildRevisionApiPayload(targetRevStatus, explicitWriterSummary);
    if (!payload) return false;

    setSavingAction(`rev_${targetRevStatus}`);
    try {
      const res = await api.put(`/posts/${article.id}/revision`, payload);
      setSessionMediaKeys([]);
      setLastSavedTime(new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }));
      if (onRefreshArticle) {
        await onRefreshArticle(article.id);
      }
      setEditorMode('revision');
      flashNotification(res.data?.message || 'Draf pembaruan berhasil disimpan.');
      return true;
    } catch (err: any) {
      console.error('Gagal menyimpan draf pembaruan:', err);
      showError(handleApiError(err));
      return false;
    } finally {
      setSavingAction(null);
    }
  };

  // Penulis menarik pengajuan pembaruan ke draf atau membuang draf pembaruan sendiri
  const handleWithdrawRevision = async (action: 'to_draft' | 'discard') => {
    if (action === 'discard') {
      const ok = await showConfirm(
        'Batalkan Draf Pembaruan',
        'Draf pembaruan ini akan dihapus permanen. Artikel yang sedang tayang di publik tidak akan terpengaruh. Lanjutkan?',
        'Buang Draf',
        'Batal'
      );
      if (!ok) return;
    }

    setSavingAction(`rev_withdraw_${action}`);
    try {
      const res = await api.post(`/posts/${article.id}/revision/withdraw`, { action });
      setSessionMediaKeys([]);
      if (onRefreshArticle) {
        await onRefreshArticle(article.id);
      }
      if (action === 'discard') {
        setEditorMode('live');
      }
      flashNotification(res.data?.message || 'Status pembaruan berhasil diperbarui.');
    } catch (err: any) {
      console.error('Gagal menarik draf pembaruan:', err);
      showError(handleApiError(err));
    } finally {
      setSavingAction(null);
    }
  };

  // Editor / Admin / Super Admin: Minta Pembaruan ke Penulis (Artikel tetap LIVE!)
  const handleRequestPublishedUpdate = async () => {
    const note = requestUpdateNoteInput.trim();
    if (note.length < 5) {
      showError('Tuliskan catatan instruksi pembaruan minimal 5 karakter.');
      return;
    }

    setSavingAction('rev_request');
    try {
      const res = await api.post(`/posts/${article.id}/revision/request`, { editor_notes: note });
      setShowRequestUpdateModal(false);
      setRequestUpdateNoteInput('');
      if (onRefreshArticle) {
        await onRefreshArticle(article.id);
      }
      setEditorMode('revision');
      flashNotification(res.data?.message || 'Permintaan pembaruan berhasil dikirim ke penulis.');
    } catch (err: any) {
      console.error('Gagal meminta pembaruan artikel:', err);
      showError(handleApiError(err));
    } finally {
      setSavingAction(null);
    }
  };

  // Editor / Admin / Super Admin: Setujui & Terbitkan Pembaruan secara atomik ke live
  const handleApproveRevision = async () => {
    const ok = await showConfirm(
      'Setujui & Terbitkan Pembaruan',
      'Perubahan pada draf pembaruan ini akan langsung menggantikan konten artikel yang sedang tayang di publik. Lanjutkan?',
      'Terbitkan Pembaruan',
      'Batal'
    );
    if (!ok) return;

    const payload = buildRevisionApiPayload('pending_review');
    if (!payload) return;

    setSavingAction('rev_approve');
    try {
      const { status: _ignoredStatus, ...approvePayload } = payload;
      const res = await api.post(`/posts/${article.id}/revision/approve`, approvePayload);
      setSessionMediaKeys([]);
      setLastSavedTime(new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }));
      if (onRefreshArticle) {
        await onRefreshArticle(article.id);
      }
      setEditorMode('live');
      flashNotification(res.data?.message || 'Pembaruan berhasil disetujui dan langsung tayang!');
    } catch (err: any) {
      console.error('Gagal menyetujui pembaruan:', err);
      showError(handleApiError(err));
    } finally {
      setSavingAction(null);
    }
  };

  // Editor / Admin / Super Admin: Tolak Usulan Pembaruan (Live artikel tetap utuh)
  const handleRejectRevision = async () => {
    setSavingAction('rev_reject');
    try {
      const res = await api.post(`/posts/${article.id}/revision/reject`, {
        editor_notes: rejectUpdateNoteInput.trim() || null
      });
      setShowRejectUpdateModal(false);
      setRejectUpdateNoteInput('');
      setSessionMediaKeys([]);
      if (onRefreshArticle) {
        await onRefreshArticle(article.id);
      }
      setEditorMode('live');
      flashNotification(res.data?.message || 'Usulan pembaruan ditolak. Artikel live tetap utuh.');
    } catch (err: any) {
      console.error('Gagal menolak pembaruan:', err);
      showError(handleApiError(err));
    } finally {
      setSavingAction(null);
    }
  };

  // Editor / Admin / Super Admin (DARURAT): Tarik artikel dari publikasi (Unpublish ke status revision)
  const handleEmergencyUnpublish = async () => {
    const reason = unpublishReasonInput.trim();
    if (reason.length < 5) {
      showError('Tuliskan alasan penarikan artikel minimal 5 karakter.');
      return;
    }

    setSavingAction('unpublish_revision');
    try {
      const res = await api.post(`/posts/${article.id}/unpublish-revision`, {
        curation_notes: reason
      });
      setShowUnpublishModal(false);
      setUnpublishReasonInput('');
      setEditorMode('live');
      if (onRefreshArticle) {
        await onRefreshArticle(article.id);
      }
      flashNotification(res.data?.message || 'Artikel berhasil ditarik dari publikasi untuk revisi penuh.');
    } catch (err: any) {
      console.error('Gagal menarik artikel dari publikasi:', err);
      showError(handleApiError(err));
    } finally {
      setSavingAction(null);
    }
  };

  // --- STANDARD SAVE LOGIC (Pre-Publish / Direct Live Edit by Editor/Admin) ---
  const triggerSave = async (targetStatus: Article['status'], explicitCurationNotes?: string | null) => {
    if (status === 'published' && !canPublishDirectly) {
      showError('Artikel yang telah dipublikasikan tidak dapat diubah langsung oleh penulis. Gunakan tombol "Ajukan Pembaruan".');
      return null;
    }

    const currentLiveContent = readLiveEditorContent();

    if (currentLiveContent.includes('data:image/')) {
      showError('Artikel mengandung gambar copy-paste (Base64). Harap hapus dan unggah melalui tombol gambar di editor agar performa situs tetap cepat.');
      return null;
    }

    if (hasUnauthorizedNewExternalImagesUi(currentLiveContent, [article.content, formBaseline.content])) {
      showError('Penyematan gambar baru melalui tautan eksternal tidak diizinkan melalui editor web. Harap unggah gambar langsung menggunakan tombol Insert Image.');
      return null;
    }

    if (secondaryKeywords.length > 5) {
      showError('Maksimal 5 Secondary Keywords per artikel. Hapus kelebihan kata kunci di tab Keywords sebelum menyimpan.');
      return null;
    }

    if (!title.trim()) {
      showError('Judul artikel wajib diisi!');
      return null;
    }

    let finalSlug = slug.trim();
    if (!finalSlug) {
      finalSlug = generateSlug(title);
      setSlug(finalSlug);
    }

    setSavingAction(targetStatus);
    const prevStatus = status;
    setStatus(targetStatus);

    const finalCurationNotes = explicitCurationNotes !== undefined ? explicitCurationNotes : curationNotes;

    const updatedArticle: Article = {
      ...article,
      title,
      slug: finalSlug,
      content: currentLiveContent,
      excerpt: metaDescription,
      categoryId,
      focusKeyword,
      secondaryKeywords,
      metaTitle,
      metaDescription,
      status: targetStatus,
      curationNotes: finalCurationNotes,
      seoScore: seoAnalysis.score,
      geoScore: geoAnalysis.score,
      geoOriginalAngle: hasOriginalAngle,
      geoComprehensive: isComprehensive,
      wordCount: seoAnalysis.wordCount,
      readingTimeMinutes: seoAnalysis.readingTime,
      updatedAt: new Date().toISOString(),
      featuredImage,
      featuredImageAlt,
      featuredImageCaption,
      tagIds,
      sessionMediaKeys,
      version: article.version || 1,
    };

    try {
      await onSave(updatedArticle);
      setSessionMediaKeys([]);
      setLastSavedTime(new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }));
      let notifMsg = 'Draft berhasil disimpan!';
      if (targetStatus === 'published') {
        notifMsg = 'Artikel berhasil dipublikasikan!';
      } else if (targetStatus === 'pending_review') {
        notifMsg = canPublishDirectly ? 'Perubahan kurasi berhasil disimpan!' : 'Artikel berhasil diajukan untuk dikurasi!';
      } else if (targetStatus === 'revision') {
        notifMsg = canPublishDirectly
          ? 'Permintaan revisi dan catatan berhasil dikirim ke penulis.'
          : 'Draf perbaikan revisi berhasil disimpan!';
        setCurationNotes(finalCurationNotes);
      }
      flashNotification(notifMsg);
      return updatedArticle;
    } catch (err) {
      setStatus(prevStatus);
      return null;
    } finally {
      setSavingAction(null);
    }
  };

  // Ringkasan Perbedaan Live vs Draf Pembaruan (untuk Editor & Penulis)
  const revisionDiffItems = useMemo(() => {
    if (!isRevisionMode) return [];
    const diffs: Array<{ label: string; liveVal: string; proposedVal: string }> = [];
    if (title.trim() !== (article.title || '').trim()) {
      diffs.push({ label: 'Judul', liveVal: article.title || '-', proposedVal: title || '-' });
    }
    if (slug.trim() !== (article.slug || '').trim()) {
      diffs.push({ label: 'Slug URL', liveVal: `/${article.slug}`, proposedVal: `/${slug}` });
    }
    if ((categoryId || '') !== (article.categoryId || '')) {
      const liveCat = categories.find(c => c.id === article.categoryId)?.name || 'Tanpa Kategori';
      const propCat = categories.find(c => c.id === categoryId)?.name || 'Tanpa Kategori';
      diffs.push({ label: 'Kategori', liveVal: liveCat, proposedVal: propCat });
    }
    if ((focusKeyword || '').trim() !== (article.focusKeyword || '').trim()) {
      diffs.push({ label: 'Kata Kunci Utama', liveVal: article.focusKeyword || '-', proposedVal: focusKeyword || '-' });
    }
    if ((featuredImage || '') !== (article.featuredImage || '')) {
      diffs.push({ label: 'Gambar Sampul', liveVal: article.featuredImage ? 'Ada' : 'Kosong', proposedVal: featuredImage ? 'Diperbarui' : 'Dihapus' });
    }
    const wordDiff = seoAnalysis.wordCount - (article.wordCount || 0);
    if (content !== (article.content || '')) {
      diffs.push({
        label: 'Isi Naskah',
        liveVal: `${article.wordCount || 0} kata`,
        proposedVal: `${seoAnalysis.wordCount} kata (${wordDiff >= 0 ? '+' : ''}${wordDiff})`
      });
    }
    if (seoAnalysis.score !== (article.seoScore || 0) || geoAnalysis.score !== (article.geoScore || 0)) {
      diffs.push({
        label: 'Skor Mutu',
        liveVal: `SEO ${article.seoScore || 0} | GEO ${article.geoScore || 0}`,
        proposedVal: `SEO ${seoAnalysis.score} | GEO ${geoAnalysis.score}`
      });
    }
    return diffs;
  }, [isRevisionMode, title, slug, categoryId, focusKeyword, featuredImage, content, seoAnalysis, geoAnalysis, article, categories]);

  const currentCategory = categories.find((c) => c.id === categoryId);

  return (
    <div className="h-full flex flex-col transition-colors overflow-hidden bg-white">
      {/* Toast Notification */}
      {showNotification && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center space-x-2.5 px-4 py-3 bg-teal-900 text-white text-sm font-medium rounded-xl shadow-lg animate-in fade-in slide-in-from-bottom-3 duration-200">
          <CheckCircle2 className="w-4 h-4 text-teal-400" />
          <span>{showNotification}</span>
        </div>
      )}

      {/* Sleek Interface Header */}
      <header className="min-h-16 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 px-4 sm:px-6 lg:px-8 py-2 bg-white shrink-0 z-20">
        {/* Left: Title & Status */}
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            onClick={onBack}
            className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-50 rounded-xl transition-colors shrink-0 cursor-pointer"
            title="Kembali ke list artikel"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>

          <h1 className="text-base sm:text-lg font-bold text-slate-800 truncate max-w-[180px] sm:max-w-xs md:max-w-sm">
            {title.trim() ? title : 'New Article'}
          </h1>

          {isRevisionMode && (
            <span className="inline-flex items-center gap-1 text-[11px] bg-indigo-50 text-indigo-700 px-2.5 py-0.5 rounded-full font-bold shrink-0 border border-indigo-200">
              <GitBranch className="w-3 h-3" />
              <span>Draf Pembaruan</span>
            </span>
          )}

          {!isWriterReadOnlyLive && (
            localHasUnsavedChanges ? (
              <span className="hidden sm:inline-flex items-center gap-1.5 text-xs bg-amber-50 text-amber-700 px-2.5 py-0.5 rounded-full font-medium shrink-0 border border-amber-100/80">
                <AlertCircle className="w-3 h-3 text-amber-600" />
                <span>Belum Disimpan</span>
              </span>
            ) : (
              <span className="hidden sm:inline-flex items-center gap-1.5 text-xs bg-teal-50 text-teal-700 px-2.5 py-0.5 rounded-full font-medium shrink-0 border border-teal-100/80">
                <CheckCircle2 className="w-3 h-3 text-teal-600" />
                <span>Tersimpan {lastSavedTime}</span>
              </span>
            )
          )}

          {article.authorName && canPublishDirectly && (
            <span className="hidden xl:inline-flex items-center gap-1.5 text-xs bg-blue-50 text-blue-700 px-2.5 py-0.5 rounded-full font-medium shrink-0 border border-blue-100">
              <User className="w-3 h-3 text-blue-600" />
              <span>Penulis: {article.authorName}</span>
            </span>
          )}
        </div>

        {/* Right: Actions */}
        <div className="flex items-center gap-2 shrink-0 flex-wrap justify-end">
          <div className="hidden xl:flex items-center gap-2">
            <button
              onClick={() => setShowSopModal(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-teal-200/80 bg-teal-50/70 hover:bg-teal-100/70 text-teal-800 text-xs font-semibold transition-all cursor-pointer shadow-2xs"
              title="Buka Standar Operasional Penulis (Klub 85+)"
            >
              <BookOpen className="w-3.5 h-3.5 text-teal-600" />
              <span>SOP</span>
            </button>
            <button
              onClick={() => { setActiveSeoTab('checklist'); setIsSeoPanelOpen(true); }}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${scoreBadge.bg}`}
              title="Skor SEO"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>SEO {seoAnalysis.score}</span>
            </button>
            <button
              onClick={() => { setActiveSeoTab('geo'); setIsSeoPanelOpen(true); }}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${geoScoreBadge.bg}`}
              title="Skor GEO (Generative Engine Optimization)"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>GEO {geoAnalysis.score}</span>
            </button>
          </div>

          <button
            onClick={() => setIsSeoPanelOpen(!isSeoPanelOpen)}
            className={`p-2 rounded-xl border text-xs transition-colors cursor-pointer ${isSeoPanelOpen
              ? 'bg-teal-50 border-teal-200 text-teal-800'
              : 'border-slate-200 text-slate-400 hover:text-slate-700 hover:bg-slate-50'
            }`}
            title="Toggle Panel Asisten SEO"
          >
            <Sliders className="w-4 h-4" />
          </button>

          <button
            onClick={async () => {
              if (isRevisionMode) {
                if (localHasUnsavedChanges || !activeRevision) {
                  const targetRevSt = activeRevision?.status === 'pending_review'
                    ? 'pending_review'
                    : activeRevision?.status === 'revision_requested'
                    ? 'revision_requested'
                    : 'draft';
                  const savedOk = await handleSaveRevision(targetRevSt);
                  if (!savedOk) return;
                }
                onPreview(article, true);
                return;
              }

              let artToPreview: Article = {
                ...article,
                title, slug, content, categoryId, focusKeyword, secondaryKeywords,
                metaTitle, metaDescription, status, seoScore: seoAnalysis.score,
                wordCount: seoAnalysis.wordCount, readingTimeMinutes: seoAnalysis.readingTime,
                featuredImage, featuredImageAlt, featuredImageCaption,
              };

              if (!isWriterReadOnlyLive && (localHasUnsavedChanges || article.id.startsWith('art-'))) {
                const saved = await triggerSave(status);
                if (saved) {
                  artToPreview = saved;
                } else {
                  return;
                }
              }
              onPreview(artToPreview, false);
            }}
            className="hidden sm:inline-flex px-3 py-2 text-xs sm:text-sm font-semibold text-slate-500 hover:text-slate-800 hover:bg-slate-50 rounded-xl transition-colors cursor-pointer"
          >
            {isRevisionMode ? 'Pratinjau Pembaruan' : 'Pratinjau'}
          </button>

          {/* ================================================================= */}
          {/* AKSI HEADER BERDASARKAN MODE (REVISI PASCA-TERBIT VS NASKAH UTAMA) */}
          {/* ================================================================= */}
          {isRevisionMode ? (
            canPublishDirectly ? (
              /* EDITOR / ADMIN / SUPER ADMIN dalam Mode Tinjau Draf Pembaruan */
              <>
                <button
                  disabled={isSaving}
                  onClick={() => handleSaveRevision((activeRevision?.status === 'revision_requested' ? 'revision_requested' : 'pending_review'))}
                  className="px-3 py-2 text-xs sm:text-sm font-semibold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200/70 rounded-xl transition-all cursor-pointer flex items-center gap-1.5 disabled:opacity-60"
                  title="Simpan suntingan kurasi pada draf pembaruan tanpa menerbitkan dulu"
                >
                  {savingAction?.startsWith('rev_') && savingAction !== 'rev_approve' && savingAction !== 'rev_reject' && savingAction !== 'rev_request'
                    ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    : null}
                  <span>Simpan Evaluasi</span>
                </button>

                <button
                  disabled={isSaving}
                  onClick={() => {
                    setRejectUpdateNoteInput('');
                    setShowRejectUpdateModal(true);
                  }}
                  className="px-3 py-2 text-xs sm:text-sm font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-xl transition-all cursor-pointer flex items-center gap-1.5 disabled:opacity-60"
                  title="Tolak usulan pembaruan ini (artikel publik tetap tidak berubah)"
                >
                  <Ban className="w-3.5 h-3.5 text-slate-500" />
                  <span>Tolak</span>
                </button>

                <button
                  disabled={isSaving}
                  onClick={() => {
                    setRequestUpdateNoteInput(activeRevision?.editorNotes || '');
                    setShowRequestUpdateModal(true);
                  }}
                  className="px-3 py-2 text-xs sm:text-sm font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200/80 rounded-xl transition-all cursor-pointer flex items-center gap-1.5 disabled:opacity-60"
                  title="Kembalikan draf pembaruan ke penulis dengan catatan perbaikan"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Minta Perbaikan</span>
                </button>

                <button
                  disabled={isSaving}
                  onClick={handleApproveRevision}
                  className="px-4 py-2 text-xs sm:text-sm font-semibold bg-teal-600 text-white rounded-xl shadow-lg shadow-teal-600/20 hover:bg-teal-700 active:bg-teal-800 transition-all cursor-pointer flex items-center gap-1.5 disabled:opacity-60"
                  title="Setujui draf pembaruan ini dan langsung perbarui artikel yang tayang di publik"
                >
                  {savingAction === 'rev_approve'
                    ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    : <CheckCircle2 className="w-3.5 h-3.5" />}
                  <span>Setujui &amp; Terbitkan Pembaruan</span>
                </button>
              </>
            ) : (
              /* WRITER dalam Mode Draf Pembaruan Pasca-Terbit */
              <>
                {!activeRevision ? (
                  <button
                    disabled={isSaving}
                    onClick={() => handleSwitchMode('live')}
                    className="px-3 py-2 text-xs sm:text-sm font-semibold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200/70 rounded-xl transition-all cursor-pointer"
                  >
                    Batal
                  </button>
                ) : activeRevision.status === 'pending_review' ? (
                  <button
                    disabled={isSaving}
                    onClick={() => handleWithdrawRevision('to_draft')}
                    className="px-3 py-2 text-xs sm:text-sm font-semibold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200/70 rounded-xl transition-all cursor-pointer flex items-center gap-1.5 disabled:opacity-60"
                    title="Tarik pengajuan pembaruan kembali ke draf untuk diedit"
                  >
                    {savingAction === 'rev_withdraw_to_draft' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
                    <span>Tarik ke Draf</span>
                  </button>
                ) : activeRevision.status === 'draft' && activeRevision.initiatedBy === 'writer' ? (
                  <button
                    disabled={isSaving}
                    onClick={() => handleWithdrawRevision('discard')}
                    className="px-3 py-2 text-xs sm:text-sm font-semibold text-rose-700 hover:bg-rose-50 border border-rose-200 rounded-xl transition-all cursor-pointer disabled:opacity-60"
                    title="Hapus draf pembaruan ini (artikel publik tetap utuh)"
                  >
                    Buang Draf
                  </button>
                ) : null}

                {activeRevision?.status !== 'pending_review' && (
                  <button
                    disabled={isSaving}
                    onClick={() => handleSaveRevision(activeRevision?.status === 'revision_requested' ? 'revision_requested' : 'draft')}
                    className="px-3 py-2 text-xs sm:text-sm font-semibold text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200/70 rounded-xl transition-all cursor-pointer flex items-center gap-1.5 disabled:opacity-60"
                  >
                    {(savingAction === 'rev_draft' || savingAction === 'rev_revision_requested') ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
                    <span>{activeRevision?.status === 'revision_requested' ? 'Simpan Progres' : 'Simpan Draf'}</span>
                  </button>
                )}

                <button
                  disabled={isSaving}
                  onClick={() => setShowSubmitUpdateModal(true)}
                  className="px-4 py-2 text-xs sm:text-sm font-semibold bg-teal-600 text-white rounded-xl shadow-lg shadow-teal-600/20 hover:bg-teal-700 active:bg-teal-800 transition-all cursor-pointer flex items-center gap-1.5 disabled:opacity-60"
                  title="Kirimkan hasil pembaruan artikel ini ke antrean kurasi Editor"
                >
                  {savingAction === 'rev_pending_review'
                    ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    : <FileCheck className="w-3.5 h-3.5" />}
                  <span>
                    {activeRevision?.status === 'pending_review'
                      ? 'Perbarui Pengajuan'
                      : activeRevision?.status === 'revision_requested'
                      ? 'Kirim Hasil Pembaruan'
                      : 'Ajukan Pembaruan'}
                  </span>
                </button>
              </>
            )
          ) : (
            /* MODE NASKAH UTAMA (Draft, Pending Review, Revision, atau Published Live) */
            <>
              {/* Tombol Simpan Sekunder */}
              {canPublishDirectly ? (
                status === 'pending_review' ? (
                  <button
                    id="btn-save-evaluation"
                    disabled={isSaving}
                    onClick={() => triggerSave('pending_review')}
                    className="px-3 sm:px-4 py-2 text-xs sm:text-sm font-semibold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200/70 rounded-xl transition-all cursor-pointer flex items-center gap-1.5"
                    title="Simpan evaluasi tanpa mengubah status antrean kurasi"
                  >
                    {savingAction === 'pending_review' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
                    <span>Simpan Evaluasi</span>
                  </button>
                ) : status === 'revision' ? (
                  <button
                    id="btn-save-evaluation"
                    disabled={isSaving}
                    onClick={() => triggerSave('revision')}
                    className="px-3 sm:px-4 py-2 text-xs sm:text-sm font-semibold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200/70 rounded-xl transition-all cursor-pointer flex items-center gap-1.5"
                    title="Simpan perbaikan tanpa mengubah status revisi"
                  >
                    {savingAction === 'revision' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
                    <span>Simpan Catatan</span>
                  </button>
                ) : status === 'draft' ? (
                  <button
                    id="btn-save-draft"
                    disabled={isSaving}
                    onClick={() => triggerSave('draft')}
                    className="px-3 sm:px-4 py-2 text-xs sm:text-sm font-semibold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200/70 rounded-xl transition-all cursor-pointer flex items-center gap-1.5"
                  >
                    {savingAction === 'draft' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
                    <span>Draft</span>
                  </button>
                ) : null
              ) : (
                status === 'revision' ? (
                  <button
                    id="btn-save-progress"
                    disabled={isSaving}
                    onClick={() => triggerSave('revision')}
                    className="px-3 sm:px-4 py-2 text-xs sm:text-sm font-semibold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200/70 rounded-xl transition-all cursor-pointer flex items-center gap-1.5"
                    title="Simpan progres perbaikan tanpa mengubah status revisi"
                  >
                    {savingAction === 'revision' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
                    <span>Simpan Progres</span>
                  </button>
                ) : status === 'pending_review' ? (
                  <button
                    id="btn-withdraw-draft"
                    disabled={isSaving}
                    onClick={() => triggerSave('draft')}
                    className="px-3 sm:px-4 py-2 text-xs sm:text-sm font-semibold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200/70 rounded-xl transition-all cursor-pointer flex items-center gap-1.5"
                    title="Tarik kembali naskah ke draf pribadi sebelum dievaluasi Editor"
                  >
                    {savingAction === 'draft' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
                    <span>Tarik ke Draf</span>
                  </button>
                ) : status === 'draft' ? (
                  <button
                    id="btn-save-draft"
                    disabled={isSaving}
                    onClick={() => triggerSave('draft')}
                    className="px-3 sm:px-4 py-2 text-xs sm:text-sm font-semibold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200/70 rounded-xl transition-all cursor-pointer flex items-center gap-1.5"
                  >
                    {savingAction === 'draft' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
                    <span>Draft</span>
                  </button>
                ) : null
              )}

              {/* Tombol Kurasi / Publikasi Utama */}
              {canPublishDirectly ? (
                status === 'pending_review' ? (
                  <>
                    <button
                      id="btn-request-revision"
                      disabled={isSaving}
                      onClick={() => {
                        setRevisionNoteInput(curationNotes || '');
                        setShowRevisionModal(true);
                      }}
                      className="px-3 sm:px-4 py-2 text-xs sm:text-sm font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200/80 rounded-xl transition-all cursor-pointer flex items-center gap-1.5 disabled:opacity-70"
                      title="Kembalikan artikel ke penulis dengan catatan revisi"
                    >
                      {savingAction === 'revision' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />}
                      <span>Minta Revisi</span>
                    </button>

                    <button
                      id="btn-publish-article"
                      disabled={isSaving}
                      onClick={() => triggerSave('published')}
                      className="px-4 sm:px-5 py-2 text-xs sm:text-sm font-semibold bg-teal-600 text-white rounded-xl shadow-lg shadow-teal-600/20 hover:bg-teal-700 active:bg-teal-800 transition-all cursor-pointer flex items-center gap-1.5 disabled:opacity-70"
                      title="Setujui dan publikasikan artikel ke blog"
                    >
                      {savingAction === 'published' ? <Loader2 className="w-3.5 h-3.5 animate-spin hidden sm:inline" /> : <CheckCircle2 className="w-3.5 h-3.5 hidden sm:inline" />}
                      <span>Setujui &amp; Terbitkan</span>
                    </button>
                  </>
                ) : status === 'revision' ? (
                  <>
                    <button
                      id="btn-edit-revision-note"
                      disabled={isSaving}
                      onClick={() => {
                        setRevisionNoteInput(curationNotes || '');
                        setShowRevisionModal(true);
                      }}
                      className="px-3 sm:px-4 py-2 text-xs sm:text-sm font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200/80 rounded-xl transition-all cursor-pointer flex items-center gap-1.5 disabled:opacity-70"
                      title="Perbarui catatan instruksi perbaikan kepada penulis"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Ubah Catatan Revisi</span>
                    </button>

                    <button
                      id="btn-publish-article"
                      disabled={isSaving}
                      onClick={() => triggerSave('published')}
                      className="px-4 sm:px-5 py-2 text-xs sm:text-sm font-semibold bg-teal-600 text-white rounded-xl shadow-lg shadow-teal-600/20 hover:bg-teal-700 active:bg-teal-800 transition-all cursor-pointer flex items-center gap-1.5 disabled:opacity-70"
                      title="Setujui dan langsung terbitkan artikel"
                    >
                      {savingAction === 'published' ? <Loader2 className="w-3.5 h-3.5 animate-spin hidden sm:inline" /> : <CheckCircle2 className="w-3.5 h-3.5 hidden sm:inline" />}
                      <span>Setujui &amp; Terbitkan</span>
                    </button>
                  </>
                ) : status === 'published' ? (
                  /* EDITOR / ADMIN / SUPER ADMIN pada Artikel Terbit (Mode Live) */
                  <>
                    <button
                      id="btn-request-published-update"
                      disabled={isSaving}
                      onClick={() => {
                        setRequestUpdateNoteInput(activeRevision?.editorNotes || '');
                        setShowRequestUpdateModal(true);
                      }}
                      className="px-3 py-2 text-xs sm:text-sm font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200/80 rounded-xl transition-all cursor-pointer flex items-center gap-1.5 disabled:opacity-60"
                      title="Kirim tugas pembaruan ke penulis sementara artikel publik tetap aktif tayang"
                    >
                      <GitBranch className="w-3.5 h-3.5" />
                      <span>Minta Pembaruan</span>
                    </button>

                    <button
                      id="btn-emergency-unpublish"
                      disabled={isSaving}
                      onClick={() => {
                        setUnpublishReasonInput('');
                        setShowUnpublishModal(true);
                      }}
                      className="px-3 py-2 text-xs sm:text-sm font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200/80 rounded-xl transition-all cursor-pointer flex items-center gap-1.5 disabled:opacity-60"
                      title="Darurat: Tarik artikel dari publik sementara ke status revisi"
                    >
                      <EyeOff className="w-3.5 h-3.5" />
                      <span className="hidden md:inline">Tarik ke Revisi</span>
                    </button>

                    <button
                      id="btn-publish-article"
                      disabled={isSaving}
                      onClick={() => triggerSave('published')}
                      className="px-4 sm:px-5 py-2 text-xs sm:text-sm font-semibold bg-teal-600 text-white rounded-xl shadow-lg shadow-teal-600/20 hover:bg-teal-700 active:bg-teal-800 transition-all cursor-pointer flex items-center gap-1.5 disabled:opacity-70"
                    >
                      {savingAction === 'published' ? <Loader2 className="w-3.5 h-3.5 animate-spin hidden sm:inline" /> : <Send className="w-3.5 h-3.5 hidden sm:inline" />}
                      <span>Perbarui Publikasi</span>
                    </button>
                  </>
                ) : (
                  <button
                    id="btn-publish-article"
                    disabled={isSaving}
                    onClick={() => triggerSave('published')}
                    className="px-4 sm:px-6 py-2 text-xs sm:text-sm font-semibold bg-teal-600 text-white rounded-xl shadow-lg shadow-teal-600/20 hover:bg-teal-700 active:bg-teal-800 transition-all cursor-pointer flex items-center gap-1.5 disabled:opacity-70"
                  >
                    {savingAction === 'published' ? <Loader2 className="w-3.5 h-3.5 animate-spin hidden sm:inline" /> : <Send className="w-3.5 h-3.5 hidden sm:inline" />}
                    <span>Publikasikan</span>
                  </button>
                )
              ) : (
                /* WRITER pada Mode Naskah Utama */
                status === 'published' ? (
                  <button
                    id="btn-start-published-revision"
                    onClick={() => setEditorMode('revision')}
                    className="px-4 py-2 text-xs sm:text-sm font-semibold bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white rounded-xl shadow-md shadow-indigo-600/20 transition-all cursor-pointer flex items-center gap-1.5"
                    title="Sunting draf pembaruan tanpa menurunkan artikel yang sedang tayang di blog"
                  >
                    <PenSquare className="w-3.5 h-3.5" />
                    <span>{activeRevision ? 'Buka Draf Pembaruan' : 'Ajukan Pembaruan'}</span>
                  </button>
                ) : (
                  <button
                    id="btn-submit-curation"
                    disabled={isSaving}
                    onClick={() => {
                      if (seoAnalysis.score < 85 || geoAnalysis.score < 85) {
                        setShowQualityGateModal(true);
                      } else {
                        triggerSave('pending_review');
                      }
                    }}
                    className="px-4 sm:px-6 py-2 text-xs sm:text-sm font-semibold bg-teal-600 text-white rounded-xl shadow-lg shadow-teal-600/20 hover:bg-teal-700 active:bg-teal-800 transition-all cursor-pointer flex items-center gap-1.5 disabled:opacity-70"
                    title="Ajukan artikel untuk dikurasi dan disetujui oleh Editor sebelum terbit"
                  >
                    {savingAction === 'pending_review' ? <Loader2 className="w-3.5 h-3.5 animate-spin hidden sm:inline" /> : <FileCheck className="w-3.5 h-3.5 hidden sm:inline" />}
                    <span>
                      {status === 'pending_review'
                        ? 'Perbarui Pengajuan'
                        : status === 'revision'
                        ? 'Kirim Ulang untuk Dikurasi'
                        : 'Ajukan untuk Dikurasi'}
                    </span>
                  </button>
                )
              )}
            </>
          )}
        </div>
      </header>

      {/* ==================================================================== */}
      {/* BANNER INFORMASI & SWITCHER MODE PEMBARUAN ARTIKEL PASCA-TERBIT      */}
      {/* ==================================================================== */}
      {isPublished && (
        <div className={`border-b px-5 sm:px-8 py-3 text-xs shrink-0 space-y-2.5 ${
          isRevisionMode
            ? activeRevision?.status === 'revision_requested'
              ? 'bg-rose-50 border-rose-200/80 text-rose-900'
              : activeRevision?.status === 'pending_review'
              ? 'bg-amber-50 border-amber-200/80 text-amber-900'
              : 'bg-indigo-50 border-indigo-200/80 text-indigo-900'
            : 'bg-sky-50 border-sky-200/80 text-sky-900'
        }`}>
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
            <div className="flex items-start gap-2.5">
              {isRevisionMode ? (
                <GitBranch className={`w-4 h-4 shrink-0 mt-0.5 ${
                  activeRevision?.status === 'revision_requested'
                    ? 'text-rose-600'
                    : activeRevision?.status === 'pending_review'
                    ? 'text-amber-600'
                    : 'text-indigo-600'
                }`} />
              ) : (
                <ShieldCheck className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
              )}

              <div>
                {isRevisionMode ? (
                  activeRevision?.status === 'revision_requested' ? (
                    <p>
                      <strong>Perlu Pembaruan (Artikel Live Tetap Tayang):</strong>{' '}
                      {canPublishDirectly
                        ? 'Anda telah mengirim permintaan pembaruan ke penulis. Artikel publik tetap aktif diakses pembaca selama proses perbaikan berlangsung.'
                        : 'Redaksi meminta pembaruan pada artikel terbit ini. Silakan perbarui naskah di bawah lalu klik "Kirim Hasil Pembaruan". Artikel live di blog tetap tayang tanpa terganggu.'}
                    </p>
                  ) : activeRevision?.status === 'pending_review' ? (
                    <p>
                      <strong>Pembaruan Menunggu Kurasi (Artikel Live Tetap Tayang):</strong>{' '}
                      {canPublishDirectly
                        ? 'Penulis telah mengajukan pembaruan untuk artikel terbit ini. Tinjau perubahan di bawah, lalu klik "Setujui & Terbitkan Pembaruan", "Minta Perbaikan", atau "Tolak".'
                        : 'Usulan pembaruan Anda sedang dalam antrean kurasi Editor. Anda masih bisa menyunting ulang atau menarik ke draf sebelum diputuskan.'}
                    </p>
                  ) : (
                    <p>
                      <strong>Mode Draf Pembaruan (Zero-Downtime):</strong> Suntingan Anda disimpan secara terpisah dan <strong>tidak</strong> mengubah artikel yang sedang tayang sampai disetujui oleh Editor/Admin.
                    </p>
                  )
                ) : (
                  <p>
                    <strong>Artikel Aktif Terbit:</strong>{' '}
                    {canPublishDirectly
                      ? activeRevision
                        ? 'Anda sedang melihat versi Live saat ini. Terdapat draf pembaruan aktif yang dapat Anda tinjau.'
                        : 'Artikel sedang tayang di publik. Anda dapat menyunting langsung (Perbarui Publikasi), mengirim tugas "Minta Pembaruan" ke penulis tanpa menurunkan artikel, atau "Tarik ke Revisi" untuk kondisi darurat.'
                      : 'Naskah ini sedang tayang di publik. Untuk menjaga tautan & indeks SEO, versi live terkunci. Klik "Ajukan Pembaruan" untuk mulai menyunting versi pembaruan secara aman.'}
                  </p>
                )}
              </div>
            </div>

            {/* Switcher Versi Live vs Draf Pembaruan & Riwayat */}
            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              {(activeRevision || isRevisionMode) && (
                <div className="inline-flex items-center bg-white/90 border border-slate-200 rounded-xl p-0.5 shadow-2xs">
                  <button
                    type="button"
                    onClick={() => handleSwitchMode('revision')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer flex items-center gap-1 ${
                      isRevisionMode
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <GitBranch className="w-3 h-3" />
                    <span>Draf Pembaruan</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSwitchMode('live')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer flex items-center gap-1 ${
                      !isRevisionMode
                        ? 'bg-teal-600 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <ShieldCheck className="w-3 h-3" />
                    <span>Versi Live</span>
                  </button>
                </div>
              )}

              {isRevisionMode && revisionDiffItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowDiffSummary(prev => !prev)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/90 hover:bg-white border border-slate-200 text-[11px] font-semibold text-slate-700 cursor-pointer"
                >
                  <ArrowRightLeft className="w-3 h-3 text-indigo-600" />
                  <span>{revisionDiffItems.length} Perubahan</span>
                </button>
              )}

              {article.revisionHistory && article.revisionHistory.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowRevisionHistory(prev => !prev)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/90 hover:bg-white border border-slate-200 text-[11px] font-semibold text-slate-700 cursor-pointer"
                >
                  <History className="w-3 h-3 text-slate-500" />
                  <span>Riwayat ({article.revisionHistory.length})</span>
                </button>
              )}
            </div>
          </div>

          {/* Catatan Redaksi & Ringkasan Penulis untuk Draf Pembaruan Aktif */}
          {isRevisionMode && (activeRevision?.editorNotes || activeRevision?.writerSummary) && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {activeRevision.editorNotes && (
                <div className="p-2.5 bg-white/95 border border-rose-200 rounded-xl text-rose-900">
                  <span className="text-[10px] font-bold text-rose-700 uppercase tracking-wider block mb-0.5">
                    Catatan Instruksi Redaksi:
                  </span>
                  <p className="whitespace-pre-wrap leading-relaxed">{activeRevision.editorNotes}</p>
                </div>
              )}
              {activeRevision.writerSummary && (
                <div className="p-2.5 bg-white/95 border border-amber-200 rounded-xl text-amber-950">
                  <span className="text-[10px] font-bold text-amber-800 uppercase tracking-wider block mb-0.5">
                    Ringkasan Perubahan dari Penulis:
                  </span>
                  <p className="whitespace-pre-wrap leading-relaxed">{activeRevision.writerSummary}</p>
                </div>
              )}
            </div>
          )}

          {/* Ringkasan Perbedaan Live vs Draf Pembaruan */}
          {isRevisionMode && showDiffSummary && revisionDiffItems.length > 0 && (
            <div className="p-2.5 bg-white/90 border border-indigo-200/80 rounded-xl">
              <p className="text-[10px] font-bold text-indigo-800 uppercase tracking-wider mb-1.5">
                Ringkasan Perubahan Dibanding Versi Live:
              </p>
              <div className="flex flex-wrap gap-2">
                {revisionDiffItems.map((diff) => (
                  <div key={diff.label} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-700">
                    <span className="font-bold text-slate-800">{diff.label}:</span>
                    <span className="text-slate-400 line-through max-w-[140px] truncate">{diff.liveVal}</span>
                    <span className="text-indigo-500 font-bold">&rarr;</span>
                    <span className="font-semibold text-indigo-800 max-w-[180px] truncate">{diff.proposedVal}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Riwayat Pembaruan Pasca-Terbit */}
          {showRevisionHistory && article.revisionHistory && article.revisionHistory.length > 0 && (
            <div className="p-3 bg-white/95 border border-slate-200 rounded-xl space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold text-slate-600 uppercase tracking-wider">
                  Riwayat Pembaruan Sebelumnya
                </span>
                <button
                  type="button"
                  onClick={() => setShowRevisionHistory(false)}
                  className="text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="divide-y divide-slate-100">
                {article.revisionHistory.map((h) => (
                  <div key={h.id} className="py-1.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-[11px]">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${
                        h.status === 'approved'
                          ? 'bg-teal-50 text-teal-700 border border-teal-200'
                          : 'bg-slate-100 text-slate-600 border border-slate-200'
                      }`}>
                        {h.status === 'approved' ? 'Disetujui & Terbit' : 'Ditolak / Dibatalkan'}
                      </span>
                      {h.writerSummary && (
                        <span className="text-slate-700"><strong>Usulan:</strong> {h.writerSummary}</span>
                      )}
                      {h.editorNotes && (
                        <span className="text-rose-700"><strong>Catatan Redaksi:</strong> {h.editorNotes}</span>
                      )}
                    </div>
                    <span className="text-slate-400 shrink-0">
                      {formatDateTime(h.reviewedAt || h.updatedAt, false)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Banner Status Kurasi Pre-Publish (Non-Published) */}
      {status === 'pending_review' && (
        <div className="bg-amber-50 border-b border-amber-200/80 px-6 sm:px-10 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-900 shrink-0">
          <div className="flex items-start gap-2.5">
            <Clock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p>
                <strong>Menunggu Kurasi:</strong> Artikel ini sedang berada dalam antrean evaluasi Editor.{' '}
                {!canPublishDirectly
                  ? 'Anda masih dapat memperbarui isi draf ini atau menarik ke draf sebelum diputuskan oleh Editor.'
                  : 'Sebagai Editor/Admin, Anda dapat memeriksa kepatuhan mutu di panel kanan, lalu menyetujui terbit atau meminta revisi.'}
              </p>
              {curationNotes && (
                <div className="mt-2 p-2.5 bg-white/90 border border-amber-200 rounded-xl text-amber-900 font-medium">
                  <span className="text-[11px] font-bold text-amber-800 uppercase tracking-wider block mb-0.5">Catatan Kurasi Terakhir:</span>
                  <p className="whitespace-pre-wrap">{curationNotes}</p>
                </div>
              )}
            </div>
          </div>
          <span className="hidden sm:inline-block px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 font-semibold text-[11px] border border-amber-300/60 shrink-0 self-start sm:self-center">
            Antrean Kurasi
          </span>
        </div>
      )}

      {status === 'revision' && (
        <div className="bg-rose-50 border-b border-rose-200/80 px-6 sm:px-10 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-rose-800 shrink-0">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <p>
                <strong>Perlu Revisi:</strong> Artikel ini memerlukan perbaikan sebelum dapat dipublikasikan. Silakan sesuaikan isi tulisan dan klik <em>&quot;Kirim Ulang untuk Dikurasi&quot;</em> setelah selesai.
              </p>
              {curationNotes && (
                <div className="mt-2 p-2.5 bg-white/90 border border-rose-200 rounded-xl text-rose-900 font-medium">
                  <span className="text-[11px] font-bold text-rose-700 uppercase tracking-wider block mb-0.5">Catatan Instruksi Redaksi:</span>
                  <p className="whitespace-pre-wrap">{curationNotes}</p>
                </div>
              )}
            </div>
          </div>
          <span className="self-start sm:self-center hidden sm:inline-block px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-900 font-semibold text-[11px] border border-rose-300/60 shrink-0">
            Perlu Revisi
          </span>
        </div>
      )}

      {status === 'draft' && curationNotes && (
        <div className="bg-amber-50/60 border-b border-amber-200/60 px-6 sm:px-10 py-2.5 flex items-start justify-between gap-2 text-xs text-amber-900 shrink-0">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p>
                <strong>Catatan Sebelumnya dari Redaksi:</strong> Naskah ini memiliki catatan kurasi tersimpan.
              </p>
              <div className="mt-1.5 p-2 bg-white/80 border border-amber-200/80 rounded-lg text-amber-900 text-[11px]">
                <p className="whitespace-pre-wrap">{curationNotes}</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Editor Body */}
      <div className="flex-1 flex overflow-hidden">
        {/* Main Area */}
        <div className="flex-1 overflow-y-auto px-6 sm:px-10 lg:px-12 py-8 flex flex-col">
          <div className={`w-full mx-auto flex flex-col flex-1 ${!isSeoPanelOpen ? 'max-w-4xl' : 'max-w-3xl'} ${isWriterReadOnlyLive ? 'opacity-90' : ''}`}>
            {isWriterReadOnlyLive && (
              <div className="mb-5 p-3.5 rounded-2xl bg-indigo-50/80 border border-indigo-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-xs text-indigo-900">
                  <Lock className="w-4 h-4 text-indigo-600 shrink-0" />
                  <span>
                    Mode Baca Saja (Versi Live). Ingin memperbaiki atau memperbarui informasi pada artikel ini?
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setEditorMode('revision')}
                  className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-semibold transition cursor-pointer shrink-0 self-start sm:self-auto"
                >
                  {activeRevision ? 'Lanjutkan Draf Pembaruan' : 'Mulai Draf Pembaruan'}
                </button>
              </div>
            )}

            <div className={isWriterReadOnlyLive ? 'pointer-events-none select-text' : ''}>
              <FeaturedImageUploader
                imageUrl={featuredImage}
                altText={featuredImageAlt}
                caption={featuredImageCaption}
                focusKeyword={focusKeyword}
                onImageChange={setFeaturedImage}
                onAltTextChange={setFeaturedImageAlt}
                onCaptionChange={setFeaturedImageCaption}
                onRemoveImage={() => {
                  setFeaturedImage('');
                  setFeaturedImageAlt('');
                  setFeaturedImageCaption('');
                }}
                onImageUploaded={addSessionMediaKey}
              />

              <div className="mb-6">
                <input
                  id="article-title-input"
                  type="text"
                  value={title}
                  disabled={isWriterReadOnlyLive}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Write your title here..."
                  className="w-full text-3xl sm:text-4xl font-extrabold text-slate-900 border-none outline-none placeholder:text-slate-200 bg-transparent focus:ring-0 leading-tight disabled:cursor-not-allowed"
                />

                <div className="flex flex-wrap items-center gap-4 mt-6 border-b border-slate-100 pb-4 text-sm">
                  <select
                    value={categoryId}
                    disabled={isWriterReadOnlyLive}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="font-medium text-slate-500 bg-transparent border-none outline-none focus:ring-0 cursor-pointer hover:text-teal-600 py-1 disabled:cursor-not-allowed"
                  >
                    {categories.filter(c => !c.parentId && (!c.type || c.type === 'article')).map((parentCat) => {
                      const subCats = categories.filter(c => c.parentId === parentCat.id && (!c.type || c.type === 'article'));
                      return (
                        <optgroup key={parentCat.id} label={parentCat.name}>
                          {categoryId == parentCat.id && (
                            <option value={parentCat.id}>
                              {parentCat.name} ⚠️ (Harap Pindah ke Sub-Kategori)
                            </option>
                          )}
                          {subCats.map((subCat) => (
                            <option key={subCat.id} value={subCat.id}>
                              -- {subCat.name}
                            </option>
                          ))}
                        </optgroup>
                      );
                    })}
                  </select>

                  <div className="h-4 w-px bg-slate-200" />

                  <div className="flex items-center gap-1.5 text-xs text-slate-400 font-mono">
                    <span>/{slug || 'slug-artikel'}</span>
                    {!isWriterReadOnlyLive && (
                      <button onClick={handleAutoSlug} className="p-1 hover:text-teal-600 rounded transition-colors cursor-pointer">
                        <RefreshCw className="w-3 h-3" />
                      </button>
                    )}
                  </div>

                  <div className="h-4 w-px bg-slate-200" />

                  <div className="flex items-center gap-1.5 text-xs">
                    <Tag className="w-3.5 h-3.5 text-slate-400" />
                    <input
                      type="text"
                      value={focusKeyword}
                      disabled={isWriterReadOnlyLive}
                      onChange={(e) => setFocusKeyword(e.target.value)}
                      placeholder="Fokus kata kunci..."
                      className="bg-transparent border-none outline-none text-xs text-teal-800 font-medium placeholder:text-slate-300 w-36 focus:ring-0 py-0 disabled:cursor-not-allowed"
                    />
                    {focusKeyword && (
                      <span className="text-[10px] bg-teal-50 text-teal-700 px-1.5 py-0.5 rounded font-bold">
                        {seoAnalysis.keywordCount}x
                      </span>
                    )}
                  </div>

                  <div className="h-4 w-px bg-slate-200" />

                  <button
                    type="button"
                    onClick={() => {
                      setIsSeoPanelOpen(true);
                      setActiveSeoTab('links');
                    }}
                    className={`flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${
                      isSeoPanelOpen && activeSeoTab === 'links'
                        ? 'bg-teal-100 text-teal-800'
                        : 'text-slate-600 hover:text-teal-700 hover:bg-teal-50'
                    }`}
                    title="Buka Pustaka Tautan Internal untuk menyisipkan artikel terkait"
                  >
                    <Link2 className="w-3.5 h-3.5 text-teal-600" />
                    <span>Pustaka Tautan</span>
                    {detectedInternalLinks.length > 0 && (
                      <span className="text-[10px] bg-teal-600 text-white px-1.5 py-0.2 rounded-full font-bold">
                        {detectedInternalLinks.length}
                      </span>
                    )}
                  </button>
                </div>
              </div>

              <div className="flex-1 flex flex-col min-h-[500px] mb-4">
                <div className="flex items-center gap-2 mb-3 px-3.5 py-2.5 bg-sky-50 text-sky-800 rounded-xl text-xs font-semibold border border-sky-100 shadow-sm shadow-sky-100/50">
                  <AlertCircle className="w-4 h-4 text-sky-600 shrink-0" />
                  <span>Tips: Gunakan format WEBP. Batas maksimal ukuran per gambar dalam isi artikel adalah 1MB untuk menjaga halaman tetap cepat dimuat.</span>
                </div>
                {useMemo(() => (
                  <SunEditor
                    key={formSourceKey}
                    getSunEditorInstance={(instance) => {
                      sunEditorRef.current = instance;
                    }}
                    defaultValue={formBaseline.content}
                    onChange={setContent}
                    onImageUploadBefore={handleImageUploadBefore}
                    setOptions={EDITOR_OPTIONS}
                    onClick={() => {
                      try {
                        const sel = sunEditorRef.current?.getSelection();
                        if (sel && sel.toString().trim()) {
                          lastSelectedTextRef.current = sel.toString().trim();
                        }
                      } catch (e) {}
                    }}
                    onKeyUp={() => {
                      try {
                        const sel = sunEditorRef.current?.getSelection();
                        if (sel && sel.toString().trim()) {
                          lastSelectedTextRef.current = sel.toString().trim();
                        }
                      } catch (e) {}
                    }}
                    onMouseUp={() => {
                      try {
                        const sel = sunEditorRef.current?.getSelection();
                        if (sel && sel.toString().trim()) {
                          lastSelectedTextRef.current = sel.toString().trim();
                        }
                      } catch (e) {}
                    }}
                  />
                ), [formSourceKey, handleImageUploadBefore, setContent, EDITOR_OPTIONS, formBaseline.content])}
              </div>
            </div>

            <div className="py-4 border-t border-slate-100 flex items-center justify-between text-[11px] font-bold tracking-widest text-slate-400 uppercase mt-auto">
              <span>Word Count: {seoAnalysis.wordCount} words (~{seoAnalysis.readingTime} min)</span>
              <span>SEO: {seoAnalysis.score} | GEO: {geoAnalysis.score}</span>
            </div>
          </div>
        </div>

        {/* Right Sidebar: Analysis Panel */}
        {isSeoPanelOpen && (
          <aside className={`w-80 lg:w-88 border-l border-slate-100 bg-slate-50/50 p-6 flex flex-col gap-6 overflow-y-auto shrink-0 ${isWriterReadOnlyLive ? 'opacity-80' : ''}`}>
            <AnalysisPanel
              activeSeoTab={activeSeoTab} setActiveSeoTab={setActiveSeoTab}
              seoAnalysis={seoAnalysis} geoAnalysis={geoAnalysis}
              scoreBadge={scoreBadge} geoScoreBadge={geoScoreBadge}
              hasOriginalAngle={hasOriginalAngle} setHasOriginalAngle={setHasOriginalAngle}
              isComprehensive={isComprehensive} setIsComprehensive={setIsComprehensive}
              serpDevice={serpDevice} setSerpDevice={setSerpDevice}
              title={title} metaTitle={metaTitle} setMetaTitle={setMetaTitle}
              metaDescription={metaDescription} setMetaDescription={setMetaDescription}
              content={content} slug={slug} setSlug={setSlug} currentCategory={currentCategory}
              featuredImage={featuredImage} featuredImageAlt={featuredImageAlt} generateSlug={generateSlug}
              categories={categories} tags={tags} categoryId={categoryId} setCategoryId={setCategoryId}
              tagIds={tagIds} setTagIds={setTagIds} onTagsChange={onTagsChange}
              focusKeyword={focusKeyword} isTrendLoading={isTrendLoading} trendStatus={trendStatus}
              lsiKeywords={lsiKeywords} secondaryKeywords={secondaryKeywords} setSecondaryKeywords={setSecondaryKeywords}
              setHasUnsavedChanges={(val) => {
                if (setHasUnsavedChanges && !isWriterReadOnlyLive) setHasUnsavedChanges(val);
              }}
              onInsertLink={handleInsertInternalLink}
              onOpenSop={() => setShowSopModal(true)}
            />
          </aside>
        )}
      </div>

      {/* ==================================================================== */}
      {/* MODAL 1: Catatan Revisi Pre-Publish (Editor -> Writer)               */}
      {/* ==================================================================== */}
      {showRevisionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-lg w-full overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center border border-rose-100">
                  <RotateCcw className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-800">
                    {status === 'revision' ? 'Perbarui Catatan Revisi' : 'Minta Revisi Artikel'}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {status === 'revision'
                      ? 'Perbarui instruksi perbaikan yang harus diselesaikan oleh penulis'
                      : 'Kirimkan catatan instruksi perbaikan kepada penulis'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowRevisionModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3">
              <label className="block text-xs font-semibold text-slate-700">
                Instruksi &amp; Poin Perbaikan <span className="text-rose-500">*</span>
              </label>
              <textarea
                value={revisionNoteInput}
                onChange={(e) => setRevisionNoteInput(e.target.value)}
                placeholder="Tuliskan catatan perbaikan spesifik, contoh: Mohon tambahkan sumber referensi pada sub-topik kedua dan tingkatkan kepadatan kata kunci utama..."
                rows={4}
                className="w-full text-xs p-3 bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-1 focus:ring-rose-500 focus:bg-white text-slate-800 placeholder:text-slate-400 transition-all resize-none"
              />
              <p className="text-[11px] text-slate-400">
                Catatan ini akan langsung ditampilkan kepada penulis di bagian atas editor saat mereka membuka artikel ini.
              </p>
            </div>

            <div className="p-4 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowRevisionModal(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800 bg-white border border-slate-200 rounded-xl hover:bg-slate-100 transition cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={!revisionNoteInput.trim() || isSaving}
                onClick={async () => {
                  setShowRevisionModal(false);
                  await triggerSave('revision', revisionNoteInput.trim());
                }}
                className="px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 active:bg-rose-800 rounded-xl shadow-md shadow-rose-600/20 disabled:opacity-50 transition cursor-pointer flex items-center gap-1.5"
              >
                {savingAction === 'revision' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />}
                <span>{status === 'revision' ? 'Simpan Catatan Revisi' : 'Kirim Permintaan Revisi'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* MODAL 2: Penulis Ajukan Pembaruan Pasca-Terbit (+ Ringkasan)         */}
      {/* ==================================================================== */}
      {showSubmitUpdateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-lg w-full overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-teal-50/60">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-teal-100 text-teal-700 flex items-center justify-center border border-teal-200">
                  <FileCheck className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-800">Ajukan Pembaruan Artikel ke Redaksi</h3>
                  <p className="text-[11px] text-slate-500">Artikel versi saat ini tetap tayang di blog selama proses kurasi</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowSubmitUpdateModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {(seoAnalysis.score < 85 || geoAnalysis.score < 85) && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">Skor Mutu Saat Ini: SEO {seoAnalysis.score}/100 &bull; GEO {geoAnalysis.score}/100</p>
                    <p className="text-[11px] text-amber-800 mt-0.5">
                      Rekomendasi Klub 85+ adalah SEO &ge; 85 dan GEO &ge; 85 agar pembaruan lebih cepat disetujui Editor.
                    </p>
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Ringkasan Perubahan untuk Editor <span className="text-slate-400 font-normal">(Disarankan)</span>
                </label>
                <textarea
                  value={writerSummaryInput}
                  onChange={(e) => setWriterSummaryInput(e.target.value)}
                  placeholder="Contoh: Memperbarui data kurikulum terbaru, memperbaiki typo pada paragraf ke-3, dan menambahkan 2 tautan internal baru..."
                  rows={4}
                  className="w-full text-xs p-3 bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-1 focus:ring-teal-500 focus:bg-white text-slate-800 placeholder:text-slate-400 transition-all resize-none"
                />
                <p className="text-[11px] text-slate-400">
                  Ringkasan singkat membantu Editor meninjau dan menyetujui pembaruan Anda jauh lebih cepat.
                </p>
              </div>
            </div>

            <div className="p-4 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowSubmitUpdateModal(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800 bg-white border border-slate-200 rounded-xl hover:bg-slate-100 transition cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={async () => {
                  setShowSubmitUpdateModal(false);
                  await handleSaveRevision('pending_review', writerSummaryInput.trim() || null);
                }}
                className="px-4 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 active:bg-teal-800 rounded-xl shadow-md shadow-teal-600/20 disabled:opacity-50 transition cursor-pointer flex items-center gap-1.5"
              >
                {savingAction === 'rev_pending_review' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileCheck className="w-3.5 h-3.5" />}
                <span>Kirim Pembaruan untuk Dikurasi</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* MODAL 3: Editor/Admin Minta Pembaruan Artikel Terbit (Tetap Live!)   */}
      {/* ==================================================================== */}
      {showRequestUpdateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-lg w-full overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-indigo-50/60">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center border border-indigo-200">
                  <GitBranch className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-800">
                    {activeRevision ? 'Kembalikan Pembaruan ke Penulis' : 'Minta Pembaruan Artikel ke Penulis'}
                  </h3>
                  <p className="text-[11px] text-indigo-700 font-medium">
                    Zero-Downtime: Artikel publik tetap aktif tayang &amp; aman untuk SEO
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowRequestUpdateModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3">
              <label className="block text-xs font-semibold text-slate-700">
                Instruksi Pembaruan / Revisi untuk Penulis <span className="text-rose-500">*</span>
              </label>
              <textarea
                value={requestUpdateNoteInput}
                onChange={(e) => setRequestUpdateNoteInput(e.target.value)}
                placeholder="Contoh: Mohon perbarui bagian peraturan terbaru 2026, tambahkan contoh RPP, dan lengkapi meta description..."
                rows={4}
                className="w-full text-xs p-3 bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-1 focus:ring-indigo-500 focus:bg-white text-slate-800 placeholder:text-slate-400 transition-all resize-none"
              />
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Artikel akan ditandai <strong>Perlu Pembaruan</strong> pada daftar artikel penulis. Penulis dapat langsung mengedit salinan draf pembaruan lalu mengirimkannya kembali untuk Anda kurasi.
              </p>
            </div>

            <div className="p-4 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowRequestUpdateModal(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800 bg-white border border-slate-200 rounded-xl hover:bg-slate-100 transition cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={requestUpdateNoteInput.trim().length < 5 || isSaving}
                onClick={handleRequestPublishedUpdate}
                className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 rounded-xl shadow-md shadow-indigo-600/20 disabled:opacity-50 transition cursor-pointer flex items-center gap-1.5"
              >
                {savingAction === 'rev_request' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <GitBranch className="w-3.5 h-3.5" />}
                <span>Kirim Tugas Pembaruan</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* MODAL 4: Editor/Admin Tolak Usulan Pembaruan                         */}
      {/* ==================================================================== */}
      {showRejectUpdateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-lg w-full overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center border border-slate-200">
                  <Ban className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-800">Tolak Usulan Pembaruan</h3>
                  <p className="text-[11px] text-slate-500">Usulan pembaruan akan ditutup dan artikel publik tetap tidak berubah</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowRejectUpdateModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3">
              <label className="block text-xs font-semibold text-slate-700">
                Alasan Penolakan <span className="text-slate-400 font-normal">(Opsional, tercatat di riwayat)</span>
              </label>
              <textarea
                value={rejectUpdateNoteInput}
                onChange={(e) => setRejectUpdateNoteInput(e.target.value)}
                placeholder="Contoh: Versi artikel yang sedang tayang sudah akurat dan lebih selaras dengan struktur kata kunci utama..."
                rows={3}
                className="w-full text-xs p-3 bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-1 focus:ring-slate-400 focus:bg-white text-slate-800 placeholder:text-slate-400 transition-all resize-none"
              />
            </div>

            <div className="p-4 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowRejectUpdateModal(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800 bg-white border border-slate-200 rounded-xl hover:bg-slate-100 transition cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={handleRejectRevision}
                className="px-4 py-2 text-xs font-semibold text-white bg-slate-800 hover:bg-slate-900 rounded-xl disabled:opacity-50 transition cursor-pointer flex items-center gap-1.5"
              >
                {savingAction === 'rev_reject' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Ban className="w-3.5 h-3.5" />}
                <span>Tolak &amp; Pertahankan Versi Live</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* MODAL 5: DARURAT Tarik Artikel dari Publikasi (Unpublish ke Revisi)  */}
      {/* ==================================================================== */}
      {showUnpublishModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl shadow-2xl border border-rose-200 max-w-lg w-full overflow-hidden">
            <div className="p-5 border-b border-rose-100 flex items-center justify-between bg-rose-50/80">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center border border-rose-200">
                  <EyeOff className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-rose-950">Tarik Artikel dari Publikasi (Darurat)</h3>
                  <p className="text-[11px] text-rose-700 font-semibold">
                    Artikel akan langsung disembunyikan dari blog publik!
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowUnpublishModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-white transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5">
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 leading-relaxed">
                <strong>Perhatian SEO:</strong> Gunakan opsi ini hanya untuk keadaan darurat (misal kesalahan fakta fatal, pelanggaran hak cipta, atau kebijakan). Untuk pembaruan rutin agar peringkat pencarian tetap aman, gunakan tombol <strong>&quot;Minta Pembaruan&quot;</strong>.
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Alasan Penarikan &amp; Instruksi Revisi Penuh <span className="text-rose-500">*</span>
                </label>
                <textarea
                  value={unpublishReasonInput}
                  onChange={(e) => setUnpublishReasonInput(e.target.value)}
                  placeholder="Jelaskan kesalahan fatal yang harus segera diperbaiki oleh penulis sebelum artikel boleh diterbitkan kembali..."
                  rows={4}
                  className="w-full text-xs p-3 bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-1 focus:ring-rose-500 focus:bg-white text-slate-800 placeholder:text-slate-400 transition-all resize-none"
                />
              </div>
            </div>

            <div className="p-4 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowUnpublishModal(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800 bg-white border border-slate-200 rounded-xl hover:bg-slate-100 transition cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={unpublishReasonInput.trim().length < 5 || isSaving}
                onClick={handleEmergencyUnpublish}
                className="px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 active:bg-rose-800 rounded-xl shadow-md shadow-rose-600/20 disabled:opacity-50 transition cursor-pointer flex items-center gap-1.5"
              >
                {savingAction === 'unpublish_revision' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <EyeOff className="w-3.5 h-3.5" />}
                <span>Tarik dari Publik &amp; Kirim Revisi</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Quality Gate Konfirmasi Pengajuan Pre-Publish jika Skor < 85 */}
      {showQualityGateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-100 max-w-md w-full overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-amber-50/70">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-100 flex items-center justify-center shrink-0 border border-amber-200">
                  <AlertCircle className="w-5 h-5 text-amber-700" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-800">
                    Konfirmasi Pengajuan Kurasi
                  </h3>
                  <p className="text-[11px] text-amber-800 font-semibold">
                    Belum Mencapai Rekomendasi Klub 85+
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowQualityGateModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs text-slate-600">
              <div className="flex gap-2 p-3 bg-slate-50 rounded-xl border border-slate-200">
                <div className="flex-1 text-center border-r border-slate-200 pr-2">
                  <p className="text-[10px] text-slate-400 uppercase font-bold">Skor SEO</p>
                  <p className={`text-base font-extrabold ${seoAnalysis.score >= 85 ? 'text-teal-700' : 'text-amber-600'}`}>
                    {seoAnalysis.score}/100
                  </p>
                </div>
                <div className="flex-1 text-center pl-2">
                  <p className="text-[10px] text-slate-400 uppercase font-bold">Skor GEO</p>
                  <p className={`text-base font-extrabold ${geoAnalysis.score >= 85 ? 'text-teal-700' : 'text-amber-600'}`}>
                    {geoAnalysis.score}/100
                  </p>
                </div>
              </div>

              <p className="leading-relaxed">
                Artikel yang mencapai standar <strong>SEO &ge; 85</strong> dan <strong>GEO &ge; 85</strong> terbukti <strong>2x lebih cepat disetujui Editor</strong> serta memiliki probabilitas tertinggi dikutip langsung oleh Google AI Overviews &amp; Perplexity.
              </p>
              <p className="text-slate-500 leading-relaxed">
                Anda dapat membuka panduan SOP untuk tips cepat menaikkan skor, atau tetap mengajukan draf ini jika menurut Anda materi sudah siap ditinjau.
              </p>
            </div>

            <div className="p-4 bg-slate-50 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowQualityGateModal(false);
                  setShowSopModal(true);
                }}
                className="w-full sm:w-auto px-4 py-2 text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-xl transition cursor-pointer flex items-center justify-center gap-1.5"
              >
                <BookOpen className="w-3.5 h-3.5 text-teal-600" />
                <span>Buka SOP Penulis</span>
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={async () => {
                  setShowQualityGateModal(false);
                  await triggerSave('pending_review');
                }}
                className="w-full sm:w-auto px-4 py-2 text-xs font-semibold text-white bg-slate-800 hover:bg-slate-900 rounded-xl transition cursor-pointer flex items-center justify-center gap-1.5"
              >
                <span>Tetap Ajukan ke Editor</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Dialog Panduan & SOP Penulis Lengkap */}
      <WriterSopModal
        isOpen={showSopModal}
        onClose={() => setShowSopModal(false)}
      />
    </div>
  );
};
