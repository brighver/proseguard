import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixText, lintText } from '../src/lint.js';
test('fixes mapped spelling errors and preserves capitalization',()=>{
 const f=fixText('Recieve teh request.'); assert.equal(f.text,'Receive the request.'); assert.equal(f.fixed,2); assert.deepEqual(lintText(f.text),[]);
});
test('fixes skip code and suppressed text',()=>{
 const input=['recieve','~~~','recieve','~~~',String.fromCharCode(96)+'recieve'+String.fromCharCode(96),'<!-- proseguard-ignore SPELL-02 -- quotation -->','recieve'].join('\n');
 const f=fixText(input,{markdown:true}); assert.equal(f.fixed,1); assert.equal(f.text,input.replace('recieve','receive'));
});
test('style findings are not automatically rewritten',()=>{
 const input='In order to recieve data.'; const f=fixText(input); assert.equal(f.text,'In order to receive data.'); assert.ok(lintText(f.text).some(x=>x.code==='WORD-01'));
});
test('fixes spelling in commit messages',()=>{
 const f=fixText('fix: handle request\n\nPlease recieve the response.',{commit:true}); assert.equal(f.text,'fix: handle request\n\nPlease receive the response.');
});
test('fix preserves quoted and reported spelling examples while correcting other text',()=>{
 const input='The customer typed recieve; please recieve "recieve" and \'recieve\'.';
 const f=fixText(input);
 assert.equal(f.fixed,1);
 assert.equal(f.text,'The customer typed recieve; please receive "recieve" and \'recieve\'.');
});

test('fix preserves destinations, URLs, and quoted contractions', () => {
 const input = 'Open [docs](docs/recieve.md) or https://example.com/recieve. The note says ‘don’t recieve that’. Please recieve it.';
 const result = fixText(input, { markdown: true });
 assert.equal(result.fixed, 1);
 assert.equal(result.text, input.replace('Please recieve it.', 'Please receive it.'));
});
