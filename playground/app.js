import { compileRules, lintText, lintCommitMessage } from '../src/engine.js';
import { commitRules } from '../src/rules/commit.js';

const SAMPLES = {
 markdown: { bad: "# Quick start\n\nIn today's digital age, recieve a response in order to continue.\n", good: '# Quick start\n\nReceive a response to continue.\n' },
 text: { bad: 'The service will recieve the request.', good: 'The service will receive the request.' },
 commit: { bad: 'feat: adding export.', good: 'feat: add export' },
};

const state = { rules: [], allRules: [], mode: 'markdown' };

const $ = (selector) => document.querySelector(selector);
const els = {
  editor: $('#editor'),
  summary: $('#summary'),
  annotated: $('#annotated'),
  findings: $('#findings'),
  rules: $('#rules'),
  ruleCount: $('#rule-count'),
  charCount: $('#char-count'),
  sampleBad: $('#sample-bad'),
  sampleGood: $('#sample-good'),
  clear: $('#clear'),
  modeButtons: [...document.querySelectorAll('.seg')],
};

const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (character) => HTML_ESCAPES[character]);

function lint(text) {
  if (state.mode === 'commit') return lintCommitMessage(text, state.rules);
  return lintText(text, state.rules, { markdown: state.mode === 'markdown' });
}

function renderSummary(findings) {
  const counts = { error: 0, warn: 0, info: 0 };
  for (const finding of findings) counts[finding.severity] += 1;
  if (findings.length === 0) {
    els.summary.innerHTML = '<span class="chip chip-ok">clean - no findings</span>';
    return;
  }
  const chip = (severity, label) =>
    `<span class="chip chip-${severity}">${counts[severity]} ${label}${counts[severity] === 1 ? '' : 's'}</span>`;
  els.summary.innerHTML = `${chip('error', 'error')}${chip('warn', 'warn')}${chip('info', 'info')}`;
}

function renderAnnotated(text, findings) {
  const lines = text.split('\n');
  const byLine = new Map();
  for (const finding of findings) {
    if (!finding.match || finding.length === 0) continue;
    const index = finding.line - 1;
    if (!byLine.has(index)) byLine.set(index, []);
    byLine.get(index).push(finding);
  }

  els.annotated.innerHTML = lines
    .map((line, index) => {
      const marks = (byLine.get(index) || []).slice().sort((a, b) => a.column - b.column);
      let cursor = 0;
      let html = '';
      for (const finding of marks) {
        const start = finding.column - 1;
        const end = start + finding.length;
        if (start < cursor) continue;
        html += escapeHtml(line.slice(cursor, start));
        const title = escapeHtml(`${finding.code}: ${finding.message}`);
        html += `<mark class="mark sev-${finding.severity}" title="${title}">${escapeHtml(line.slice(start, end))}</mark>`;
        cursor = end;
      }
      html += escapeHtml(line.slice(cursor));
      return `<div class="code-line"><span class="ln">${index + 1}</span><span class="lc">${html || '&nbsp;'}</span></div>`;
    })
    .join('');
}

function renderFindings(findings) {
  if (findings.length === 0) {
    els.findings.innerHTML = '<div class="empty"><strong>Clean.</strong> No rule matched your text.</div>';
    return;
  }
  els.findings.innerHTML = findings
    .map(
      (finding) => `
      <article class="finding sev-border-${finding.severity}">
        <div class="finding-top">
          <span class="dot dot-${finding.severity}"></span>
          <code class="finding-code">${finding.code}</code>
          <span class="finding-sev">${finding.severity}</span>
          <span class="finding-pos">${finding.line}:${finding.column}</span>
        </div>
        <p class="finding-msg">${escapeHtml(finding.message)}</p>
        ${finding.excerpt ? `<p class="finding-excerpt">${escapeHtml(finding.excerpt)}</p>` : ''}
      </article>`,
    )
    .join('');
}

function update() {
  const text = els.editor.value;
  const findings = lint(text);
  els.charCount.textContent = `${text.length} character${text.length === 1 ? '' : 's'}`;
  renderSummary(findings);
  renderAnnotated(text, findings);
  renderFindings(findings);
}

function loadSample(kind) {
  els.editor.value = SAMPLES[state.mode][kind];
  update();
}

function setMode(mode) {
  state.mode = mode;
  for (const button of els.modeButtons) {
    const active = button.dataset.mode === mode;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-selected', String(active));
  }
  loadSample('bad');
}

function renderRules() {
  const groups = [
    ['style', 'Stock phrases'],
    ['word', 'Wordy phrases'],
    ['spell', 'Common misspellings'],
    ['commit', 'Commit messages'],
  ];
  els.rules.innerHTML = groups
    .map(([category, label]) => {
      const rules = state.allRules.filter((rule) => rule.category === category);
      const cards = rules
        .map(
          (rule) => `
          <article class="rule-card">
            <div class="rule-top">
              <code>${rule.code}</code>
              <span class="sev-tag sev-tag-${rule.severity}">${rule.severity}</span>
            </div>
            <p>${escapeHtml(rule.description)}</p>
          </article>`,
        )
        .join('');
      return `<div class="rule-group"><h3>${label} <span>${rules.length}</span></h3><div class="rule-cards">${cards}</div></div>`;
    })
    .join('');
}

async function boot() {
  const response = await fetch('../rules/rules.json');
  if (!response.ok) throw new Error(`rules.json returned ${response.status}`);
  const data = await response.json();
  state.rules = compileRules(data.rules);
  state.allRules = [...data.rules, ...commitRules];
  els.ruleCount.textContent = String(state.allRules.length);
  renderRules();
  loadSample('bad');

  els.editor.addEventListener('input', update);
  for (const button of els.modeButtons) {
    button.addEventListener('click', () => setMode(button.dataset.mode));
  }
  els.sampleBad.addEventListener('click', () => loadSample('bad'));
  els.sampleGood.addEventListener('click', () => loadSample('good'));
  els.clear.addEventListener('click', () => {
    els.editor.value = '';
    update();
    els.editor.focus();
  });
}

boot().catch((error) => {
  els.findings.innerHTML = `<div class="empty"><strong>Failed to load rules.</strong> ${escapeHtml(error.message)}</div>`;
});
