import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire,findPackageJSON} from 'node:module';
import {dirname} from 'node:path';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';

const require=createRequire(import.meta.url);
const micromatch=require('micromatch');
const installed=require.resolve('braces',{paths:[dirname(require.resolve('micromatch'))]});
const braces=require(installed);

test('every locked semver copy includes the range parsing fix for GHSA-rfgr-cjwv-66j6',()=>{
 const {packages}=JSON.parse(readFileSync(new URL('../package-lock.json',import.meta.url)));
 const copies=Object.entries(packages).filter(([path])=>/(^|\/)node_modules\/semver$/.test(path));
 assert.ok(copies.length>0);
 for(const [path,{version}] of copies){
  const [major,minor,patch]=version.split('.').map(Number);
  const safe=major>7 || (major===7 && (minor>8 || (minor===8 && patch>=6))) ||
   (major===6 && (minor>3 || (minor===3 && patch>=2)));
  assert.ok(safe,`${path} needs a patched version of semver`);
 }
});

test('locked and installed minimatch 11 includes the compile-time CPU fix (GHSA-p9q2-3w37-w9wr)',()=>{
 const {packages}=JSON.parse(readFileSync(new URL('../package-lock.json',import.meta.url)));
 const copies=Object.entries(packages).filter(([path])=>/(^|\/)node_modules\/minimatch$/.test(path));
 assert.ok(copies.some(([,entry])=>entry.version.startsWith('11.')));
 for(const [path,{version}] of copies){
  const [major,minor,patch]=version.split('.').map(Number);
  if(major===11)assert.ok(minor>0||(minor===0&&patch>=25),path+' needs patched minimatch');
 }
 const fromEstree=createRequire(findPackageJSON('@typescript-eslint/typescript-estree',import.meta.url));
 const installed=fromEstree('minimatch/package.json').version;
 assert.equal(installed,packages['node_modules/@typescript-eslint/typescript-estree/node_modules/minimatch'].version);
 assert.equal(installed,JSON.parse(readFileSync(new URL('../package.json',import.meta.url))).overrides['@typescript-eslint/typescript-estree'].minimatch);
 const {minimatch}=fromEstree('minimatch');
 assert.equal(minimatch('src/relay.ts','src/**/*.{ts,tsx}'),true);
 assert.equal(minimatch('src/relay.js','src/**/*.{ts,tsx}'),false);
});

test('Terser respects includeSources when composing an input source map',async()=>{
 const {minify}=require('terser');
 const input={version:3,sources:['original.ts'],names:[],mappings:'AAAA',sourcesContent:['// synthetic source marker']};
 for(const includeSources of [false,true]){
  const result=await minify({'bundle.js':'console.log(42);'},{sourceMap:{content:input,includeSources}});
  const map=JSON.parse(result.map);
  assert.deepEqual(map.sources,['original.ts']);
  if(includeSources) assert.deepEqual(map.sourcesContent,['// synthetic source marker']);
  else assert.ok(!result.map.includes('synthetic source marker'));
 }
});

test('Satori uses patched fflate and rejects malformed ZIP64 input within a bounded time',()=>{
 const fflatePath=require.resolve('fflate',{paths:[dirname(require.resolve('satori'))]});
 const {zipSync,unzipSync,strToU8}=require(fflatePath);
 assert.deepEqual(unzipSync(zipSync({'fixture.txt':strToU8('fixture')}))['fixture.txt'],strToU8('fixture'));
 // One ZIP64 central-directory entry declares a sentinel size but has no
 // required ZIP64 extra field. Unpatched z64e() loops beyond the input forever.
 const zip=new Uint8Array(144),view=new DataView(zip.buffer);
 view.setUint32(0,0x02014b50,true);view.setUint32(20,0xffffffff,true);
 view.setUint32(46,0x06064b50,true);view.setUint32(78,1,true);
 view.setUint32(102,0x07064b50,true);view.setUint32(110,46,true);
 view.setUint32(122,0x06054b50,true);view.setUint16(130,1,true);view.setUint32(138,0xffffffff,true);
 const child=spawnSync(process.execPath,['-e',"const assert=require('node:assert/strict');const {unzipSync}=require(process.argv[1]);const zip=new Uint8Array(require('node:fs').readFileSync(0));assert.throws(()=>unzipSync(zip),error=>error.code===13);",fflatePath],{input:zip,timeout:4000,encoding:'utf8'});
 assert.equal(child.error,undefined,'ZIP64 parsing must terminate before the deadline');
 assert.equal(child.status,0,child.stderr);
});

