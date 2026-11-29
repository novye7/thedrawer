import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
const source=await readFile(new URL('../src/view-history.ts',import.meta.url),'utf8');
const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {baseView,toDrawerState,readDrawerView,coerceView,validateView,isBaseView,activeWorkOf}=await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);

const view={albumId:'a1',selectedId:'w1',selectedGroupId:'a1',browseId:'w1'};
// w3 is tucked: present in workIds, absent from visibleIds, reachable only via @tucked.
const ctx={hasBoard:true,workIds:new Set(['w1','w2','w3']),visibleIds:new Set(['w1','w2']),albums:new Map([['a1',new Set(['w1','w2'])],['@tucked',new Set(['w3'])],['unclassified',new Set(['w1'])]])};

test('readDrawerView parses drawer entries and rejects markers, foreign state and garbage',()=>{
  assert.deepEqual(readDrawerView(toDrawerState(view)),view);
  assert.equal(readDrawerView({drawer:true}),null);
  assert.equal(readDrawerView(null),null);
  assert.equal(readDrawerView({}),null);
  assert.equal(readDrawerView({drawer:false,view}),null);
  assert.equal(readDrawerView({drawer:true,view:null}),null);
});

test('coerceView accepts well-formed snapshots and degrades junk fields instead of throwing',()=>{
  assert.deepEqual(coerceView({albumId:null,selectedId:'w1',selectedGroupId:undefined,browseId:7}),{albumId:null,selectedId:'w1',selectedGroupId:null,browseId:null});
  assert.equal(coerceView('nope'),null);
  assert.equal(coerceView(null),null);
  assert.deepEqual(coerceView({}),baseView());
});

test('baseView and isBaseView identify the board level',()=>{
  assert.deepEqual(baseView(),{albumId:null,selectedId:null,selectedGroupId:null,browseId:null});
  assert.equal(isBaseView(baseView()),true);
  assert.equal(isBaseView({...baseView(),browseId:'w1'}),true);
  assert.equal(isBaseView({...baseView(),albumId:'a1'}),false);
  assert.equal(isBaseView({...baseView(),selectedId:'w1'}),false);
});

test('validateView keeps valid snapshots and degrades stale ones toward the board',()=>{
  assert.deepEqual(validateView(view,ctx),view);
  assert.deepEqual(validateView({...view,albumId:'gone'},ctx),baseView());
  assert.deepEqual(validateView({...view,selectedId:'gone'},ctx),{albumId:'a1',selectedId:null,selectedGroupId:null,browseId:'w1'});
  assert.deepEqual(validateView({...view,selectedGroupId:'gone'},ctx),{albumId:'a1',selectedId:'w1',selectedGroupId:null,browseId:'w1'});
  assert.deepEqual(validateView({...view,browseId:'w3'},ctx),{albumId:'a1',selectedId:'w1',selectedGroupId:'a1',browseId:null});
  assert.deepEqual(validateView({...baseView(),selectedId:'w2'},ctx),{albumId:null,selectedId:'w2',selectedGroupId:null,browseId:null});
  // Without board data validation is a pass-through so early popstates still render.
  assert.deepEqual(validateView({...view,albumId:'gone'},{...ctx,hasBoard:false}),{...view,albumId:'gone'});
});

test('tucked works stay reachable only through their own album',()=>{
  assert.deepEqual(validateView({albumId:'@tucked',selectedId:'w3',selectedGroupId:'@tucked',browseId:'w3'},ctx),{albumId:'@tucked',selectedId:'w3',selectedGroupId:'@tucked',browseId:'w3'});
  assert.deepEqual(validateView({...baseView(),selectedId:'w3'},ctx),baseView());
});

test('activeWorkOf mirrors the viewer-first rule with expanded browsing as fallback',()=>{
  assert.equal(activeWorkOf({...baseView(),selectedId:'w1'},'board'),'w1');
  assert.equal(activeWorkOf({albumId:'a1',selectedId:null,selectedGroupId:null,browseId:'w2'},'expanded'),'w2');
  assert.equal(activeWorkOf({albumId:'a1',selectedId:null,selectedGroupId:null,browseId:'w2'},'board'),null);
  assert.equal(activeWorkOf({albumId:null,selectedId:null,selectedGroupId:null,browseId:'w2'},'expanded'),null);
  assert.equal(activeWorkOf(baseView(),'expanded'),null);
});

test('validateView is idempotent',()=>{
  for(const candidate of [view,{...view,albumId:'gone'},{...baseView(),selectedId:'w3'},{albumId:'a1',selectedId:'gone',selectedGroupId:'a1',browseId:'w3'}]){
    const once=validateView(candidate,ctx);
    assert.deepEqual(validateView(once,ctx),once);
  }
});

test('random browsing restores its exact order and current image through history',()=>{
  const random={...baseView(),selectedId:'w2',browseId:'w2',randomIds:['w2','w1']};
  assert.deepEqual(readDrawerView(toDrawerState(random)),random);
  assert.deepEqual(validateView(random,ctx),random);
  assert.equal(activeWorkOf(random,'board'),'w2');
  assert.equal(isBaseView(random),false);
});

test('random history removes malformed, duplicate, missing and hidden entries',()=>{
  const parsed=coerceView({...baseView(),selectedId:'w2',randomIds:['w2',null,9,'','w1','w2','gone','w3']});
  assert.deepEqual(parsed.randomIds,['w2','w1','gone','w3']);
  assert.deepEqual(validateView(parsed,ctx).randomIds,['w2','w1']);
  assert.equal(validateView({...parsed,selectedId:'gone'},ctx).randomIds,undefined);
  assert.equal(validateView({...view,randomIds:['w1','w2']},ctx).randomIds,undefined);
  assert.equal(validateView({...baseView(),randomIds:['w1']},ctx).randomIds,undefined);
  assert.deepEqual(coerceView({...baseView(),randomIds:'bad'}),baseView());
});
