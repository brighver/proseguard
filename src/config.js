import { readFileSync } from 'node:fs';
import path from 'node:path';
import { rulesByCode } from './rules/index.js';

const CONFIG_NAME = '.proseguard.json';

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
  for (const key of Object.keys(config)) if (!['rules', 'exclude'].includes(key)) throw new Error(`${filename}: unknown option ${key}`);
  const rules = config.rules === undefined ? {} : config.rules;
  if (!rules || typeof rules !== 'object' || Array.isArray(rules)) throw new Error(`${filename}: rules must be an object`);
  for (const [code, severity] of Object.entries(rules)) {
    if (!rulesByCode.has(code)) throw new Error(`${filename}: unknown rule ${code}`);
    if (!['off', 'error', 'warn', 'info'].includes(severity)) throw new Error(`${filename}: invalid severity for ${code}`);
  }
  const exclude = config.exclude === undefined ? [] : config.exclude;
  if (!Array.isArray(exclude) || exclude.some((item) => typeof item !== 'string' || !item || path.posix.isAbsolute(item) || path.win32.isAbsolute(item) || item.includes('\\') || item.split('/').includes('..') || item.startsWith('!'))) {
    throw new Error(`${filename}: exclude must be an array of relative forward-slash patterns`);
  }
  return { root: path.dirname(filename), rules, exclude };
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