test('both installed Miniflare paths retain HTTP 421 with no Location for alias POST',async()=>{
 for(const parent of ['@cloudflare/vite-plugin','wrangler']){
  const manifest=findPackageJSON(parent,import.meta.url);
  const fromParent=createRequire(manifest);
  const declared=fromParent(manifest).dependencies;
  const entry=fromParent.resolve('miniflare');
  const fromMiniflare=createRequire(entry);
  const {version,dependencies}=fromMiniflare('miniflare/package.json');
  assert.equal(version,declared.miniflare,`${parent} must load its pinned Miniflare`);
  for(const [load,requested] of [[fromParent,declared.ws],[fromMiniflare,dependencies.ws]]){
   if(requested) assert.equal(load('ws/package.json').version,['8.21.0','8.23.0','8.23.1'].includes(requested)?'8.23.4':requested,`${parent} must retain compatible ws`);
  }
  const expectedUndici=dependencies.undici==='7.29.0'?'7.30.1':dependencies.undici;
  assert.equal(fromMiniflare('undici/package.json').version,expectedUndici,`Miniflare ${version} must load its compatible Undici`);
  const {Miniflare,convertV4MiniflareOptions}=await import(pathToFileURL(entry));
  const mf=new Miniflare(convertV4MiniflareOptions({modules:true,script:`
   const deliveries=[];
   export default {async fetch(request){
    if(request.method==='GET')return Response.json(deliveries);
    deliveries.push({method:request.method,url:request.url,length:request.headers.get('content-length'),
     bytes:Array.from(new Uint8Array(await request.arrayBuffer()))});
    return new Response("Misdirected request",{status:421});
   }};
  `}));
  try{
   const response=await mf.dispatchFetch('https://alias.test/',{method:'POST',body:'{}',redirect:'manual'});
   assert.equal(response.status,421);assert.equal(response.headers.get('location'),null);
   assert.equal(await response.text(),'Misdirected request');
   // Only the two pinned legacy builds stream the body without a known length.
   const streamed=['5.20260926.0-alpha','5.20260907.0-alpha'].includes(version);
   const delivery={method:'POST',url:'https://alias.test/',length:streamed?null:'2',bytes:[123,125]};
   const observed=await mf.dispatchFetch('https://alias.test/');
   assert.deepEqual(await observed.json(),streamed?[delivery]:[delivery,delivery],`HTTP 421 deliveries in Miniflare ${version}`);
  }finally{await mf.dispose();}
 }
});

test('sharp binary license decisions stay limited to reviewed package versions and licenses',()=>{
 const lock=JSON.parse(readFileSync(new URL('../package-lock.json',import.meta.url)));
 const workflow=readFileSync(new URL('../.github/workflows/dependency-review.yml',import.meta.url),'utf8');
 const approved=[...workflow.matchAll(/pkg:npm\/(\S+)@(\S+?)(?:,|\s|$)/g)].map(([,name,version])=>({name,version}));
 assert.equal(approved.length,14);
 assert.equal(new Set(approved.map(({name})=>name)).size,14);
 for(const {name,version} of approved){
  assert.match(name,/^@img\/sharp-(?:libvips-(?:darwin-(?:arm64|x64)|linux-(?:arm|arm64|ppc64|riscv64|s390x|x64)|linuxmusl-(?:arm64|x64))|wasm32|win32-(?:arm64|ia32|x64))$/);
  assert.equal(version,name.includes('libvips-')?'1.3.5':'0.35.6');
  const copies=Object.entries(lock.packages).filter(([path])=>path===`node_modules/${name}`||path.endsWith(`/node_modules/${name}`));
  assert.ok(copies.length>0);
  for(const [,metadata] of copies){
   assert.equal(metadata.version,version);
   assert.equal(metadata.license,name.includes('libvips-')?'LGPL-3.0-or-later':name.endsWith('wasm32')?'Apache-2.0 AND LGPL-3.0-or-later AND MIT':'Apache-2.0 AND LGPL-3.0-or-later');
  }
 }
 assert.match(workflow,/fail-on-severity: high/);
 assert.match(workflow,/fail-on-scopes: runtime, development, unknown/);
 assert.doesNotMatch(workflow,/(?:license-check|vulnerability-check):\s*false|warn-only:\s*true|allow-ghsas:/);
 assert.doesNotMatch(workflow.match(/allow-licenses:([^\n]+)/)[1],/LGPL/);
});

