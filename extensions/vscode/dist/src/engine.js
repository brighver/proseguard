import { checkCommitMessage, maskCommitMessage } from './rules/commit.js';

const IGNORE_RE = /proseguard-ignore\s+([A-Z]+-\d+)\s+--\s+(.+?)(?=\s*(?:-->|\bproseguard-ignore\b|$))/gi;

export function compileRules(defs) {
  return defs.map((rule) => ({
    ...rule,
    kind: 'pattern',
    map: rule.map
      ? Object.fromEntries(Object.entries(rule.map).map(([key, value]) => [key.toLowerCase(), value]))
      : null,
    regex: new RegExp(rule.pattern, rule.flags ?? 'iu'),
  }));
}

function isIgnored(lines, lineIndex, code) {
  for (const index of [lineIndex, lineIndex - 1]) {
    if (index < 0 || index >= lines.length) continue;
    const directives = lines[index].replace(/-->/g, '');
    for (const match of directives.matchAll(IGNORE_RE)) {
      if (match[1].toUpperCase() === code.toUpperCase() && match[2].trim()) return true;
    }
  }
  return false;
}

export function maskMarkdown(text) {
  let fence = null;
  return text
    .split('\n')
    .map((line) => {
      const marker = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
      if (fence) {
        if (marker && marker[1][0] === fence[0] && marker[1].length >= fence.length && !marker[2].trim()) fence = null;
        return ' '.repeat(line.length);
      }
      if (marker) {
        fence = marker[1];
        return ' '.repeat(line.length);
      }
      return line.replace(/(`+)(.+?)\1/g, (span) => ' '.repeat(span.length));
    })
    .join('\n');
}

// Preserve offsets while leaving explicit quotations untouched by lint and fix.
function maskQuotations(text) {
  const quoted = /"(?:\\.|[^"\\\n])*"|“[^”\n]*”|(?<![\p{L}\p{N}_])'(?:\\.|[^'\\\n]|(?<=[\p{L}\p{N}])'(?=[\p{L}\p{N}]))*'(?![\p{L}\p{N}_])|‘(?:[^’\n]|(?<=[\p{L}\p{N}])’(?=[\p{L}\p{N}]))*’/gu;
  return text.replace(quoted, (span) => ' '.repeat(span.length));
}

function maskDestinations(text, markdown) {
  let masked = text;
  if (markdown) {
    masked = masked.replace(/(\]\()(<[^>\n]*>|[^\s)\n]+)/g, (_match, prefix, destination) =>
      prefix + ' '.repeat(destination.length),
    );
  }
  return masked.replace(/(?<![\p{L}\p{N}_])(?:https?:\/\/|www\.)[^\s<>"'“”‘’]+/giu,
    (url) => ' '.repeat(url.length));
}

function hasUnicodeWordNeighbor(line, start, length) {
  const isWord = (character) => character !== undefined && /[\p{L}\p{M}\p{N}\p{Pc}]/u.test(character);
  const beforeIndex = (index) => {
    if (index === 0) return undefined;
    const unit = line.charCodeAt(index - 1);
    const offset = unit >= 0xdc00 && unit <= 0xdfff && index >= 2 ? index - 2 : index - 1;
    return String.fromCodePoint(line.codePointAt(offset));
  };
  const first = String.fromCodePoint(line.codePointAt(start));
  const end = start + length;
  const last = beforeIndex(end);
  const before = beforeIndex(start);
  const after = end < line.length ? String.fromCodePoint(line.codePointAt(end)) : undefined;
  return (isWord(first) && isWord(before)) || (isWord(last) && isWord(after));
}

function isReportedSpelling(line, start, rule) {
  if (rule.category !== 'spell') return false;
  const before = line.slice(0, start);
  return /\b(?:typed|entered|wrote|spelled|misspelled)\s+(?:(?:the\s+)?(?:word|term|text|phrase)\s+)?$/iu.test(before);
}

function compareFindings(a, b) {
  return a.line - b.line || a.column - b.column || a.code.localeCompare(b.code);
}

function lintMasked(text, masked, rules, dictionary = []) {
  const rawLines = text.split('\n');
  const lines = masked.split('\n');
  const findings = [];

  for (const rule of rules) {
    const flags = rule.regex.flags.includes('g') ? rule.regex.flags : `${rule.regex.flags}g`;
    const regex = new RegExp(rule.regex.source, flags);
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index];
      if (!line.trim()) continue;
      regex.lastIndex = 0;
      let match;
      while ((match = regex.exec(line)) !== null) {
        if (match[0].length === 0) {
          regex.lastIndex += 1;
          continue;
        }
        if (isIgnored(rawLines, index, rule.code)) continue;
        if (isReportedSpelling(line, match.index, rule)) continue;
        if (rule.category === 'spell' && dictionary.includes(match[0].toLocaleLowerCase())) continue;
        if (hasUnicodeWordNeighbor(line, match.index, match[0].length)) continue;
        const raw = rawLines[index];
        const textMatch = raw.slice(match.index, match.index + match[0].length);
        const replacement = rule.map ? rule.map[textMatch.toLowerCase()] ?? null : null;
        const message = rule.message
          .replaceAll('{match}', textMatch)
          .replaceAll('{replacement}', replacement ?? '');
        const finding = {
          code: rule.code,
          category: rule.category,
          severity: rule.severity,
          line: index + 1,
          column: match.index + 1,
          length: match[0].length,
          match: textMatch,
          message,
          excerpt: raw.trim().slice(0, 120),
        };
        if (replacement) finding.replacement = replacement;
        findings.push(finding);
      }
    }
  }
  return findings;
}

function configureFindings(findings, settings = {}) {
  return findings.filter((finding) => settings[finding.code] !== 'off').map((finding) =>
    settings[finding.code] ? { ...finding, severity: settings[finding.code] } : finding,
  );
}

export function lintText(text, rules, { markdown = false, ruleSettings = {}, dictionary = [] } = {}) {
  const masked = maskQuotations(maskDestinations(markdown ? maskMarkdown(text) : text, markdown));
  return configureFindings(lintMasked(text, masked, rules, dictionary), ruleSettings).sort(compareFindings);
}

export function lintCommitMessage(text, rules, { ruleSettings = {}, dictionary = [] } = {}) {
  const commitMasked = maskCommitMessage(text);
  const findings = lintMasked(text, maskQuotations(maskDestinations(commitMasked, false)), rules, dictionary);
  const lines = text.split('\n');
  findings.push(...checkCommitMessage(commitMasked.split('\n')).filter((finding) => !isIgnored(lines, finding.line - 1, finding.code)));
  return configureFindings(findings, ruleSettings).sort(compareFindings);
}

function matchCase(original, replacement) {
  if (original.length > 1 && original === original.toUpperCase() && /[A-Z]/.test(original)) {
    return replacement.toUpperCase();
  }
  if (/^[A-Z]/.test(original)) {
    return replacement.charAt(0).toUpperCase() + replacement.slice(1);
  }
  return replacement;
}

export function fixText(text, rules, { markdown = false, commit = false, ruleSettings = {}, dictionary = [] } = {}) {
  let current = text;
  let fixed = 0;

  for (let pass = 0; pass < 5; pass += 1) {
    const findings = (commit ? lintCommitMessage(current, rules, { ruleSettings, dictionary }) : lintText(current, rules, { markdown, ruleSettings, dictionary }))
      .filter((finding) => finding.replacement);
    if (findings.length === 0) break;

    const lines = current.split('\n');
    const byLine = new Map();
    for (const finding of findings) {
      const lineIndex = finding.line - 1;
      if (!byLine.has(lineIndex)) byLine.set(lineIndex, []);
      byLine.get(lineIndex).push(finding);
    }

    let passFixed = 0;
    for (const [lineIndex, lineFindings] of byLine) {
      lineFindings.sort((a, b) => b.column - a.column);
      let line = lines[lineIndex];
      let rightmostStart = Number.POSITIVE_INFINITY;
      for (const finding of lineFindings) {
        const start = finding.column - 1;
        const end = start + finding.length;
        if (end > rightmostStart) continue;
        const original = line.slice(start, end);
        line = line.slice(0, start) + matchCase(original, finding.replacement) + line.slice(end);
        rightmostStart = start;
        passFixed += 1;
      }
      lines[lineIndex] = line;
    }

    if (passFixed === 0) break;
    current = lines.join('\n');
    fixed += passFixed;
  }

  return { text: current, fixed };
}
