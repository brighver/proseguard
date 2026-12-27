const ANSI = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  cyan: '\x1b[36m',
  green: '\x1b[32m',
};

const SEVERITY_STYLE = {
  error: ANSI.red,
  warn: ANSI.yellow,
  info: ANSI.cyan,
};

function paint(text, codes, color) {
  if (!color) return text;
  return `${codes}${text}${ANSI.reset}`;
}

function truncate(text, max) {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

export function buildSummary(results) {
  const summary = { files: results.length, errors: 0, warnings: 0, infos: 0, total: 0 };
  for (const { findings } of results) {
    for (const finding of findings) {
      if (finding.severity === 'error') summary.errors += 1;
      else if (finding.severity === 'warn') summary.warnings += 1;
      else summary.infos += 1;
      summary.total += 1;
    }
  }
  return summary;
}

export function toJson(results) {
  return { results, summary: buildSummary(results) };
}

export function formatPretty(results, { color = false } = {}) {
  const lines = [];
  for (const { file, findings, fixed } of results) {
    const label = fixed ? `${file} (fixed ${fixed})` : file;
    if (findings.length === 0) {
      lines.push(`${paint('ok', ANSI.green, color)} ${paint(label, ANSI.bold, color)}`);
      continue;
    }
    lines.push(paint(label, ANSI.bold, color));
    for (const finding of findings) {
      const severity = paint(
        finding.severity.padEnd(5),
        SEVERITY_STYLE[finding.severity] ?? '',
        color,
      );
      lines.push(
        `  ${String(finding.line).padStart(3)}:${String(finding.column).padEnd(3)} ${severity}  ${paint(
          finding.code.padEnd(9),
          ANSI.bold,
          color,
        )} ${finding.message}`,
      );
      if (finding.excerpt) {
        lines.push(paint(`      > ${truncate(finding.excerpt, 100)}`, ANSI.dim, color));
      }
    }
    lines.push('');
  }

  const summary = buildSummary(results);
  if (summary.total === 0) {
    lines.push(paint(`No findings in ${summary.files} file${summary.files === 1 ? '' : 's'}.`, ANSI.green, color));
  } else {
    lines.push(
      paint(
        `${summary.files} file${summary.files === 1 ? '' : 's'} checked: ${summary.errors} error${
          summary.errors === 1 ? '' : 's'
        }, ${summary.warnings} warning${summary.warnings === 1 ? '' : 's'}, ${summary.infos} info.`,
        ANSI.bold,
        color,
      ),
    );
  }
  return lines.join('\n');
}
