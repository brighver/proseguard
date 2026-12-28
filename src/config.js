import { readFileSync } from 'node:fs';
import path from 'node:path';
import { rulesByCode } from './rules/index.js';
import { compileRules } from './engine.js';

const CONFIG_NAME = '.proseguard.json';
const PRESETS = {
  recommended: {},
  strict: Object.fromEntries([...rulesByCode].map(([code]) => [code, 'error'])),
};

function readConfig(filename, required) {
  try {
    return readFileSync(filename, 'utf8');
  } catch (error) {
    if (!required && error.code === 'ENOENT') return null;
    throw new Error(`cannot read configuration ${filename}: ${error.message}`);
  }
}

export function loadConfig({ cwd = process.cwd(), configPath, noConfig = false } = {}) {
  if (noConfig) return { root: cwd, rules: {}, exclude: [] };
  let filename;
  let content;
  if (configPath !== undefined) {
    filename = path.resolve(cwd, configPath);
    content = readConfig(filename, true);
  } else {
    let directory = path.resolve(cwd);
    while (true) {
      filename = path.join(directory, CONFIG_NAME);
      content = readConfig(filename, false);
      if (content !== null) break;
      const parent = path.dirname(directory);
      if (parent === directory) return { root: path.resolve(cwd), rules: {}, exclude: [] };
      directory = parent;
    }
  }
  let config;
  try { config = JSON.parse(content); } catch (error) { throw new Error(`invalid JSON in ${filename}: ${error.message}`); }
  if (!config || typeof config !== 'object' || Array.isArray(config)) throw new Error(`${filename}: configuration must be an object`);
  for (const key of Object.keys(config)) if (!['extends', 'rules', 'exclude', 'overrides', 'dictionary', 'customRules'].includes(key)) throw new Error(`${filename}: unknown option ${key}`);
  const extendsList = config.extends === undefined ? [] : (Array.isArray(config.extends) ? config.extends : [config.extends]);
  if (extendsList.some((item) => typeof item !== 'string' || !PRESETS[item])) throw new Error(`${filename}: extends must contain recommended or strict`);
  const explicitRules = config.rules === undefined ? {} : config.rules;
  if (!explicitRules || typeof explicitRules !== 'object' || Array.isArray(explicitRules)) throw new Error(`${filename}: rules must be an object`);
  const rules = { ...Object.fromEntries(extendsList.flatMap((preset) => Object.entries(PRESETS[preset]))), ...explicitRules };
  for (const [code, severity] of Object.entries(rules)) {
    if (!rulesByCode.has(code)) throw new Error(`${filename}: unknown rule ${code}`);
    if (!['off', 'error', 'warn', 'info'].includes(severity)) throw new Error(`${filename}: invalid severity for ${code}`);
  }
  const exclude = config.exclude === undefined ? [] : config.exclude;
  if (!Array.isArray(exclude) || exclude.some((item) => typeof item !== 'string' || !item || path.posix.isAbsolute(item) || path.win32.isAbsolute(item) || item.includes('\\') || item.split('/').includes('..') || item.startsWith('!'))) {
    throw new Error(`${filename}: exclude must be an array of relative forward-slash patterns`);
  }
  const overrides = config.overrides === undefined ? [] : config.overrides;
  if (!Array.isArray(overrides)) throw new Error(`${filename}: overrides must be an array`);
  for (const override of overrides) {
    if (!override || typeof override !== 'object' || !Array.isArray(override.files) || override.files.some((item) => typeof item !== 'string') || !override.rules || typeof override.rules !== 'object' || Array.isArray(override.rules)) throw new Error(`${filename}: each override needs files and rules`);
    for (const [code, severity] of Object.entries(override.rules)) {
      if (!rulesByCode.has(code)) throw new Error(`${filename}: unknown rule ${code}`);
      if (!['off', 'error', 'warn', 'info'].includes(severity)) throw new Error(`${filename}: invalid severity for ${code}`);
    }
  }
  const dictionary = config.dictionary === undefined ? [] : config.dictionary;
  if (!Array.isArray(dictionary) || dictionary.some((item) => typeof item !== 'string' || !/^\p{L}[\p{L}\p{N}_-]*$/u.test(item))) throw new Error(`${filename}: dictionary must contain valid words`);
  const customDefs = config.customRules === undefined ? [] : config.customRules;
  if (!Array.isArray(customDefs)) throw new Error(`${filename}: customRules must be an array`);
  for (const rule of customDefs) {
    if (!rule || typeof rule !== 'object' || typeof rule.code !== 'string' || !/^[A-Z][A-Z0-9]*-\d+$/.test(rule.code) || typeof rule.pattern !== 'string' || typeof rule.message !== 'string') throw new Error(`${filename}: each custom rule needs code, pattern, and message`);
    if (rulesByCode.has(rule.code)) throw new Error(`${filename}: custom rule ${rule.code} conflicts with a built-in rule`);
    try { new RegExp(rule.pattern, rule.flags ?? 'iu'); } catch (error) { throw new Error(`${filename}: invalid pattern for ${rule.code}: ${error.message}`); }
  }
  const normalizedCustomRules = customDefs.map((rule) => ({ category: 'custom', severity: 'error', ...rule }));
  return { root: path.dirname(filename), rules, exclude, overrides, dictionary, customRules: compileRules(normalizedCustomRules) };
}

// Only *, ** and ? are supported; all other characters are literal.
function globRegex(pattern) {
  let source = '^';
  for (let i = 0; i < pattern.length; i += 1) {
    const ch = pattern[i];
    if (ch === '*') {
      if (pattern[i + 1] === '*') {
        i += 1;
        if (pattern[i + 1] === '/') { source += '(?:.*/)?'; i += 1; }
        else source += '.*';
      } else source += '[^/]*';
    } else if (ch === '?') source += '[^/]';
    else source += ch.replace(/[|\\{}()[\]^$+?.]/g, '\\$&');
  }
  return new RegExp(`${source}$`);
}

export function isExcluded(target, config, cwd = process.cwd()) {
  if (target === '-') return false;
  const relative = path.relative(config.root, path.resolve(cwd, target)).split(path.sep).join('/');
  if (relative === '..' || relative.startsWith('../') || path.isAbsolute(relative)) return false;
  return config.exclude.some((pattern) => globRegex(pattern).test(relative));
}

export function settingsForTarget(target, config, cwd = process.cwd()) {
  const settings = { ...config.rules };
  const relative = path.relative(config.root, path.resolve(cwd, target)).split(path.sep).join('/');
  for (const override of config.overrides ?? []) {
    if (override.files.some((pattern) => globRegex(pattern).test(relative))) Object.assign(settings, override.rules);
  }
  return settings;
}
