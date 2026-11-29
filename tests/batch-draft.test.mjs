import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
const source=await readFile(new URL('../src/batch-draft.ts',import.meta.url),'utf8');
const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext}}).outputText;
const {parseDraft,extractJson,MAX_REQUESTS}=await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);

test('extractJson reads fenced blocks, bare JSON and a balanced object inside prose',()=>{
  assert.deepEqual(extractJson('```json\n{"a":1}\n```'),{a:1});
  assert.deepEqual(extractJson('{"a":1}'),{a:1});
  assert.deepEqual(extractJson('好的，这是结果：\n{"a":{"b":2}}\n希望有用！'),{a:{b:2}});
  assert.equal(extractJson('完全没有 JSON'),null);
});

test('parseDraft accepts a fenced batch and normalises it',()=>{
  const result=parseDraft('```json\n{"title":"梦核·续","intent":"继续阈限空间","requests":[{"name":"空泳池","prompt":"空旷的室内泳池，柔雾低对比，无人。","ratio":"4:3"}]}\n```');
  assert.equal(result.ok,true);
  assert.deepEqual(result.draft,{title:'梦核·续',intent:'继续阈限空间',requests:[{name:'空泳池',prompt:'空旷的室内泳池，柔雾低对比，无人。',ratio:'4:3'}]});
  assert.deepEqual(result.warnings,[]);
});

test('parseDraft defaults a missing ratio to 4:3 and warns when it invents a name',()=>{
  const prompt='一只在窗台上的橘猫，清晨柔光。';
  const result=parseDraft(`{"title":"测试","requests":[{"prompt":"${prompt}"}]}`);
  assert.equal(result.ok,true);
  assert.equal(result.draft.requests[0].ratio,'4:3');
  assert.equal(result.draft.requests[0].name.length,12);
  assert.ok(prompt.startsWith(result.draft.requests[0].name));
  assert.equal(result.warnings.length,1);
});

test('parseDraft rejects a bare array, a missing title, bad ratios and oversized prompts',()=>{
  assert.match(parseDraft('[{"prompt":"A cat.","ratio":"1:1"}]').error,/title/);
  assert.match(parseDraft('{"requests":[]}').error,/title/);
  assert.match(parseDraft('{"title":"x","requests":[{"prompt":"A cat.","ratio":"16:9"}]}').error,/ratio/);
  assert.match(parseDraft('{"title":"x","requests":[{"prompt":"","ratio":"1:1"}]}').error,/prompt/);
  assert.match(parseDraft(`{"title":"x","requests":[{"prompt":"${'a'.repeat(1201)}","ratio":"1:1"}]}`).error,/太长/);
  assert.match(parseDraft('{"title":"x","requests":["nope"]}').error,/不是对象/);
});

test('parseDraft enforces the request ceiling and trims a long name',()=>{
  const many=Array.from({length:MAX_REQUESTS+1},(_,i)=>({name:`n${i}`,prompt:'A cat.',ratio:'4:3'}));
  assert.match(parseDraft(JSON.stringify({title:'x',requests:many})).error,/最多/);
  const long=parseDraft(JSON.stringify({title:'x',requests:[{name:'好'.repeat(120),prompt:'A cat.',ratio:'4:3'}]}));
  assert.equal(long.ok,true);
  assert.equal(long.draft.requests[0].name.length,100);
});
