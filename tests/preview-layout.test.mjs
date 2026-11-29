import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';

const source=await readFile(new URL('../src/preview-layout.ts',import.meta.url),'utf8');
const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext}}).outputText;
const {previewLayout}=await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);

test('expanded previews fit the viewport without covering their source thumbnail',()=>{
  for(const viewport of [{width:1440,height:960},{width:800,height:600},{width:390,height:844}]){
    for(const tile of [
      {left:24,top:24,right:244,bottom:244},
      {left:viewport.width-220,top:100,right:viewport.width-16,bottom:300},
      {left:100,top:viewport.height-220,right:300,bottom:viewport.height-16},
    ])for(const ratio of [1,4/3,3/4]){
      const layout=previewLayout(tile,viewport,ratio);
      assert.ok(layout);
      assert.ok(layout.left>=16&&layout.top>=16);
      assert.ok(layout.left+layout.width<=viewport.width-16+.001);
      assert.ok(layout.top+layout.height<=viewport.height-16+.001);
      assert.ok(layout.left>=tile.right||layout.left+layout.width<=tile.left||layout.top>=tile.bottom||layout.top+layout.height<=tile.top);
      assert.ok(Math.abs(layout.width/layout.height-ratio)<.001);
    }
  }
});
test('placement chooses the largest available image area and handles a blocked viewport',()=>{
  const tile={left:24,top:24,right:244,bottom:244};
  assert.equal(previewLayout(tile,{width:1440,height:960},1).side,'right');
  assert.equal(previewLayout(tile,{width:390,height:844},1).side,'bottom');
  assert.equal(previewLayout({left:0,top:0,right:390,bottom:844},{width:390,height:844},1),null);
});
