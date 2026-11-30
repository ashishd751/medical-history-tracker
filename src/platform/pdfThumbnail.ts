/**
 * The PDF renderer: pages to JPEGs.
 *
 * `react-native-pdf-thumbnail` (ADR-015) renders with PDFKit on iOS and PdfRenderer on Android,
 * both of which draw the page onto white. That property is what the PNG transparency path in
 * `imageProcessor` relies on as well.
 *
 * Scanning needs **every** page in order, not just the first, and the library's `generateAllPages`
 * renders a 200-page document into memory with no cap and no progress. `renderAllPages` therefore
 * drives `generate(page)` one page at a time: it stops at the cap, reports progress between pages,
 * and detects the end of the document from the library's `INVALID_PAGE` rejection.
 */
export interface PdfPageImage {
  readonly uri: string;
  readonly width: number;
  readonly height: number;
}

export interface RenderPagesOptions {
  /** Defaults to 10: a scanned report longer than that is refused with a friendly message. */
  readonly maxPages?: number;
  /** Called before each page renders, 0-based. */
  readonly onPage?: (page: number) => void;
}

export interface RenderedPages {
  readonly pages: readonly PdfPageImage[];
  /** True when the document has more pages than the cap allowed. */
  readonly truncated: boolean;
}

export interface PdfThumbnailer {
  /** Renders page 1 at no more than `maxLongEdge` pixels on the long side. */
  renderFirstPage(uri: string, maxLongEdge: number): Promise<PdfPageImage>;
  /** Renders pages in document order, up to `maxPages`. */
  renderPages(
    uri: string,
    maxLongEdge: number,
    options?: RenderPagesOptions,
  ): Promise<RenderedPages>;
}

export const DEFAULT_MAX_SCAN_PAGES = 10;

/** The library rejects a page outside the document with this code. */
export const PDF_INVALID_PAGE = 'INVALID_PAGE';

function isInvalidPage(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === PDF_INVALID_PAGE
  );
}

/**
 * The page loop, with the renderer injected so it can be tested without a PDF.
 *
 * A page that fails for any reason other than "past the end" propagates: a half-read document that
 * silently reports fewer pages would pre-fill from a report with a hole in it.
 */
export async function renderAllPages(
  generate: (page: number) => Promise<PdfPageImage>,
  { maxPages = DEFAULT_MAX_SCAN_PAGES, onPage }: RenderPagesOptions = {},
): Promise<RenderedPages> {
  const pages: PdfPageImage[] = [];
  for (let page = 0; page < maxPages; page += 1) {
    onPage?.(page);
    try {
      pages.push(await generate(page));
    } catch (error) {
      if (isInvalidPage(error)) {
        if (page === 0) throw error; // A PDF with no readable page is a failure, not an empty scan.
        return { pages, truncated: false };
      }
      throw error;
    }
  }
  // Reaching the cap means the document may continue; one more page decides it.
  try {
    onPage?.(maxPages);
    await generate(maxPages);
    return { pages, truncated: true };
  } catch (error) {
    if (isInvalidPage(error)) return { pages, truncated: false };
    throw error;
  }
}

export const defaultPdfThumbnailer: PdfThumbnailer = {
  async renderFirstPage(uri: string, maxLongEdge: number): Promise<PdfPageImage> {
    return renderPage(uri, 0, maxLongEdge);
  },

  async renderPages(uri, maxLongEdge, options = {}): Promise<RenderedPages> {
    return renderAllPages((page) => renderPage(uri, page, maxLongEdge), options);
  },
};

async function renderPage(uri: string, page: number, maxLongEdge: number): Promise<PdfPageImage> {
  // Imported lazily so a test that only needs the interface never loads the native module.
  const { default: PdfThumbnail } = await import('react-native-pdf-thumbnail');
  const rendered = await PdfThumbnail.generate(uri, page, {
    quality: 80,
    maxWidth: maxLongEdge,
    maxHeight: maxLongEdge,
  });
  return { uri: rendered.uri, width: rendered.width, height: rendered.height };
}
