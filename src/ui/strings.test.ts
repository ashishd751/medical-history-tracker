import { strings } from './strings';

describe('the About credit line (P12)', () => {
  it('is exactly the text the owner asked for, including the emoji heart', () => {
    expect(strings.settings.creditLine).toBe('Made with \u2764\uFE0F by Ashish Deshpande');
  });

  it('gives a screen reader words instead of an emoji name', () => {
    expect(strings.settings.creditLineLabel).toBe('Made with love by Ashish Deshpande');
    expect(strings.settings.creditLineLabel).not.toMatch(/\u2764|\uFE0F/u);
  });
});
