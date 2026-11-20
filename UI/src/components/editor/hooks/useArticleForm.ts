import { useState, useEffect, useCallback, useRef } from 'react';
import { Article, Category, ArticleStatus } from '../../../types';
import { generateSlug } from '../../../utils/seoAnalyzer';

export interface ArticleFormBaseline {
  title: string;
  slug: string;
  content: string;
  categoryId: string;
  focusKeyword: string;
  secondaryKeywords: string[];
  metaTitle: string;
  metaDescription: string;
  status: ArticleStatus;
  featuredImage?: string;
  featuredImageAlt?: string;
  featuredImageCaption?: string;
  tagIds?: string[];
  geoOriginalAngle?: boolean;
  geoComprehensive?: boolean;
}

interface UseArticleFormProps {
  article: Article;
  baseline?: ArticleFormBaseline;
  sourceKey?: string;
  readOnly?: boolean;
  categories: Category[];
  setHasUnsavedChanges?: (hasChanges: boolean) => void;
}

export const useArticleForm = ({ article, baseline, sourceKey, readOnly = false, categories, setHasUnsavedChanges }: UseArticleFormProps) => {
  const defaultArticleCategoryId = (categories.find(c => c.parentId && (!c.type || c.type === 'article')) || categories.find(c => !c.type || c.type === 'article'))?.id || '';
  const initial = baseline || article;

  const [title, setTitle] = useState(initial.title || '');
  const [slug, setSlug] = useState(initial.slug || '');
  const [content, setContent] = useState(initial.content || '');
  const [categoryId, setCategoryId] = useState(initial.categoryId || defaultArticleCategoryId);
  const [focusKeyword, setFocusKeyword] = useState(initial.focusKeyword || '');
  const [secondaryKeywords, setSecondaryKeywords] = useState<string[]>(initial.secondaryKeywords || []);
  const [newSecondaryKeyword, setNewSecondaryKeyword] = useState('');
  const [metaTitle, setMetaTitle] = useState((initial.metaTitle || initial.title || '').slice(0, 60));
  const [metaDescription, setMetaDescription] = useState((initial.metaDescription || '').slice(0, 160));
  const [status, setStatus] = useState<ArticleStatus>(article.status || 'draft');
  const [featuredImage, setFeaturedImage] = useState(initial.featuredImage || '');
  const [featuredImageAlt, setFeaturedImageAlt] = useState(initial.featuredImageAlt || '');
  const [featuredImageCaption, setFeaturedImageCaption] = useState(initial.featuredImageCaption || '');
  const [tagIds, setTagIds] = useState<string[]>(initial.tagIds || []);

  // GEO Manual States
  const [hasOriginalAngle, setHasOriginalAngle] = useState(initial.geoOriginalAngle || false);
  const [isComprehensive, setIsComprehensive] = useState(initial.geoComprehensive || false);

  const [localHasUnsavedChanges, setLocalHasUnsavedChanges] = useState(false);

  const prevSourceKeyRef = useRef<string | undefined>(sourceKey);

  // Sinkronisasi ulang state form saat berpindah mode (Live <-> Draf Pembaruan) atau artikel dimuat ulang
  useEffect(() => {
    if (sourceKey !== undefined && sourceKey !== prevSourceKeyRef.current) {
      prevSourceKeyRef.current = sourceKey;
      const src = baseline || article;
      setTitle(src.title || '');
      setSlug(src.slug || '');
      setContent(src.content || '');
      setCategoryId(src.categoryId || defaultArticleCategoryId);
      setFocusKeyword(src.focusKeyword || '');
      setSecondaryKeywords(src.secondaryKeywords || []);
      setMetaTitle((src.metaTitle || src.title || '').slice(0, 60));
      setMetaDescription((src.metaDescription || '').slice(0, 160));
      setStatus(article.status || 'draft');
      setFeaturedImage(src.featuredImage || '');
      setFeaturedImageAlt(src.featuredImageAlt || '');
      setFeaturedImageCaption(src.featuredImageCaption || '');
      setTagIds(src.tagIds || []);
      setHasOriginalAngle(src.geoOriginalAngle || false);
      setIsComprehensive(src.geoComprehensive || false);
      setLocalHasUnsavedChanges(false);
      if (setHasUnsavedChanges) setHasUnsavedChanges(false);
    }
  }, [sourceKey, baseline, article, defaultArticleCategoryId, setHasUnsavedChanges]);

  // Keep status synced if parent article.status updates (e.g., emergency unpublish)
  useEffect(() => {
    setStatus(article.status || 'draft');
  }, [article.status]);

  // Keep slug in sync if untouched or user requests
  const handleAutoSlug = useCallback(() => {
    setSlug(generateSlug(title));
  }, [title]);

  // Sync meta title with title if meta title is blank
  useEffect(() => {
    if (!metaTitle && title) {
      setMetaTitle(title.length > 55 ? `${title.slice(0, 55)}...` : title);
    }
  }, [title, metaTitle]);

  // Deteksi perubahan belum disimpan
  useEffect(() => {
    if (readOnly) {
      setLocalHasUnsavedChanges(false);
      if (setHasUnsavedChanges) setHasUnsavedChanges(false);
      return;
    }
    const compareBase = baseline || article;
    const isChanged =
      title !== (compareBase.title || '') ||
      content !== (compareBase.content || '') ||
      slug !== (compareBase.slug || '') ||
      categoryId !== (compareBase.categoryId || defaultArticleCategoryId) ||
      focusKeyword !== (compareBase.focusKeyword || '') ||
      JSON.stringify(secondaryKeywords) !== JSON.stringify(compareBase.secondaryKeywords || []) ||
      metaTitle !== ((compareBase.metaTitle || compareBase.title || '').slice(0, 60)) ||
      metaDescription !== ((compareBase.metaDescription || '').slice(0, 160)) ||
      featuredImage !== (compareBase.featuredImage || '') ||
      featuredImageAlt !== (compareBase.featuredImageAlt || '') ||
      featuredImageCaption !== (compareBase.featuredImageCaption || '') ||
      JSON.stringify(tagIds) !== JSON.stringify(compareBase.tagIds || []) ||
      hasOriginalAngle !== (compareBase.geoOriginalAngle || false) ||
      isComprehensive !== (compareBase.geoComprehensive || false);

    setLocalHasUnsavedChanges(isChanged);
    if (setHasUnsavedChanges) {
      setHasUnsavedChanges(isChanged);
    }
  }, [
    readOnly, title, content, slug, categoryId, focusKeyword, secondaryKeywords,
    metaTitle, metaDescription, featuredImage, featuredImageAlt,
    featuredImageCaption, tagIds, hasOriginalAngle, isComprehensive,
    baseline, article, defaultArticleCategoryId, setHasUnsavedChanges
  ]);

  // Handle Before Unload (Refresh/Tutup Tab)
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (localHasUnsavedChanges) {
        e.preventDefault();
        e.returnValue = ''; // Standard browser behavior
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [localHasUnsavedChanges]);

  return {
    formState: {
      title, slug, content, categoryId, focusKeyword, secondaryKeywords, newSecondaryKeyword,
      metaTitle, metaDescription, status, featuredImage, featuredImageAlt, featuredImageCaption,
      tagIds, hasOriginalAngle, isComprehensive
    },
    setters: {
      setTitle, setSlug, setContent, setCategoryId, setFocusKeyword, setSecondaryKeywords, setNewSecondaryKeyword,
      setMetaTitle, setMetaDescription, setStatus, setFeaturedImage, setFeaturedImageAlt, setFeaturedImageCaption,
      setTagIds, setHasOriginalAngle, setIsComprehensive
    },
    localHasUnsavedChanges,
    handleAutoSlug
  };
};
