export const PLATFORM_FEE_RATE = 0.1; // 10%

export interface FeeBreakdown {
  consultationFee: number;
  platformFee: number;
  total: number;
}

export function computeAppointmentFee(consultationFee: number): FeeBreakdown {
  if (!Number.isFinite(consultationFee) || consultationFee < 0) {
    throw new Error('consultationFee cannot be negative');
  }
  const roundedBase = round2(consultationFee);
  const platformFee = round2(roundedBase * PLATFORM_FEE_RATE);
  const total = round2(roundedBase + platformFee);
  return { consultationFee: roundedBase, platformFee, total };
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}
