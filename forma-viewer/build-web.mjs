import { build } from 'esbuild';
import { readFile, mkdir, writeFile, copyFile } from 'node:fs/promises';
const local = path => new URL(path, import.meta.url);
const out = local('./build/assets/');
await mkdir(out, {recursive:true});
const upstream = local('./node_modules/forma-3d/');
const text = await readFile(new URL('lib/index.mjs', upstream), 'utf8');
const start = text.indexOf('export class FormaSession');
const marker = text.indexOf('/** Load and instantiate', start);
if (start < 0 || marker < 0) throw new Error('Unexpected FormaSession source');
const virtual = (name, props) => ({
  name,
  setup(b) {
    b.onResolve({filter: /^\.(?:\/engine\.js|\/(?:wasm|worker)\.generated\.txt)$/},
      args => ({path:args.path, namespace:name}));
    b.onLoad({filter:/.*/, namespace:name}, args => {
      if (!(args.path in props)) throw new Error('Missing build input: ' + args.path);
      return props[args.path];
    });
  }
});
const wasm = (await readFile(new URL('wasm/forma.wasm', upstream))).toString('base64');
const {outputFiles} = await build({
  entryPoints:[local('./web/worker.js').pathname], bundle:true, write:false,
  target:'chrome100', minify:true, legalComments:'inline',
  plugins:[virtual('forma', {
    './engine.js': {contents: '/** @license Forma — GPL-3.0-or-later; see LICENSE. */\n' + text.slice(start,marker), loader:'js'},
    './wasm.generated.txt': {contents: wasm, loader:'text'}
  })]
});
await build({
  entryPoints:[local('./web/viewer.js').pathname], bundle:true, minify:true,
  target:'chrome100', legalComments:'inline', outfile:new URL('viewer.js', out).pathname,
  plugins:[virtual('worker', {
    './worker.generated.txt': {contents: outputFiles[0].text, loader:'text'}
  })]
});
for (const name of ['index.html','viewer.css']) await copyFile(local('./web/' + name),new URL(name,out));
await copyFile(process.env.FORMA_DEMO || local('./assets-demo/demo.forma'),new URL('demo.forma',out));
await copyFile(new URL('LICENSE',upstream),new URL('LICENSE-forma.txt',out));
await copyFile(local('./node_modules/three/LICENSE'),new URL('LICENSE-three.txt',out));
await writeFile(new URL('SOURCES.txt',out),
  'Forma Viewer and Forma 0.4.2: GPL-3.0-or-later. Three.js: MIT.\n' +
  'https://github.com/wrong-nebula/forma\nhttps://www.npmjs.com/package/forma-3d/v/0.4.2\n' +
  'https://github.com/mrdoob/three.js/tree/r187\n');
