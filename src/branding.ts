/**
 * Runtime loading of the APEx project branding stylesheet.
 *
 * The branding stylesheet (see https://github.com/ESA-APEx/apex_project_branding)
 * defines `--apex-*` CSS custom properties. The APEx theme consumes those
 * properties, so swapping the stylesheet re-brands the whole UI without a
 * rebuild of the extension.
 *
 * The stylesheet is fetched and injected as an inline `<style>` element rather
 * than a `<link>`: hosts such as raw.githubusercontent.com serve CSS as
 * `text/plain` with `X-Content-Type-Options: nosniff`, which browsers refuse to
 * apply through a `<link rel="stylesheet">`.
 */

/** id of the `<style>` element holding the branding CSS. */
export const BRANDING_STYLE_ID = 'apex-branding-css';

/** localStorage key used to cache the last successfully fetched branding. */
export const BRANDING_CACHE_KEY = 'apex-jupyterlab-theme:branding-cache';

/** Default time to wait for the branding stylesheet before giving up. */
export const DEFAULT_FETCH_TIMEOUT_MS = 5000;

const GITHUB_FILE_PATTERN =
  /^https?:\/\/(?:www\.)?github\.com\/([^/]+)\/([^/]+)\/(?:blob|raw)\/(.+)$/i;

/**
 * Normalise a user/administrator supplied branding URL.
 *
 * - trims whitespace; returns `null` for empty input,
 * - rewrites GitHub "blob"/"raw" page URLs to raw.githubusercontent.com so a
 *   link copied from the GitHub UI works as-is,
 * - resolves relative URLs against `baseUrl`,
 * - only accepts http(s) URLs.
 */
export function normalizeBrandingUrl(
  url: string | null | undefined,
  baseUrl?: string
): string | null {
  const trimmed = (url ?? '').trim();
  if (!trimmed) {
    return null;
  }

  let resolved: URL;
  try {
    resolved = baseUrl ? new URL(trimmed, baseUrl) : new URL(trimmed);
  } catch {
    return null;
  }
  if (resolved.protocol !== 'https:' && resolved.protocol !== 'http:') {
    return null;
  }

  const github = GITHUB_FILE_PATTERN.exec(
    `${resolved.origin}${resolved.pathname}`
  );
  if (github) {
    const [, owner, repo, refAndPath] = github;
    return `https://raw.githubusercontent.com/${owner}/${repo}/${refAndPath}`;
  }
  return resolved.href;
}

/**
 * Pick the effective branding URL.
 *
 * A non-empty user setting wins over the deployment default, so individual
 * users can still preview another branding from the Settings Editor.
 */
export function resolveBrandingUrl(
  userSetting: string | null | undefined,
  deploymentDefault: string | null | undefined
): string {
  const fromUser = (userSetting ?? '').trim();
  if (fromUser) {
    return fromUser;
  }
  return (deploymentDefault ?? '').trim();
}

/** Interpret a PageConfig string option as a boolean. */
export function parseBooleanOption(
  value: string | null | undefined,
  defaultValue: boolean
): boolean {
  const normalised = (value ?? '').trim().toLowerCase();
  if (!normalised) {
    return defaultValue;
  }
  return !['false', '0', 'no', 'off'].includes(normalised);
}

interface ICachedBranding {
  url: string;
  css: string;
}

/**
 * Fetches the branding stylesheet and keeps it applied to the document.
 */
export class BrandingManager {
  constructor(options: BrandingManager.IOptions = {}) {
    this._document = options.document ?? document;
    this._fetch = options.fetch ?? ((input, init) => fetch(input, init));
    this._storage = options.storage ?? safeLocalStorage();
    this._timeout = options.timeoutMs ?? DEFAULT_FETCH_TIMEOUT_MS;
  }

  /** The URL of the branding currently applied, if any. */
  get appliedUrl(): string | null {
    return this._appliedUrl;
  }

