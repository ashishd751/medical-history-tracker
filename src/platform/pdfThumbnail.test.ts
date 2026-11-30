/**
 * @jest-environment node
 */
import { DEFAULT_MAX_SCAN_PAGES, type PdfPageImage, renderAllPages } from './pdfThumbnail';

const page = (index: number): PdfPageImage => ({
  uri: `file:///fake/page-${index + 1}.jpg`,
  width: 100,
  height: 140,
});

/** A document of `count` pages that rejects like the library past the end. */
function document(count: number, onCall?: (pageNumber: number) => void) {
  return async (pageNumber: number): Promise<PdfPageImage> => {
    onCall?.(pageNumber);
    if (pageNumber >= count) {
      throw Object.assign(new Error('Page is outside the document'), { code: 'INVALID_PAGE' });
    }
    return page(pageNumber);
  };
}

describe('renderAllPages', () => {
  it('renders every page of a short document and reports it is complete', async () => {
    const result = await renderAllPages(document(3));
    expect(result.pages.map((entry) => entry.uri)).toEqual([
      'file:///fake/page-1.jpg',
      'file:///fake/page-2.jpg',
      'file:///fake/page-3.jpg',
    ]);
    expect(result.truncated).toBe(false);
  });

  it('stops at the cap and says the document is longer', async () => {
    const result = await renderAllPages(document(12), { maxPages: 10 });
    expect(result.pages).toHaveLength(10);
    expect(result.truncated).toBe(true);
    expect(DEFAULT_MAX_SCAN_PAGES).toBe(10);
  });

  it('does not call a document truncated when it ends exactly at the cap', async () => {
    const result = await renderAllPages(document(10), { maxPages: 10 });
    expect(result.pages).toHaveLength(10);
    expect(result.truncated).toBe(false);
  });

  it('reports progress before each page, 0-based', async () => {
    const seen: number[] = [];
    await renderAllPages(document(3), { onPage: (index) => seen.push(index) });
    expect(seen).toEqual([0, 1, 2, 3]);
  });

  it('propagates a real render failure instead of returning a hole in the document', async () => {
    const failing = async (pageNumber: number): Promise<PdfPageImage> => {
      if (pageNumber === 1)
        throw Object.assign(new Error('Out of memory'), { code: 'OUT_OF_MEMORY' });
      return page(pageNumber);
    };
    await expect(renderAllPages(failing)).rejects.toMatchObject({ code: 'OUT_OF_MEMORY' });
  });

  it('treats a PDF whose first page cannot render as a failure, not an empty scan', async () => {
    await expect(renderAllPages(document(0))).rejects.toMatchObject({ code: 'INVALID_PAGE' });
  });
});
