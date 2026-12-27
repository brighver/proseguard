import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileRules } from '../engine.js';
import { commitRules } from './commit.js';

const here = path.dirname(fileURLToPath(import.meta.url));

export const rulesFile = path.resolve(here, '../../rules/rules.json');

const data = JSON.parse(readFileSync(rulesFile, 'utf8'));

export const patternRules = compileRules(data.rules);
export const allRules = [...patternRules, ...commitRules];
export const rulesByCode = new Map(allRules.map((rule) => [rule.code, rule]));
