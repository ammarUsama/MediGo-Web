export type Candidate = { id: number; name: string; price: number; waitingMinutes: number; ratingAvg: number; ratingCount: number };

export function rankDoctors(rows: Candidate[], budget: number, maxWait: number) {
  return rows.filter(d => d.price != null && d.waitingMinutes != null && d.price <= budget && d.waitingMinutes <= maxWait).map(d => {
    // A prior of 3 stars with five observations reduces the effect of one review.
    const rating = (d.ratingAvg * d.ratingCount + 15) / (d.ratingCount + 5);
    const priceScore = budget === 0 ? 1 : 1 - d.price / budget;
    const waitScore = maxWait === 0 ? 1 : 1 - d.waitingMinutes / maxWait;
    const score = Math.round((rating / 5 * 50 + priceScore * 30 + waitScore * 20) * 100) / 100;
    return { ...d, score };
  }).sort((a, b) => b.score - a.score || a.id - b.id).slice(0, 5);
}
