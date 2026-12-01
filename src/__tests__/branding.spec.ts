import {
  BRANDING_CACHE_KEY,
  BRANDING_STYLE_ID,
  BrandingManager,
  normalizeBrandingUrl,
  parseBooleanOption,
  resolveBrandingUrl
} from '../branding';

describe('normalizeBrandingUrl', () => {
  it('rewrites GitHub blob URLs to raw.githubusercontent.com', () => {
    expect(
      normalizeBrandingUrl(
        'https://github.com/ESA-APEx/apex_project_branding/blob/main/demo.css'
      )
    ).toBe(
      'https://raw.githubusercontent.com/ESA-APEx/apex_project_branding/main/demo.css'
    );
  });

  it('rewrites GitHub raw URLs and drops query strings', () => {
    expect(
      normalizeBrandingUrl(
        'https://github.com/ESA-APEx/apex_project_branding/raw/v1/css/demo.css?plain=1'
      )
    ).toBe(
      'https://raw.githubusercontent.com/ESA-APEx/apex_project_branding/v1/css/demo.css'
    );
  });

  it('keeps other http(s) URLs', () => {
    expect(normalizeBrandingUrl(' https://example.org/a.css?v=2 ')).toBe(
      'https://example.org/a.css?v=2'
    );
  });

  it('resolves relative URLs against the base URL', () => {
    expect(
      normalizeBrandingUrl('files/branding.css', 'https://hub.example/user/x/lab')
    ).toBe('https://hub.example/user/x/files/branding.css');
  });

  it('rejects empty, invalid and non-http URLs', () => {
    expect(normalizeBrandingUrl('')).toBeNull();
    expect(normalizeBrandingUrl(undefined)).toBeNull();
    expect(normalizeBrandingUrl('not a url')).toBeNull();
    expect(normalizeBrandingUrl('javascript:alert(1)')).toBeNull();
    expect(normalizeBrandingUrl('data:text/css,body{}')).toBeNull();
  });
});

describe('resolveBrandingUrl', () => {
  it('prefers a non-empty user setting', () => {
    expect(resolveBrandingUrl('https://u/a.css', 'https://d/b.css')).toBe(
      'https://u/a.css'
    );
  });
  it('falls back to the deployment default', () => {
    expect(resolveBrandingUrl('  ', 'https://d/b.css')).toBe('https://d/b.css');
    expect(resolveBrandingUrl(undefined, '')).toBe('');
  });
});

describe('parseBooleanOption', () => {
  it('parses common spellings', () => {
    expect(parseBooleanOption('', true)).toBe(true);
    expect(parseBooleanOption(undefined, false)).toBe(false);
    expect(parseBooleanOption('false', true)).toBe(false);
    expect(parseBooleanOption('0', true)).toBe(false);
    expect(parseBooleanOption('True', false)).toBe(true);
  });
});

/** Minimal DOM stand-in so the tests run in the node environment. */
function fakeDocument() {
  const elements = new Map<string, any>();
  const head = {
    children: [] as any[],
    appendChild(el: any) {
      this.children = this.children.filter((c: any) => c !== el);
      this.children.push(el);
      elements.set(el.id, el);
      el.remove = () => {
        head.children = head.children.filter((c: any) => c !== el);
        elements.delete(el.id);
      };
    }
  };
  return {
    head,
    body: head,
    getElementById: (id: string) => elements.get(id) ?? null,
    createElement: () => ({ id: '', dataset: {}, textContent: '' })
  } as any;
}

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v)
  };
}

const ok = (css: string) =>
  Promise.resolve({ ok: true, status: 200, statusText: 'OK', text: () => Promise.resolve(css) });

describe('BrandingManager', () => {
  it('injects the fetched CSS and caches it', async () => {
    const doc = fakeDocument();
    const storage = memoryStorage();
    const manager = new BrandingManager({
      document: doc,
      storage,
      fetch: () => ok(':root{--apex-primary-background-color:red}')
    });
    await manager.apply('https://x/a.css');
    const el = doc.getElementById(BRANDING_STYLE_ID);
    expect(el.textContent).toContain('red');
    expect(manager.appliedUrl).toBe('https://x/a.css');
    expect(JSON.parse(storage.getItem(BRANDING_CACHE_KEY)!).url).toBe(
      'https://x/a.css'
    );
  });

  it('keeps the cached copy when the fetch fails', async () => {
    const doc = fakeDocument();
    const storage = memoryStorage();
    storage.setItem(
      BRANDING_CACHE_KEY,
      JSON.stringify({ url: 'https://x/a.css', css: 'cached' })
    );
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const manager = new BrandingManager({
      document: doc,
      storage,
      fetch: () => Promise.reject(new Error('offline'))
    });
    await manager.apply('https://x/a.css');
    expect(doc.getElementById(BRANDING_STYLE_ID).textContent).toBe('cached');
    warn.mockRestore();
  });

  it('falls back to the defaults when nothing can be loaded', async () => {
    const doc = fakeDocument();
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const manager = new BrandingManager({
      document: doc,
      storage: memoryStorage(),
      fetch: () =>
        Promise.resolve({ ok: false, status: 404, statusText: 'Not Found', text: () => Promise.resolve('') })
    });
    await manager.apply('https://x/missing.css');
    expect(doc.getElementById(BRANDING_STYLE_ID)).toBeNull();
    expect(manager.appliedUrl).toBeNull();
    warn.mockRestore();
  });

  it('removes the branding and ignores late responses', async () => {
    const doc = fakeDocument();
    let resolveFetch: (v: any) => void = () => {};
    const manager = new BrandingManager({
      document: doc,
      storage: memoryStorage(),
      fetch: () => new Promise(r => (resolveFetch = r))
    });
    const pending = manager.apply('https://x/a.css');
    manager.remove();
    resolveFetch({ ok: true, status: 200, statusText: 'OK', text: () => Promise.resolve('late') });
    await pending;
    expect(doc.getElementById(BRANDING_STYLE_ID)).toBeNull();
  });
});
