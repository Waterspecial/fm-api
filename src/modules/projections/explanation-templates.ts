// The plain sentences used when there's no AI explanation.

export type ExplanationType = 'rating' | 'captain' | 'transfers';

interface Payloads {
  rating: {
    total: number;
    startingXi: number;
    bench: number;
    captaincy: number;
    fixtures: number;
  };
  captain: {
    captain: { name: string; expectedPoints: number };
    viceCaptain: { name: string };
  };
  transfers: {
    suggestions: {
      out: { name: string };
      in: { name: string };
      gain: number;
      worthIt: boolean;
    }[];
  };
}

export function templateFor(type: ExplanationType, payload: object): string {
  if (type === 'rating') {
    const p = payload as Payloads['rating'];
    return `Your team rates ${p.total}/100: starting XI ${p.startingXi}/60, bench ${p.bench}/10, captaincy ${p.captaincy}/15, fixtures ${p.fixtures}/15.`;
  }
  if (type === 'captain') {
    const { captain, viceCaptain } = payload as Payloads['captain'];
    return `${captain.name} has the highest projection in your squad (about ${captain.expectedPoints} points), with ${viceCaptain.name} as vice.`;
  }
  const [best] = (payload as Payloads['transfers']).suggestions;
  if (!best) return 'No single transfer improves your projected points.';
  const verdict = best.worthIt ? '' : " That doesn't cover the points hit.";
  return `${best.in.name} for ${best.out.name} adds about ${best.gain} projected points over the next three gameweeks.${verdict}`;
}
