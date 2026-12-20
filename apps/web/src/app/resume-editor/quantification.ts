export const metricPrompts = {
  users: { label: "Users supported", question: "How many users did your work directly support?", suffix: "users supported" },
  team: { label: "Team size", question: "How many people were on the team you worked with?", suffix: "people on the team" },
  hours: { label: "Hours saved", question: "How many hours did your work save, based on your measurements?", suffix: "hours saved" },
  percent: { label: "Measured improvement", question: "What percentage improvement did you measure?", suffix: "% measured improvement" },
} as const;
export type Metric = keyof typeof metricPrompts;

export function quantifiedBullet(action: string, figure: string, metric: Metric) {
  const wording = action.trim();
  const number = figure.trim();
  if (!wording || /[\r\n]/u.test(wording) || !/^\d{1,12}(?:\.\d{1,6})?$/u.test(number)) return null;
  const separator = metric === "percent" ? "" : " ";
  const bullet = `${wording} (${number}${separator}${metricPrompts[metric].suffix}).`;
  return bullet.length <= 350 ? bullet : null;
}
