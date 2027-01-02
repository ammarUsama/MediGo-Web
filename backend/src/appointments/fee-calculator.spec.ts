import { computeAppointmentFee } from './fee-calculator.js';

describe('computeAppointmentFee', () => {
  it('computes 10% platform fee and total', () => {
    expect(computeAppointmentFee(100)).toEqual({
      consultationFee: 100,
      platformFee: 10,
      total: 110,
    });
  });

  it('rounds fractional amounts to two decimal places', () => {
    expect(computeAppointmentFee(33.33)).toEqual({
      consultationFee: 33.33,
      platformFee: 3.33,
      total: 36.66,
    });
  });

  it('throws on negative consultation fee', () => {
    expect(() => computeAppointmentFee(-5)).toThrow('consultationFee cannot be negative');
  });
});
