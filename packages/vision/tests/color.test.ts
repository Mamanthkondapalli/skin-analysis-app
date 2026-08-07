import { itaDegrees, rgbToLab, toneClass } from '../src/color';

describe('rgbToLab', () => {
  it('maps white to L≈100, a≈0, b≈0', () => {
    const { L, a, b } = rgbToLab(255, 255, 255);
    expect(L).toBeCloseTo(100, 0);
    expect(Math.abs(a)).toBeLessThan(0.5);
    expect(Math.abs(b)).toBeLessThan(0.5);
  });

  it('maps black to L≈0', () => {
    expect(rgbToLab(0, 0, 0).L).toBeCloseTo(0, 0);
  });

  it('gives pure red a strongly positive a*', () => {
    expect(rgbToLab(255, 0, 0).a).toBeGreaterThan(50);
  });
});

describe('itaDegrees / toneClass', () => {
  it('classifies a light skin sample as light or very_light', () => {
    const { L, b } = rgbToLab(236, 210, 195);
    const cls = toneClass(itaDegrees(L, b));
    expect(['light', 'very_light']).toContain(cls);
  });

  it('classifies a deep skin sample as brown or dark', () => {
    const { L, b } = rgbToLab(96, 65, 52);
    const cls = toneClass(itaDegrees(L, b));
    expect(['brown', 'dark']).toContain(cls);
  });

  it('is monotonic: lighter skin → higher ITA', () => {
    const light = rgbToLab(230, 200, 180);
    const dark = rgbToLab(120, 85, 70);
    expect(itaDegrees(light.L, light.b)).toBeGreaterThan(itaDegrees(dark.L, dark.b));
  });
});
