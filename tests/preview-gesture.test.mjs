import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';

const source=await readFile(new URL('../src/preview-gesture.ts',import.meta.url),'utf8');
const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext}}).outputText;
const {createPreviewGesture}=await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);
const point=(x,y,time)=>({x,y,time});

test('stationary, jittering and one-way movement do not open a collection',()=>{
  const move=createPreviewGesture(point(0,0,0));
  for(let i=1;i<=10;i++)assert.equal(move(point(i%2,0,i*20)),false);
  for(let i=1;i<=10;i++)assert.equal(move(point(i*20,0,200+i*20)),false);
});
test('deliberate horizontal, vertical and diagonal waves open after two reversals',()=>{
  for(const [x,y] of [[1,0],[0,1],[.7,.7]]){
    const move=createPreviewGesture(point(0,0,0));
    assert.equal(move(point(50*x,50*y,100)),false);
    assert.equal(move(point(0,0,200)),false);
    assert.equal(move(point(50*x,50*y,300)),true);
    assert.equal(move(point(50*x,50*y,2000)),true);
  }
});
test('a pause, an expired gesture or a new cover requires a fresh wave',()=>{
  for(const time of [800,1700]){
    const move=createPreviewGesture(point(0,0,0));
    assert.equal(move(point(50,0,100)),false);
    assert.equal(move(point(0,0,200)),false);
    assert.equal(move(point(50,0,time)),false);
    assert.equal(move(point(0,0,time+100)),false);
    assert.equal(move(point(50,0,time+200)),true);
    assert.equal(move(point(0,0,time+300)),true);
  }
  const newCover=createPreviewGesture(point(0,0,0));
  assert.equal(newCover(point(50,0,100)),false);
});
