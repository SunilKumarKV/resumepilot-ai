import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const masterUrl = new URL('../docs/production-feature-audit.md', import.meta.url);
const historyUrl = new URL('../docs/production-feature-audit-history.md', import.meta.url);
const master = readFileSync(masterUrl, 'utf8');
const history = readFileSync(historyUrl, 'utf8').split('\n## Baseline evidence spot-check')[0];
const readRows = (markdown) => markdown.split('\n')
  .filter((line) => /^\| \d+ \|/.test(line))
  .map((line) => line.slice(2, -2).split(' | '));
const countBy = (rows, column) => {
  const counts = new Map();
  for (const row of rows) counts.set(row[column], (counts.get(row[column]) ?? 0) + 1);
  return counts;
};

const currentRows = readRows(master);
const baselineRows = readRows(history);
assert.deepEqual(currentRows.map(([id]) => Number(id)), Array.from({ length: 235 }, (_, index) => index + 1));
assert.deepEqual(currentRows.map((row) => row.slice(0, 3)), baselineRows);
assert.equal([...master.matchAll(/^## \d+\. /gm)].length, 17);
const baselineCounts = countBy(baselineRows, 2);
assert.deepEqual(baselineCounts, new Map([
  ['Implemented in code', 85], ['Partial', 56], ['Missing', 88], ['Environment verification', 6],
]));

const currentCounts = countBy(currentRows, 3);
const statuses = ['Verified', 'Implemented but unverified', 'Partial', 'Missing', 'Blocked'];
assert.equal(currentCounts.size, statuses.length);
for (const status of [...statuses, 'Total']) {
  const row = master.split('\n').find((line) => line.startsWith(`| ${status} | `));
  assert.ok(row, `Missing summary row for ${status}`);
  assert.equal(Number(row.split('|')[2]), status === 'Total' ? currentRows.length : currentCounts.get(status));
}
for (const [id, , , status, evidence] of currentRows) {
  assert.ok(evidence?.trim(), `Missing evidence or follow-up for #${id}`);
  const links = [...evidence.matchAll(/\[[^\]]+\]\(([^)]+)\)/g)];
  if (status === 'Verified') assert.ok(links.length, `Missing evidence link for #${id}`);
  for (const [, target] of links) {
    const url = new URL(target, masterUrl);
    if (url.protocol === 'file:') assert.ok(existsSync(url), `Broken evidence link for #${id}: ${target}`);
  }
}
console.log(`235 unique items across 17 sections. ${statuses.map((status) => `${status}: ${currentCounts.get(status)}`).join(', ')}.`);
