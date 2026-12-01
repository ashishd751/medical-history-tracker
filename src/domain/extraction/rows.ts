import type { OcrLine } from './types';

/**
 * Rebuilds a page's visual rows from the boxes the engine reported (ADR-063).
 * ML Kit returns a dense printed table in a reading order that interleaves columns: a test name,
 * then a value from another column, then the next name. Nothing in the text says which number
 * belongs to which test. The boxes do: every cell sits on a visual row, so grouping lines whose
 * vertical centres coincide and sorting them left to right reconstructs `name value range unit` on
 * one line, which the ordinary parser can read.
 *
 * Used only as a fallback, and only when every line on a page has bounds; it returns null when a
 * line has none, so the caller keeps the engine's own order. Clustering is by the vertical centre
 * with a tolerance of half a typical line height, so two lines of one cell do not collapse.
 */
export function rebuildRowsFromBounds(lines: readonly OcrLine[]): OcrLine[] | null {
  const byPage = new Map<number, OcrLine[]>();
  for (const line of lines) {
    if (!line.bounds) return null;
    const page = byPage.get(line.page) ?? [];
    page.push(line);
    byPage.set(line.page, page);
  }

  const rows: OcrLine[] = [];
  for (const page of [...byPage.keys()].sort((a, b) => a - b)) {
    const pageLines = byPage.get(page) ?? [];
    if (pageLines.length === 0) continue;

    const heights = pageLines
      .map((line) => line.bounds?.height ?? 0)
      .filter((height) => height > 0);
    const typicalHeight =
      heights.length > 0 ? heights.reduce((sum, height) => sum + height, 0) / heights.length : 0.02;
    const tolerance = Math.max(typicalHeight * 0.5, 0.004);

    const sorted = [...pageLines].sort((a, b) => {
      const ay = (a.bounds?.y ?? 0) + (a.bounds?.height ?? 0) / 2;
      const by = (b.bounds?.y ?? 0) + (b.bounds?.height ?? 0) / 2;
      return ay - by || (a.bounds?.x ?? 0) - (b.bounds?.x ?? 0);
    });

    let cluster: OcrLine[] = [];
    let clusterCentre: number | null = null;
    const flush = () => {
      if (cluster.length === 0) return;
      const ordered = [...cluster].sort((a, b) => (a.bounds?.x ?? 0) - (b.bounds?.x ?? 0));
      const boxes = ordered.map((line) => line.bounds).filter((box) => box !== null);
      const left = Math.min(...boxes.map((box) => box.x));
      const right = Math.max(...boxes.map((box) => box.x + box.width));
      const top = Math.min(...boxes.map((box) => box.y));
      const bottom = Math.max(...boxes.map((box) => box.y + box.height));
      const confidences = ordered
        .map((line) => line.confidence)
        .filter((value): value is number => value !== null);
      rows.push({
        text: ordered
          .map((line) => line.text.trim())
          .filter((text) => text.length > 0)
          .join(' '),
        page,
        confidence: confidences.length > 0 ? Math.min(...confidences) : null,
        bounds: { x: left, y: top, width: right - left, height: bottom - top },
      });
      cluster = [];
      clusterCentre = null;
    };

    for (const line of sorted) {
      const centre = (line.bounds?.y ?? 0) + (line.bounds?.height ?? 0) / 2;
      if (clusterCentre === null || Math.abs(centre - clusterCentre) <= tolerance) {
        cluster.push(line);
        clusterCentre = clusterCentre === null ? centre : (clusterCentre + centre) / 2;
      } else {
        flush();
        cluster.push(line);
        clusterCentre = centre;
      }
    }
    flush();
  }

  return rows;
}
