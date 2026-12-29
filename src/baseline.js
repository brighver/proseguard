import { readFileSync, writeFileSync } from 'node:fs';

export function findingKey(file, finding) {
  return [file, finding.code, finding.line, finding.column, finding.length, finding.match].join('|');
}

export function loadBaseline(filename) {
  let value;
  try { value = JSON.parse(readFileSync(filename, 'utf8')); }
  catch (error) { throw new Error(`cannot read baseline ${filename}: ${error.message}`); }
  if (!value || value.version !== 1 || !Array.isArray(value.findings)) throw new Error(`${filename}: baseline must have version 1 and a findings array`);
  return new Set(value.findings.map((item) => findingKey(item.file, item)));
}

export function createBaseline(results) {
  return {
    version: 1,
    generatedBy: 'proseguard',
    findings: results.flatMap(({ file, findings }) => findings.map((finding) => ({
      file, code: finding.code, line: finding.line, column: finding.column,
      length: finding.length, match: finding.match,
    }))),
  };
}

export function writeBaseline(filename, results) {
  writeFileSync(filename, `${JSON.stringify(createBaseline(results), null, 2)}\n`, 'utf8');
}
