/**
 * Safe URL validation and sanitization utility for UI
 * Prevents DOM XSS and Open Redirects; strictly enforces asisten-guru.id & asisten-guru.my.id without www or wildcards.
 */

const DANGEROUS_PROTOCOL_REGEX = /^\s*(javascript|data|vbscript):/i;

export const getSafeUrl = (url?: string | null, fallback: string = '#'): string => {
  if (!url) return fallback;
  const trimmed = url.trim();
  if (!trimmed) return fallback;

  if (DANGEROUS_PROTOCOL_REGEX.test(trimmed)) {
    return fallback;
  }

  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (
      parsed.protocol === 'http:' ||
      parsed.protocol === 'https:' ||
      parsed.protocol === 'mailto:' ||
      parsed.protocol === 'tel:'
    ) {
      return trimmed;
    }
  } catch {
    if (!trimmed.includes(':')) {
      return trimmed;
    }
  }

  return fallback;
};

export const isSafeRedirectUrl = (url?: string | null): boolean => {
  if (!url) return false;
  const trimmed = url.trim();
  if (DANGEROUS_PROTOCOL_REGEX.test(trimmed)) return false;

  try {
    const parsed = new URL(trimmed);
    const isDev =
      import.meta.env.DEV ||
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1';

    if (isDev && (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')) {
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    }

    if (parsed.protocol !== 'https:') return false;

    const allowedHostnames = new Set([
      'asisten-guru.id',
      'seo.asisten-guru.id',
      'mitra.asisten-guru.id',
      'asisten-guru.my.id',
      'cms.asisten-guru.my.id',
      'mitra.asisten-guru.my.id'
    ]);

    return allowedHostnames.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
};
