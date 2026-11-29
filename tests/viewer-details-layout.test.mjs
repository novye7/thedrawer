import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';

const source=await readFile(new URL('../src/viewer-details-layout.ts',import.meta.url),'utf8');
const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext}}).outputText;
const {viewerDetailsLayout}=await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);
const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<.001,`${actual} != ${expected}`);

test('image and details align vertically with equal outer margins at every image ratio',()=>{
  for(const viewport of [{width:2048,height:1054},{width:1440,height:888},{width:800,height:492},{width:601,height:360}]){
    for(const original of [{width:1024,height:1024},{width:2400,height:800},{width:800,height:2400},{width:320,height:240}]){
      const {image,panel,closedImage}=viewerDetailsLayout(viewport,original);
      near(image.height,panel.height);
      near(image.top,panel.top);
      near(image.left,viewport.width-panel.left-panel.width);
      near(image.top,viewport.height-image.top-image.height);
      near(image.width/image.height,original.width/original.height);
      assert.ok(panel.left>image.left+image.width);
      assert.ok(image.left>=12-.001&&image.top>=16-.001);
      assert.ok(image.width<=original.width&&image.height<=original.height);
      near(closedImage.left,(viewport.width-closedImage.width)/2);
      near(closedImage.top,(viewport.height-closedImage.height)/2);
      near(closedImage.width/closedImage.height,original.width/original.height);
      assert.ok(closedImage.width>=image.width&&closedImage.height>=image.height);
    }
  }
});

test('portrait images leave generous equal side margins instead of pinning the panel to the edge',()=>{
  const {image,panel}=viewerDetailsLayout({width:1440,height:888},{width:800,height:2400});
  assert.ok(image.left>200);
  near(1440-panel.left-panel.width,image.left);
  near(image.height,824);
});

test('the fullscreen reading panel stays near a quarter of the viewport',()=>{
  for(const viewport of [{width:2048,height:1054},{width:1440,height:888},{width:1024,height:768}]){
    const {panel}=viewerDetailsLayout(viewport,{width:1024,height:1024});
    assert.ok(panel.width<viewport.width*.3,`${panel.width} of ${viewport.width}`);
    near(panel.width,viewport.width*.28);
  }
});

test('mobile and unmeasured containers retain the responsive overlay',()=>{
  for(const viewport of [{width:390,height:736},{width:600,height:800},{width:0,height:0},{width:1440,height:0}]){
    assert.equal(viewerDetailsLayout(viewport,{width:1024,height:1024}),null);
  }
});
