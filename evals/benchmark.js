import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { lintText, lintCommitMessage } from '../src/lint.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const suite = JSON.parse(readFileSync(path.join(here, 'benchmark.json'), 'utf8'));
const challenge = JSON.parse(readFileSync(path.join(here, 'challenge.json'), 'utf8'));

function runCase(item) {
  return item.kind === 'commit' ? lintCommitMessage(item.text) : lintText(item.text, { markdown: item.kind === 'markdown' });
}

const failures = [];
const categories = new Map();
const rows = [];

function bucket(category) {
  if (!categories.has(category)) {
    categories.set(category, { bad: 0, badPassed: 0, good: 0, goodPassed: 0 });
  }
  return categories.get(category);
}

for (const item of suite.bad) {
  const findings = runCase(item);
  const codes = new Set(findings.map((finding) => finding.code));
  const missing = item.expect.filter((code) => !codes.has(code));
  const pass = missing.length === 0;
  const entry = bucket(item.category);
  entry.bad += 1;
  if (pass) entry.badPassed += 1;
  else failures.push(`bad ${item.id}: expected ${item.expect.join(', ')}; missing ${missing.join(', ')}`);
  rows.push({ id: item.id, category: item.category, kind: item.kind, pass, expected: item.expect, got: [...codes] });
}

for (const item of suite.good) {
  const findings = runCase(item);
  const codes = [...new Set(findings.map((finding) => finding.code))];
  const pass = findings.length === 0;
  const entry = bucket(item.category);
  entry.good += 1;
  if (pass) entry.goodPassed += 1;
  else failures.push(`good ${item.id}: unexpected ${codes.join(', ')}`);
  rows.push({ id: item.id, category: item.category, kind: item.kind, pass, expected: [], got: codes });
}

const badTotal = suite.bad.length;
const goodTotal = suite.good.length;
const badPassed = rows.filter((row) => row.expected.length > 0 && row.pass).length;
const goodPassed = rows.filter((row) => row.expected.length === 0 && row.pass).length;
const percent = (part, total) => (total === 0 ? '0%' : `${Math.round((part / total) * 100)}%`);
const challengeFailures = [];
const knownFalsePositives = [];
for (const item of challenge.cases) {
  const codes = [...new Set(runCase(item).map((finding) => finding.code))];
  const missing = item.expect.filter((code) => !codes.includes(code));
  const known = item.knownFalsePositives ?? [];
  const unexpected = codes.filter((code) => !item.expect.includes(code) && !known.includes(code));
  if (missing.length || unexpected.length) challengeFailures.push(`${item.id}: missing [${missing}], unexpected [${unexpected}]`);
  const observed = codes.filter((code) => known.includes(code));
  if (observed.length) knownFalsePositives.push({ id: item.id, codes: observed });
}
failures.push(...challengeFailures.map((failure) => `challenge ${failure}`));

if (process.argv.includes('--json')) {
  console.log(
    JSON.stringify(
      {
        version: suite.version,
        bad: { total: badTotal, detected: badPassed, rate: percent(badPassed, badTotal) },
        good: { total: goodTotal, clean: goodPassed, rate: percent(goodPassed, goodTotal) },
        categories: Object.fromEntries(categories),
        challenge: { total: challenge.cases.length, failures: challengeFailures, knownFalsePositives },
        failures,
      },
      null,
      2,
    ),
  );
} else {
  console.log(`proseguard benchmark v${suite.version}`);
  console.log(`Samples: ${badTotal} bad, ${goodTotal} good\n`);
  console.log('Category  Bad detected   Good clean');
  console.log('--------  -------------  ----------');
  for (const [category, entry] of categories) {
    console.log(
      `${category.padEnd(8)}  ${`${entry.badPassed}/${entry.bad}`.padEnd(13)}  ${`${entry.goodPassed}/${entry.good}`}`,
    );
  }
  console.log('--------  -------------  ----------');
  console.log(
    `${'overall'.padEnd(8)}  ${`${badPassed}/${badTotal} (${percent(badPassed, badTotal)})`.padEnd(13)}  ${`${goodPassed}/${goodTotal} (${percent(goodPassed, goodTotal)})`}`,
  );
  console.log('');
  console.log(`Challenge: ${challenge.cases.length} cases, ${challengeFailures.length} unexpected result(s), ${knownFalsePositives.length} known false-positive case(s).`);
  for (const finding of knownFalsePositives) console.log(`  known false positive ${finding.id}: ${finding.codes.join(', ')}`);
  if (failures.length === 0) {
    console.log('Failures: none');
  } else {
    console.log(`Failures (${failures.length}):`);
    for (const failure of failures) console.log(`  - ${failure}`);
  }
}

process.exitCode = failures.length === 0 ? 0 : 1;
