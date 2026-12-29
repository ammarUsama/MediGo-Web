import { rankDoctors } from './recommendation.js';
const doctor = { id: 1, name: 'A', price: 50, waitingMinutes: 10, ratingAvg: 4, ratingCount: 10 };
describe('Doctor recommendation', () => {
  it('excludes doctors over budget or wait limit', () => expect(rankDoctors([doctor], 40, 20)).toEqual([]));
  it('excludes excessive waiting time', () => expect(rankDoctors([doctor], 100, 5)).toEqual([]));
  it('handles zero limits', () => expect(rankDoctors([{ ...doctor, price: 0, waitingMinutes: 0 }], 0, 0)[0].score).toBeGreaterThan(0));
  it('prefers lower price with other factors equal', () => expect(rankDoctors([doctor, { ...doctor, id: 2, price: 20 }], 100, 30)[0].id).toBe(2));
  it('uses deterministic ties and returns at most five', () => expect(rankDoctors(Array.from({length: 7}, (_, i) => ({...doctor, id: 7-i})), 100, 30).map(d => d.id)).toEqual([1,2,3,4,5]));
});
