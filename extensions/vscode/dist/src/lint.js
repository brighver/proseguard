import { patternRules } from './rules/index.js';
import {
  lintText as lintTextWith,
  lintCommitMessage as lintCommitWith,
  fixText as fixTextWith,
  maskMarkdown,
} from './engine.js';

export { maskMarkdown };

export function lintText(text, options = {}) {
  return lintTextWith(text, [...patternRules, ...(options.customRules ?? [])], options);
}

export function lintCommitMessage(text, options = {}) {
  return lintCommitWith(text, [...patternRules, ...(options.customRules ?? [])], options);
}

export function fixText(text, options = {}) {
  return fixTextWith(text, [...patternRules, ...(options.customRules ?? [])], options);
}
