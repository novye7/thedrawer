import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';

const source=await readFile(new URL('../src/iteration-layout.ts',import.meta.url),'utf8');
const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext}}).outputText;
const {iterationLayout,NODE_HEIGHT}=await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);

test('graph keeps parallel branches separate and places continued edits in the next column',()=>{
  const layout=iterationLayout([{id:'root'},{id:'day',sourceId:'root'},{id:'winter',sourceId:'root'},{id:'cat',sourceId:'winter'}]);
  const nodes=new Map(layout.nodes.map(node=>[node.id,node]));
  assert.deepEqual(layout.edges.map(edge=>`${edge.source}->${edge.target}`).sort(),['root->day','root->winter','winter->cat']);
  assert.equal(nodes.get('day').depth,nodes.get('winter').depth);
  assert.ok(nodes.get('cat').x>nodes.get('winter').x);
  assert.ok(Math.abs(nodes.get('winter').y-nodes.get('day').y)>NODE_HEIGHT);
  assert.equal(nodes.get('root').y,(nodes.get('day').y+nodes.get('winter').y)/2);
});
test('missing or trashed sources begin partial histories without fabricated arrows',()=>{
  const layout=iterationLayout([{id:'partial',sourceId:'hidden'},{id:'edit',sourceId:'partial'},{id:'other'}]);
  assert.deepEqual(layout.edges,[{source:'partial',target:'edit'}]);
  assert.deepEqual(layout.nodes.map(node=>node.id),['partial','edit','other']);
  for(const node of layout.nodes){assert.ok(node.x>=0&&node.y>=0);assert.ok(node.y+NODE_HEIGHT<=layout.height);}
  const roots=layout.nodes.filter(node=>node.depth===0);
  assert.ok(Math.abs(roots[0].y-roots[1].y)>NODE_HEIGHT);
});
