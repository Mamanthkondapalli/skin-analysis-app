import { detectActives, normalizeToken, parseAndDetect, splitInci } from '../src/inci';

describe('INCI normalisation', () => {
  it('splits a standard comma list', () => {
    expect(splitInci('Aqua, Glycerin, Niacinamide')).toEqual(['aqua', 'glycerin', 'niacinamide']);
  });

  it('strips parenthetical translations', () => {
    expect(normalizeToken('Aqua (Water)')).toBe('aqua');
  });

  it('takes the first segment of slash-separated names', () => {
    expect(normalizeToken('Aqua/Water/Eau')).toBe('aqua');
  });

  it('strips asterisks and percentages', () => {
    expect(normalizeToken('Cetearyl Alcohol*')).toBe('cetearyl alcohol');
    expect(normalizeToken('Niacinamide 5%')).toBe('niacinamide');
  });

  it('strips the Ingredients: label prefix', () => {
    expect(splitInci('Ingredients: Aqua, Glycerin')[0]).toBe('aqua');
  });

  it('detects vitamin C across derivative synonyms', () => {
    expect(detectActives(['sodium ascorbyl phosphate'])).toContain('vitamin_c');
    expect(detectActives(['3-o-ethyl ascorbic acid'])).toContain('vitamin_c');
  });

  it('detects sunscreen filters as the sunscreen active', () => {
    expect(detectActives(['zinc oxide'])).toContain('sunscreen');
    expect(detectActives(['avobenzone'])).toContain('sunscreen');
  });

  it('does not false-positive on unrelated ingredients', () => {
    expect(detectActives(['aqua', 'glycerin', 'phenoxyethanol'])).toEqual([]);
  });

  it('handles a realistic messy retailer list end-to-end', () => {
    const { actives } = parseAndDetect(
      'Ingredients: Aqua/Water/Eau, Glycerin, Niacinamide 4%, Ceramide NP*, Sodium Hyaluronate (Hyaluronic Acid), Phenoxyethanol',
    );
    expect(actives).toEqual(
      expect.arrayContaining(['niacinamide', 'ceramides', 'hyaluronic_acid']),
    );
  });
});
