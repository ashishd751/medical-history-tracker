/**
 * @jest-environment node
 */
import { rebuildRowsFromBounds } from './rows';
import type { OcrLine } from './types';

function boxed(text: string, x: number, y: number, width = 0.1, height = 0.02): OcrLine {
  return { text, page: 1, confidence: 0.9, bounds: { x, y, width, height } };
}

describe('rebuildRowsFromBounds', () => {
  it('joins the cells of one visual row in left-to-right order', () => {
    // The engine emitted the value before the label; the boxes say they share a row.
    const rows = rebuildRowsFromBounds([
      boxed('12.3', 0.55, 0.2),
      boxed('Haemoglobin (Hb)', 0.05, 0.2, 0.3),
      boxed('11.0-15.0', 0.7, 0.2, 0.2),
    ]);

    expect(rows?.map((row) => row.text)).toEqual(['Haemoglobin (Hb) 12.3 11.0-15.0']);
  });

  it('keeps different rows apart and in reading order', () => {
    const rows = rebuildRowsFromBounds([
      boxed('4.8', 0.55, 0.3),
      boxed('Red Blood Cell (RBC) Count', 0.05, 0.3, 0.3),
      boxed('12.3', 0.55, 0.2),
      boxed('Haemoglobin (Hb)', 0.05, 0.2, 0.3),
    ]);

    expect(rows?.map((row) => row.text)).toEqual([
      'Haemoglobin (Hb) 12.3',
      'Red Blood Cell (RBC) Count 4.8',
    ]);
  });

  it('leaves a page alone when the engine reported no boxes', () => {
    expect(
      rebuildRowsFromBounds([{ text: 'Haemoglobin 12.3', page: 1, confidence: 0.9, bounds: null }]),
    ).toBeNull();
  });

  it('does not merge two lines that are stacked in one cell', () => {
    const rows = rebuildRowsFromBounds([
      boxed('Mean Corpuscular', 0.05, 0.2, 0.3, 0.02),
      boxed('Haemoglobin (MCH)', 0.05, 0.25, 0.3, 0.02),
      boxed('29.1', 0.55, 0.25),
    ]);

    expect(rows?.map((row) => row.text)).toEqual(['Mean Corpuscular', 'Haemoglobin (MCH) 29.1']);
  });
});
