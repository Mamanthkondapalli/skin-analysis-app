import kbJson from '../data/ingredients.json';

export interface Active {
  id: string;
  name: string;
  concerns: string[];
  concentrationRange: string;
  contraindications: string[];
  toneCautions: string[];
  photosensitising: boolean;
  pmOnly: boolean;
  amOnly?: boolean;
  amPreferred?: boolean;
  irritancy: number;
  evidenceWeight: number;
  introSchedule: string;
  purgeWindowWeeks: [number, number];
  synonyms: string[];
}

export const ACTIVES: Active[] = (kbJson as unknown as { actives: Active[] }).actives;

export const activeById = new Map(ACTIVES.map((a) => [a.id, a]));

export function activesForConcern(concern: string): Active[] {
  return ACTIVES.filter((a) => a.concerns.includes(concern)).sort(
    (a, b) => b.evidenceWeight - a.evidenceWeight,
  );
}
