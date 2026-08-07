import { checkRoutine, RoutineStepInput } from '../src/conflicts';

const step = (
  productId: string,
  actives: string[],
  time: 'am' | 'pm',
  frequency = 7,
): RoutineStepInput => ({ productId, actives, time, frequency });

describe('conflict checker', () => {
  it('flags retinoid + BHA in the same night', () => {
    const v = checkRoutine([
      step('ret', ['retinol'], 'pm'),
      step('bha', ['salicylic_acid'], 'pm'),
    ]);
    expect(v.map((x) => x.code)).toContain('retinoid_bha_same_night');
  });

  it('flags benzoyl peroxide with retinol in one application', () => {
    const v = checkRoutine([
      step('bp', ['benzoyl_peroxide'], 'pm'),
      step('ret', ['retinol'], 'pm'),
    ]);
    expect(v.map((x) => x.code)).toContain('bp_oxidises_retinol');
  });

  it('flags stacked exfoliants', () => {
    const v = checkRoutine([
      step('aha', ['glycolic_acid'], 'pm'),
      step('bha', ['salicylic_acid'], 'pm'),
    ]);
    expect(v.map((x) => x.code)).toContain('stacked_exfoliants');
  });

  it('flags over-exfoliation past 4x/week', () => {
    const v = checkRoutine([step('aha', ['glycolic_acid'], 'pm', 6)]);
    expect(v.map((x) => x.code)).toContain('over_exfoliation');
  });

  it('flags retinoids scheduled in the AM', () => {
    const v = checkRoutine([step('ret', ['retinol'], 'am')]);
    expect(v.map((x) => x.code)).toContain('retinoid_in_am');
  });

  it('requires AM SPF when any photosensitiser is present', () => {
    const v = checkRoutine([step('ret', ['retinol'], 'pm', 2)]);
    expect(v.map((x) => x.code)).toContain('missing_spf_with_photosensitiser');
  });

  it('accepts retinoid PM + SPF AM', () => {
    const v = checkRoutine([
      step('ret', ['retinol'], 'pm', 2),
      step('spf', ['sunscreen'], 'am'),
    ]);
    expect(v).toEqual([]);
  });

  it('caps onboarding at two active products', () => {
    const v = checkRoutine(
      [
        step('ret', ['retinol'], 'pm', 2),
        step('nia', ['niacinamide'], 'am'),
        step('vc', ['vitamin_c'], 'am'),
        step('spf', ['sunscreen'], 'am'),
      ],
      { onboarding: true },
    );
    expect(v.map((x) => x.code)).toContain('too_many_actives_onboarding');
  });

  it('does not count hydrators toward the onboarding active cap', () => {
    const v = checkRoutine(
      [
        step('ha', ['hyaluronic_acid'], 'am'),
        step('cer', ['ceramides'], 'pm'),
        step('nia', ['niacinamide'], 'am'),
        step('aze', ['azelaic_acid'], 'pm'),
        step('spf', ['sunscreen'], 'am'),
      ],
      { onboarding: true },
    );
    expect(v.map((x) => x.code)).not.toContain('too_many_actives_onboarding');
  });
});
