// The day's cap on AI use, in neurons. The day is the UTC date, the same key the shared counter uses
// (it starts at 08:00 Taiwan time).
//
// Normal days stay at 9,000, under the 10,000 a day that Workers AI includes. During the judging periods the cap is
// 30,000: the neurons above 10,000 are billed at US$0.011 per 1,000, so a day at the cap costs at most about US$0.22.
// The cap is enforced in the server (guard in worker.js), not in the page.
export const NORMAL_CAP = 9000;
export const JUDGING_CAP = 30000;
// UTC dates, inclusive. SLAY HACKS 2026 judging is 12/8 to 12/14 in its description and 12/26 to 12/31 on its
// schedule page; Arbiter Hacks V1 judging is 12/21 to 12/30. Eighteen days at most, about US$4 in all.
export const JUDGING_WINDOWS = [
  ['2026-12-08', '2026-12-14'],
  ['2026-12-21', '2026-12-31'],
];

export function dailyCap(now = new Date()) {
  const day = now.toISOString().slice(0, 10);
  return JUDGING_WINDOWS.some(([from, to]) => day >= from && day <= to) ? JUDGING_CAP : NORMAL_CAP;
}
