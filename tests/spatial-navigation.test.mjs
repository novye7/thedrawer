import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
const source=await readFile(new URL('../src/spatial-navigation.ts',import.meta.url),'utf8');
const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext}}).outputText;
const {spatialNeighbor}=await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);
const items=[
  {id:'a',left:0,right:100,top:0,bottom:150},
  {id:'b',left:116,right:216,top:0,bottom:90},
  {id:'c',left:116,right:216,top:106,bottom:210},
  {id:'d',left:0,right:100,top:166,bottom:320},
];
test('arrow navigation follows physical masonry columns and neighboring tiles, not manifest order',()=>{
  assert.equal(spatialNeighbor(items,'a','ArrowDown'),'d');
  assert.equal(spatialNeighbor(items,'d','ArrowUp'),'a');
  assert.equal(spatialNeighbor(items,'a','ArrowRight'),'b');
  assert.equal(spatialNeighbor(items,'c','ArrowLeft'),'b');
  assert.equal(spatialNeighbor(items,'b','ArrowDown'),'c');
});
test('navigation stays put at edges and handles missing or empty selections',()=>{
  assert.equal(spatialNeighbor(items,'a','ArrowLeft'),null);
  assert.equal(spatialNeighbor(items,'a','ArrowUp'),null);
  assert.equal(spatialNeighbor([],'a','ArrowRight'),null);
  assert.equal(spatialNeighbor(items,'missing','ArrowDown'),null);
});

test('right arrow wraps from the row edge to the first tile below and stops at the end',()=>{
  const grid=[
    {id:'one',left:0,right:100,top:0,bottom:100},
    {id:'two',left:116,right:216,top:0,bottom:100},
    {id:'three',left:0,right:100,top:116,bottom:216},
    {id:'four',left:116,right:216,top:116,bottom:216},
  ];
  assert.equal(spatialNeighbor(grid,'one','ArrowRight'),'two');
  assert.equal(spatialNeighbor(grid,'two','ArrowRight'),'three');
  assert.equal(spatialNeighbor(grid,'three','ArrowRight'),'four');
  assert.equal(spatialNeighbor(grid,'four','ArrowRight'),null);
  assert.equal(spatialNeighbor([grid[0],grid[2]],'one','ArrowRight'),'three');
});
test('masonry wrapping chooses the next visual row rather than manifest order',()=>{
  assert.equal(spatialNeighbor(items,'b','ArrowRight'),'c');
  assert.equal(spatialNeighbor([items[2],items[1],items[0],items[3]],'b','ArrowRight'),'c');
});

test('repeated right presses visit every uneven-height tile once and stop; left retraces that order',()=>{
  const seen=['a'];
  for(let i=0;i<items.length+3;i++){
    const next=spatialNeighbor(items,seen.at(-1),'ArrowRight');
    if(!next)break;
    assert.ok(!seen.includes(next),'navigation must not revisit an earlier tile');
    seen.push(next);
  }
  assert.deepEqual(seen,['a','b','c','d']);
  assert.equal(spatialNeighbor(items,'d','ArrowRight'),null);
  const reverse=['d'];
  while(true){const next=spatialNeighbor(items,reverse.at(-1),'ArrowLeft');if(!next)break;reverse.push(next);}
  assert.deepEqual(reverse,['d','c','b','a']);
});
test('horizontal order survives scrolling, shuffled DOM order and subpixel row alignment',()=>{
  const grid=[
    {id:'left',left:0,right:100,top:0.5,bottom:100.5},
    {id:'right',left:116,right:216,top:0,bottom:180},
    {id:'next',left:0,right:100,top:116,bottom:216},
  ];
  const moved=[...grid].reverse().map(item=>({...item,top:item.top-150.25,bottom:item.bottom-150.25}));
  assert.equal(spatialNeighbor(moved,'left','ArrowRight'),'right');
  assert.equal(spatialNeighbor(moved,'right','ArrowRight'),'next');
  assert.equal(spatialNeighbor(moved,'next','ArrowRight'),null);
});