  /**
   * Apply the branding stylesheet found at `url`.
   *
   * A cached copy of the same URL is applied synchronously first to avoid a
   * flash of the default palette; the fresh copy replaces it once fetched.
   * When the stylesheet cannot be fetched the cached copy (or the theme
   * defaults) stays in place.
   */
  async apply(url: string | null): Promise<void> {
    const generation = ++this._generation;
    if (!url) {
      this.remove();
      return;
    }

    const cached = this._readCache();
    if (cached && cached.url === url) {
      this._inject(url, cached.css);
    }

    try {
      const css = await this._download(url);
      if (generation !== this._generation) {
        return; // superseded by a newer apply()/remove()
      }
      this._inject(url, css);
      this._writeCache({ url, css });
    } catch (reason) {
      if (generation !== this._generation) {
        return;
      }
      console.warn(
        `[apex-jupyterlab-theme] Could not load branding CSS from ${url}; ` +
          (cached && cached.url === url
            ? 'using the cached copy.'
            : 'using the default APEx palette.'),
        reason
      );
      if (!cached || cached.url !== url) {
        this._removeElement();
      }
    }
  }

  /** Whether a cached copy of the branding at `url` is available. */
  hasCached(url: string | null): boolean {
    return !!url && this._readCache()?.url === url;
  }

  /** Remove the branding stylesheet from the document. */
  remove(): void {
    this._generation++;
    this._removeElement();
  }

  private _removeElement(): void {
    this._document.getElementById(BRANDING_STYLE_ID)?.remove();
    this._appliedUrl = null;
  }

  private async _download(url: string): Promise<string> {
    const controller =
      typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = setTimeout(() => controller?.abort(), this._timeout);
    try {
      const response = await this._fetch(url, {
        cache: 'no-cache',
        credentials: 'omit',
        mode: 'cors',
        signal: controller?.signal
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} ${response.statusText}`);
      }
      return await response.text();
    } finally {
      clearTimeout(timer);
    }
  }

  private _inject(url: string, css: string): void {
    let element = this._document.getElementById(
      BRANDING_STYLE_ID
    ) as HTMLStyleElement | null;
    if (!element) {
      element = this._document.createElement('style');
      element.id = BRANDING_STYLE_ID;
    }
    element.dataset.source = url;
    element.textContent = css;
    // (Re-)append so the branding always comes after the theme stylesheet and
    // wins over its rules regardless of when the theme was (re)loaded.
    // JupyterLab's ThemeManager appends theme `<link>`s to `<body>`, so the
    // branding must go there too: in `<head>` it would precede the theme and
    // lose every rule of equal specificity.
    (this._document.body ?? this._document.head).appendChild(element);
    this._appliedUrl = url;
  }

  private _readCache(): ICachedBranding | null {
    try {
      const raw = this._storage?.getItem(BRANDING_CACHE_KEY);
      if (!raw) {
        return null;
      }
      const parsed = JSON.parse(raw) as ICachedBranding;
      return typeof parsed?.url === 'string' && typeof parsed?.css === 'string'
        ? parsed
        : null;
    } catch {
      return null;
    }
  }

  private _writeCache(value: ICachedBranding): void {
    try {
      this._storage?.setItem(BRANDING_CACHE_KEY, JSON.stringify(value));
    } catch {
      // Storage full or unavailable: caching is only an optimisation.
    }
  }

  private _appliedUrl: string | null = null;
  private _document: Document;
  private _fetch: BrandingManager.FetchFn;
  private _generation = 0;
  private _storage: Pick<Storage, 'getItem' | 'setItem'> | null;
  private _timeout: number;
}

export namespace BrandingManager {
  export type FetchFn = (
    input: string,
    init?: RequestInit
  ) => Promise<Pick<Response, 'ok' | 'status' | 'statusText' | 'text'>>;

  export interface IOptions {
    document?: Document;
    fetch?: FetchFn;
    storage?: Pick<Storage, 'getItem' | 'setItem'> | null;
    timeoutMs?: number;
  }
}

function safeLocalStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}
