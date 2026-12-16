// Client-side preview of the server's SM-2 schedule, used to label the answer buttons.
export function nextInterval(card: { ease: number; interval: number; reps: number }, grade: number): number {
  if (grade < 3) return 0;
  const reps = card.reps + 1;
  if (reps === 1) return grade === 5 ? 3 : 1;
  if (reps === 2) return grade === 5 ? 8 : 6;
  return Math.round(card.interval * card.ease * (grade === 3 ? 0.8 : grade === 5 ? 1.3 : 1));
}
