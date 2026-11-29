import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
const source=await readFile(new URL('../src/collection-layout.ts',import.meta.url),'utf8');
const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext}}).outputText;
const {collectionLayout,collectionRegion}=await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);

test('album spreads fit all ordinary collection images and leave the cover unobstructed',()=>{
  const cover={left:492,top:24,right:712,bottom:224},viewport={width:1440,height:960};
  const layout=collectionLayout(cover,viewport,Array(9).fill(4/3));
  assert.equal(layout.positions.length,9);assert.equal(layout.omitted,0);assert.equal(layout.ellipsis,null);
  for(const image of layout.positions){
    assert.ok(image.left>=0&&image.top>=0);
    assert.ok(image.left+image.width<=viewport.width&&image.top+image.height<=viewport.height);
    assert.ok(image.left>=cover.right||image.left+image.width<=cover.left||image.top>=cover.bottom||image.top+image.height<=cover.top);
  }
});
test('overfull album reserves an ellipsis; graph preview region avoids its cover',()=>{
  const cover={left:260,top:24,right:480,bottom:224},viewport={width:800,height:600};
  const layout=collectionLayout(cover,viewport,Array(200).fill(1));
  assert.ok(layout.omitted>0);assert.ok(layout.ellipsis);
  assert.equal(layout.omitted+layout.positions.length,200);
  const region=collectionRegion(cover,viewport);
  assert.ok(region.left>=cover.right||region.left+region.width<=cover.left||region.top>=cover.bottom||region.top+region.height<=cover.top);
});
