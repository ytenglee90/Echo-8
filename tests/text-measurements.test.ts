import assert from 'node:assert/strict';
import test from 'node:test';
import { measureText } from '../src/services/text-measurements.ts';

test('text measurements distinguish UTF16, Unicode, whitespace and Han without altering the supplied text',()=>{
  const text='A中😀 𠀀\r\ne\u0301';
  assert.deepEqual(measureText(text),{version:1,utf16Units:11,unicodeCodePoints:9,nonWhitespaceCodePoints:6,hanCodePoints:2});
  assert.deepEqual(measureText(''),{version:1,utf16Units:0,unicodeCodePoints:0,nonWhitespaceCodePoints:0,hanCodePoints:0});
  assert.equal(measureText('á').unicodeCodePoints,1);assert.equal(measureText('a\u0301').unicodeCodePoints,2,'no normalization or grapheme claims');
  assert.equal(measureText('\ud800x\udc00').unicodeCodePoints,3,'unpaired UTF16 is retained');
});
test('measurements cover exactly the supplied range and preserve independent results within the source envelope',()=>{
  const text='汉A😀\n'.repeat(8000),full=measureText(text),excerpt=measureText(text.slice(0,4));
  assert.equal(full.utf16Units,40000);assert.equal(full.hanCodePoints,8000);assert.equal(full.unicodeCodePoints,32000);assert.equal(full.nonWhitespaceCodePoints,24000);
  assert.deepEqual(excerpt,{version:1,utf16Units:4,unicodeCodePoints:3,nonWhitespaceCodePoints:3,hanCodePoints:1});
  assert.equal(full.hanCodePoints,8000);
});