test('sharp converts a relay-cover SVG to a correctly sized JPEG',async()=>{
 const {default:sharp}=await import('sharp');
 const svg=Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="32" height="16"><rect width="32" height="16" fill="#557799"/></svg>');
 const jpeg=await sharp(svg).resize(16,8).jpeg().toBuffer();
 const {format,width,height}=await sharp(jpeg).metadata();
 assert.deepEqual([format,width,height],['jpeg',16,8]);
});

test('installed glob dependency uses the reviewed local fork',()=>{
 const {packages}=JSON.parse(readFileSync(new URL('../package-lock.json',import.meta.url)));
 // Runtime resolution can silently fall back to the root fork past a broken nested link.
 for(const [path,entry] of Object.entries(packages)){
  if(path.endsWith('node_modules/braces'))assert.equal(entry.resolved,'vendor/braces',path);
 }
 const metadata=JSON.parse(readFileSync(new URL('../vendor/braces/package.json',import.meta.url)));
 assert.equal(metadata.name,'@opentaskrelay/braces');
 assert.equal(metadata.version,'3.0.3-otr.1');
 assert.equal(braces,require('../vendor/braces'));
});

test('reported deeply nested patterns fail with bounded syntax errors in every public path',()=>{
 const pattern='{'.repeat(4000)+'a,b'+'}'.repeat(4000);
 assert.ok(pattern.length<10000);
 for(const operation of [braces,braces.parse,braces.compile,braces.expand,braces.stringify]){
  assert.throws(()=>operation(pattern),error=>error instanceof SyntaxError && /nesting depth/.test(error.message));
 }
 assert.throws(()=>braces.parse('('.repeat(4000)+'x'+')'.repeat(4000)),SyntaxError);
 assert.throws(()=>micromatch.braces(pattern),SyntaxError);
 assert.doesNotThrow(()=>micromatch(['a.js'],pattern));
});

test('caller-supplied recursive or deeply nested ASTs cannot bypass the guard',()=>{
 let node={type:'text',value:'x'};
 for(let i=0;i<4000;i++)node={type:'brace',nodes:[node]};
 const cycle={type:'root',nodes:[]};cycle.nodes.push(cycle);
 for(const operation of [braces.compile,braces.expand,braces.stringify]){
  assert.throws(()=>operation(node),SyntaxError);
  assert.throws(()=>operation(cycle),SyntaxError);
 }
});

test('normal glob patterns, ranges, escapes and parsed ASTs retain their results',()=>{
 assert.deepEqual(micromatch(['src/a.ts','src/b.tsx','src/c.js'],'src/*.{ts,tsx}'),['src/a.ts','src/b.tsx']);
 assert.deepEqual(braces.expand('file-{1..3}.{ts,js}'),['file-1.ts','file-1.js','file-2.ts','file-2.js','file-3.ts','file-3.js']);
 assert.equal(braces.compile('a/{b,c}/d'),'a/(b|c)/d');
 const ast=braces.parse('a/{b,c}/d');
 assert.equal(braces.stringify(ast),'a/{b,c}/d');
 assert.deepEqual(braces.expand(ast),['a/b/d','a/c/d']);
 assert.doesNotThrow(()=>braces.compile('{'.repeat(100)+'x'+'}'.repeat(100)));
 assert.doesNotThrow(()=>braces.compile('"'+ '{'.repeat(4000)+'"'));
});

test('TypeScript-ESLint scoped matcher preserves default-project file selection',()=>{
 const parserPath=dirname(require.resolve('@typescript-eslint/typescript-estree/package.json'));
 const {minimatch}=require(require.resolve('minimatch',{paths:[parserPath]}));
 for(const [file,pattern,expected] of [
  ['eslint.config.mjs','*.mjs',true],
  ['.config.ts','*.ts',true],
  ['src/index.ts','*.ts',false],
  ['src/index.ts','src/*.ts',true],
  ['src/index.js','src/*.ts',false],
  ['src/nested/index.ts','src/*.ts',false],
  ['config/test.ts','{config,scripts}/*.ts',true],
 ]) assert.equal(minimatch(file,pattern,{dot:true}),expected,`${file} against ${pattern}`);
 // ESLint's older function-export consumer must keep its compatible major.
 const legacy=require(require.resolve('minimatch',{paths:[dirname(require.resolve('eslint/package.json'))]}));
 assert.equal(typeof legacy,'function');
 assert.equal(legacy('src/index.js','**/*.js'),true);
});
