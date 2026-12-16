// SM-2 spaced repetition (the algorithm behind Anki), with four answer buttons.
// grade: 0 = again, 3 = hard, 4 = good, 5 = easy

const DAY = 86400000;

export function review(card, grade, now = Date.now()) {
  let { ease = 2.5, interval = 0, reps = 0, lapses = 0 } = card;
  if (grade < 3) {
    reps = 0;
    lapses += 1;
    interval = 0; // see it again in this session
  } else {
    reps += 1;
    if (reps === 1) interval = grade === 5 ? 3 : 1;
    else if (reps === 2) interval = grade === 5 ? 8 : 6;
    else interval = Math.round(interval * ease * (grade === 3 ? 0.8 : grade === 5 ? 1.3 : 1));
  }
  ease = Math.max(1.3, ease + (0.1 - (5 - grade) * (0.08 + (5 - grade) * 0.02)));
  const due = interval === 0 ? now + 60_000 : now + interval * DAY;
  return { ease: Math.round(ease * 100) / 100, interval, reps, lapses, due: new Date(due) };
}
