import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const source = await readFile(new URL('../src/workspace-location.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } });
const { surfaceAt, mobilePanelAt } = await import('data:text/javascript;base64,' + Buffer.from(outputText).toString('base64'));

test('existing canvas and board links open the corresponding surface of the workspace', () => {
  assert.equal(surfaceAt('/'), 'canvas');
  assert.equal(surfaceAt('/board'), 'gallery');
  assert.equal(surfaceAt('/board/'), 'gallery');
  assert.equal(mobilePanelAt('/', null), 'chat');
  assert.equal(mobilePanelAt('/board/', { drawer: true }), 'visual');
});

test('mobile back restores the visible pane independently of the underlying gallery route', () => {
  assert.equal(mobilePanelAt('/board', { mobilePanel: 'chat', drawer: true }), 'chat');
  assert.equal(mobilePanelAt('/', { mobilePanel: 'visual' }), 'visual');
  assert.equal(mobilePanelAt('/board', { mobilePanel: 'invalid' }), 'visual');
});
