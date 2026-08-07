/** Design tokens. Dark-first; deliberately not clinical blue. */
export const color = {
  bg: '#0E0D0C',
  surface: '#1A1817',
  surfaceRaised: '#24211F',
  border: '#322E2B',
  borderStrong: '#45403C',
  textPrimary: '#F2EFEA',
  textSecondary: '#A39D96',
  textMuted: '#6E6862',
  accent: '#DE9A6A',
  accentDim: '#8A6244',
};

/** Sequential single-hue severity ramp, low → high. Never traffic-light. */
export const severityRamp = ['#45403C', '#6B5A4A', '#97755A', '#C08F66', '#E0A578'];

export function severityColor(score: number): string {
  const i = Math.min(severityRamp.length - 1, Math.floor((score / 100) * severityRamp.length));
  return severityRamp[i];
}

export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 24, xxl: 32, xxxl: 48 };

export const radius = { control: 8, card: 12, sheet: 20 };

export const type = {
  display: { fontSize: 32, lineHeight: 38, letterSpacing: -0.64, fontWeight: '500' as const },
  title: { fontSize: 24, lineHeight: 30, letterSpacing: -0.24, fontWeight: '500' as const },
  heading: { fontSize: 18, lineHeight: 24, fontWeight: '500' as const },
  body: { fontSize: 16, lineHeight: 24, fontWeight: '400' as const },
  label: { fontSize: 14, lineHeight: 20, fontWeight: '500' as const },
  caption: { fontSize: 13, lineHeight: 18, fontWeight: '400' as const },
};
