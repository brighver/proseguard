import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lintText, lintCommitMessage } from '../src/lint.js';
const has=(s,c,options={})=>lintText(s,options).some(f=>f.code===c);
test('Markdown masks fenced and inline code but checks following text',()=>{
 const s=['~~~','recieve','~~~',String.fromCharCode(96)+'recieve'+String.fromCharCode(96),'recieve'].join('\n');
 assert.equal(lintText(s,{markdown:true}).filter(f=>f.code==='SPELL-02').length,1);
 assert.equal(lintText(s).filter(f=>f.code==='SPELL-02').length,3);
 assert.equal(lintText(s,{markdown:true})[0].line,5);
});
test('findings have precise locations and are sorted',()=>{
 const f=lintText('Intro.\nPlease recieve the configuraton.');
 assert.deepEqual(f.map(x=>[x.code,x.line,x.column]),[['SPELL-02',2,8],['SPELL-09',2,20]]);
});
test('suppression requires a reason and applies only to the named rule',()=>{
 const text='<!-- proseguard-ignore SPELL-02 -- quoted text -->\nrecieve configuraton';
 assert.deepEqual(lintText(text).map(f=>f.code),['SPELL-09']);
 assert.ok(has('<!-- proseguard-ignore SPELL-02 -->\nrecieve','SPELL-02'));
 assert.ok(!has('recieve <!-- proseguard-ignore SPELL-02 -- quote -->','SPELL-02'));
});
test('English style and wordiness rules are available',()=>{
 assert.ok(has("In today's digital age, use this.",'STYLE-01'));
 assert.ok(has('Run tests in order to verify changes.','WORD-01'));
});

test('commit rules honor reasoned suppressions without hiding other findings', () => {
 const text = '# proseguard-ignore COMMIT-03 -- quoted subject\nfeat: adding export.';
 const codes = lintCommitMessage(text).map(f => f.code);
 assert.ok(!codes.includes('COMMIT-03'));
 assert.ok(codes.includes('COMMIT-04'));
});

test('empty reasons do not suppress and multiple directives can coexist', () => {
 assert.ok(has('<!-- proseguard-ignore SPELL-02 -- -->\nrecieve', 'SPELL-02'));
 const text = '<!-- proseguard-ignore SPELL-02 -- quote proseguard-ignore SPELL-09 -- name -->\nrecieve configuraton';
 assert.deepEqual(lintText(text), []);
});

test('a fence closes only with a matching marker and no trailing text', () => {
 const text = '```\nrecieve\n```not a closing fence\nrecieve\n```\nrecieve';
 assert.deepEqual(lintText(text, { markdown: true }).map(f => f.line), [6]);
});

test('reported examples and literal uses do not trigger the five challenge false positives', () => {
 const samples = [
  'The customer called it cutting-edge in the interview.',
  'Inspect the cutting-edge of the blade for damage.',
  'In conclusion, the jury found the defendant not guilty.',
  'A number of type integer is required by the parser.',
  'The customer typed recieve in the support ticket.',
 ];
 for (const text of samples) assert.deepEqual(lintText(text), [], text);
});

test('narrowed style and wordiness rules still flag relevant uses', () => {
 assert.ok(has('In conclusion, it is clear that the build passed.', 'STYLE-05'));
 assert.ok(has('This cutting-edge platform deploys code.', 'STYLE-06'));
 assert.ok(!has('Inspect the cutting-edge tool before use.', 'STYLE-06'));
 assert.ok(has('A number of types are supported.', 'WORD-07'));
 assert.ok(!has('A number of class integer is required.', 'WORD-07'));
});

test('quotation and reported-spelling handling applies per occurrence', () => {
 const text = 'The user typed recieve; please recieve the token.';
 const findings = lintText(text).filter(f => f.code === 'SPELL-02');
 assert.equal(findings.length, 1);
 assert.equal(findings[0].column, text.lastIndexOf('recieve') + 1);
 assert.ok(has('Please recieve the token.', 'SPELL-02'));
 assert.deepEqual(lintText('The note says “recieve” and "cutting-edge platform".'), []);
 assert.ok(has("Don't recieve this.", 'SPELL-02'));
 assert.ok(!lintCommitMessage("fix: add 'recieve' to the allowlist").some(f => f.code === 'COMMIT-02' || f.code === 'SPELL-02'));
});

test('URLs and Markdown link destinations are not linted as prose', () => {
 const text = 'See https://example.com/recieve and [the guide](docs/recieve.md). Please recieve it.';
 const findings = lintText(text, { markdown: true }).filter(f => f.code === 'SPELL-02');
 assert.equal(findings.length, 1);
 assert.equal(findings[0].column, text.lastIndexOf('recieve') + 1);
 assert.ok(!has('Visit https://example.com/recieve.', 'SPELL-02'));
 const label = '[recieve](docs/recieve.md)';
 const labelFindings = lintText(label, { markdown: true }).filter(f => f.code === 'SPELL-02');
 assert.equal(labelFindings.length, 1);
 assert.equal(labelFindings[0].column, 2);
 assert.ok(!has('Email [support](mailto:recieve@example.com).', 'SPELL-02', { markdown: true }));
});

test('quotation masking handles apostrophes inside quoted contractions', () => {
 for (const text of ["The note says 'don't recieve that'.", 'The note says ‘don’t recieve that’.']) {
  assert.ok(!has(text, 'SPELL-02'), text);
 }
 assert.ok(has("Don't recieve that.", 'SPELL-02'));
});

test('matches respect adjacent Unicode letters and recognize typographic apostrophes', () => {
 assert.ok(!has('The name is prérecieve and the token is recieveé.', 'SPELL-02'));
 assert.ok(has('In today’s digital age, use this.', 'STYLE-01'));
 assert.ok(has('Please recieve it.', 'SPELL-02'));
 assert.ok(!has('The token is 𐐀recieve.', 'SPELL-02'));
});
