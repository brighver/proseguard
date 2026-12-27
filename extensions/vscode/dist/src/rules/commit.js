const CONVENTIONAL_RE =
  /^([A-Za-z][A-Za-z0-9-]*)(\([^()\r\n]+\))?!?: (.+)$/;

const IMPERATIVE = { added: 'add', adding: 'add', fixed: 'fix', fixing: 'fix', updated: 'update', updating: 'update', removed: 'remove', removing: 'remove', created: 'create', creating: 'create', changed: 'change', changing: 'change', improved: 'improve', improving: 'improve' };

export const commitRules = [
  {
    code: 'COMMIT-01',
    category: 'commit',
    severity: 'error',
    kind: 'commit',
    description: 'Subject line is longer than 72 characters',
  },
  {
    code: 'COMMIT-02',
    category: 'commit',
    severity: 'warn',
    kind: 'commit',
    description: 'Subject does not follow Conventional Commits',
  },
  {
    code: 'COMMIT-03',
    category: 'commit',
    severity: 'warn',
    kind: 'commit',
    description: 'Subject verb is not imperative (e.g. "adding" instead of "add")',
  },
  {
    code: 'COMMIT-04',
    category: 'commit',
    severity: 'info',
    kind: 'commit',
    description: 'Subject ends with a period',
  },
  {
    code: 'COMMIT-05',
    category: 'commit',
    severity: 'warn',
    kind: 'commit',
    description: 'Missing blank line between subject and body',
  },
];

const META = Object.fromEntries(commitRules.map((rule) => [rule.code, rule]));

export function maskCommitMessage(text) {
  let cut = false;
  return text
    .split('\n')
    .map((line) => {
      if (cut) return ' '.repeat(line.length);
      if (/^# -+ >8 -+$/.test(line.trim())) {
        cut = true;
        return ' '.repeat(line.length);
      }
      if (line.trimStart().startsWith('#')) return ' '.repeat(line.length);
      return line;
    })
    .join('\n');
}

function makeFinding(code, { line, column = 1, length = 1, match = '', message, excerpt = '' }) {
  const meta = META[code];
  return {
    code,
    category: meta.category,
    severity: meta.severity,
    line,
    column,
    length,
    match,
    message,
    excerpt,
  };
}

export function checkCommitMessage(maskedLines) {
  const findings = [];
  const subjectIdx = maskedLines.findIndex((line) => line.trim().length > 0);
  if (subjectIdx === -1) return findings;

  const rawLine = maskedLines[subjectIdx];
  const start = rawLine.indexOf(rawLine.trim());
  const subject = rawLine.trim();

  if (subject.length > 72) {
    findings.push(
      makeFinding('COMMIT-01', {
        line: subjectIdx + 1,
        column: start + 1,
        length: subject.length,
        match: subject,
        message: `Subject is ${subject.length} characters; keep it to 72 or fewer.`,
        excerpt: subject,
      }),
    );
  }

  const match = subject.match(CONVENTIONAL_RE);
  if (!match) {
    findings.push(
      makeFinding('COMMIT-02', {
        line: subjectIdx + 1,
        column: start + 1,
        length: subject.length,
        match: subject,
        message: "Subject does not follow Conventional Commits (e.g. 'feat: add CSV export').",
        excerpt: subject,
      }),
    );
  } else {
    const description = match[3];
    const word = description.match(/^[A-Za-z]+/)?.[0] ?? '';
    const imperative = IMPERATIVE[word.toLowerCase()];
    if (imperative && !/^[A-Za-z]+[-\u2010\u2011][\p{L}\p{N}]/u.test(description)) {
      const verbOffset = rawLine.indexOf(description, start) + description.indexOf(word);
      findings.push(
        makeFinding('COMMIT-03', {
          line: subjectIdx + 1,
          column: verbOffset + 1,
          length: word.length,
          match: word,
          message: `Write the subject in the imperative: '${imperative}' instead of '${word}' (e.g. '${match[1]}: ${imperative} ...').`,
          excerpt: subject,
        }),
      );
    }
  }

  if (subject.endsWith('.')) {
    findings.push(
      makeFinding('COMMIT-04', {
        line: subjectIdx + 1,
        column: start + subject.length,
        length: 1,
        match: '.',
        message: 'Drop the trailing period from the subject.',
        excerpt: subject,
      }),
    );
  }

  const nextIdx = maskedLines.findIndex((line, index) => index > subjectIdx && line.trim().length > 0);
  if (nextIdx === subjectIdx + 1) {
    findings.push(
      makeFinding('COMMIT-05', {
        line: subjectIdx + 2,
        column: 1,
        length: 1,
        match: '',
        message: 'Separate the subject and body with a blank line.',
        excerpt: maskedLines[nextIdx].trim(),
      }),
    );
  }

  return findings;
}
