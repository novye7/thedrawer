import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
const source=await readFile(new URL('../src/library.ts',import.meta.url),'utf8');
const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext}}).outputText;
const {libraryWorks,unclassifiedWorks}=await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);

test('library contains collected originals, never AI edits or hidden images, independent of custom albums',()=>{
  const works=[{id:'photo',mode:'import'},{id:'art',mode:'generate'},{id:'edit',mode:'edit',sourceId:'photo'},
    {id:'tucked',mode:'import',tuckedAt:'today',favoriteAt:'today'},{id:'trashed',mode:'import',trashedAt:'today'},{id:'legacy'}];
  assert.deepEqual(libraryWorks(works).map(work=>work.id),['photo']);
  assert.deepEqual(unclassifiedWorks(works,new Set(['photo','art'])).map(work=>work.id),['edit','legacy']);
  assert.equal(libraryWorks(works.map(work=>({...work,tuckedAt:null,trashedAt:null}))).length,3);
});

test('unclassified preserves saved order without duplicating images or absorbing imported originals',()=>{
  const works=[{id:'fresh'},{id:'second'},{id:'first'},{id:'photo',mode:'import'},{id:'gone',trashedAt:'today'}];
  const ids=['first','second','photo','gone'];
  assert.deepEqual(unclassifiedWorks(works,new Set(ids),ids).map(work=>work.id),['first','second','fresh']);
  assert.deepEqual(unclassifiedWorks(works,new Set(),ids).map(work=>work.id),['first','second','fresh']);
});
