import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
const source=await readFile(new URL('../src/random-browse.ts',import.meta.url),'utf8');
const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {randomWorkIds}=await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);

test('random browsing includes originals and generated works once, excluding hidden images',()=>{
  const works=[{id:'art',mode:'generate'},{id:'photo',mode:'import'},{id:'edit',sourceId:'photo'},
    {id:'art'},{id:'hidden',tuckedAt:'today',favoriteAt:'today'},{id:'deleted',trashedAt:'today'}];
  const before=structuredClone(works);
  const ids=randomWorkIds(works,()=>0);
  assert.deepEqual(ids,['photo','edit','art']);
  assert.equal(new Set(ids).size,ids.length);
  assert.deepEqual(works,before);
});

test('all permutations are reachable with equal numbers of shuffle choices',()=>{
  const works=['a','b','c'].map(id=>({id}));
  const permutations=new Set();
  for(let first=0;first<3;first++)for(let second=0;second<2;second++){
    const choices=[(first+0.5)/3,(second+0.5)/2];
    const result=randomWorkIds(works,()=>choices.shift());
    assert.deepEqual([...result].sort(),['a','b','c']);
    permutations.add(result.join(','));
  }
  assert.equal(permutations.size,6);
});

test('empty and one-image libraries need no random draw',()=>{
  const unexpected=()=>{throw new Error('Unexpected draw');};
  assert.deepEqual(randomWorkIds([],unexpected),[]);
  assert.deepEqual(randomWorkIds([{id:'only'}],unexpected),['only']);
});
