import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,writeFileSync,rmSync,mkdirSync,symlinkSync,readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const exporter=fileURLToPath(new URL('../scripts/export-source.py',import.meta.url));
const python=process.env.PYTHON||'python3';
function run(script,args){return spawnSync(python,[script,...args],{encoding:'utf8'})}
function fixture(fn){const tmp=mkdtempSync(join(tmpdir(),'otr-publication-test-'));try{
 const tree=join(tmp,'source'),r=run(exporter,['--output',tree]);assert.equal(r.status,0,r.stderr);
 return fn(tree,tmp);
}finally{rmSync(tmp,{recursive:true,force:true})}}
const check=tree=>run(exporter,['--check','--tree',tree]);
function snapshot(root){const result={};for(const path of readdirSync(root,{recursive:true,withFileTypes:true}))if(path.isFile()){
 const full=join(path.parentPath,path.name);result[full.slice(root.length+1)]=readFileSync(full).toString('base64');
}return result}

test('isolated tree is complete, neutral and reproducible from its own source',()=>fixture((tree,tmp)=>{
 assert.equal(check(tree).status,0);
 const manifest=JSON.parse(readFileSync(join(tree,'publication/manifest.json')));
 const published=snapshot(tree);
 for(const path of manifest.privateFiles)assert.equal(Object.hasOwn(published,path),false,path);
 const second=join(tmp,'second');const result=run(join(tree,'scripts/export-source.py'),['--output',second]);
 assert.equal(result.status,0,result.stderr);assert.deepEqual(snapshot(second),snapshot(tree));
 for(const target of [tree,second]){const r=run(join(target,'scripts/export-source.py'),[]);assert.equal(r.status,0,r.stderr)}
 const archive=readFileSync(join(tree,'public/source/opentaskrelay-source.tar'));
 assert.deepEqual(archive,readFileSync(join(second,'public/source/opentaskrelay-source.tar')));
 const checksum=JSON.parse(readFileSync(join(tree,'public/source/checksum.json'),'utf8'));
 assert.equal(checksum.size_bytes,archive.length);
}));

test('missing required fixture and notices fail without Git',()=>{
 for(const path of ['tests/fixtures/owner-acceptances.synthetic.json','LICENSE'])fixture(tree=>{
  rmSync(join(tree,path));const result=check(tree);assert.notEqual(result.status,0);assert.match(result.stderr,/Required/);
 });
});

test('unlisted operational, environment and generated files fail tree checks',()=>{
 for(const path of ['docs/CLOUDFLARE.md','.env','wrangler.jsonc','dist/accidental.js','node_modules/accidental.txt'])fixture(tree=>{
  mkdirSync(join(tree,path,'..'),{recursive:true});writeFileSync(join(tree,path),'synthetic local sentinel');
  assert.notEqual(check(tree).status,0,path);
 });
});

test('symlink files and parents are rejected, not followed',()=>fixture((tree,tmp)=>{
 const fixturePath=join(tree,'tests/fixtures/owner-acceptances.synthetic.json');rmSync(fixturePath);
 const outside=join(tmp,'outside.json');writeFileSync(outside,'[]');symlinkSync(outside,fixturePath);
 assert.notEqual(check(tree).status,0);
 rmSync(join(tree,'tests/fixtures'),{recursive:true});symlinkSync(tmp,join(tree,'tests/fixtures'));
 assert.notEqual(check(tree).status,0);
}));

test('missing test modules and fixture references are rejected',()=>{
 for(const extra of ['\nimport '+JSON.stringify('./missing-public-module.mjs')+';\n','\nnew URL('+JSON.stringify('./fixtures/missing.json')+',import.meta.url);\n'])fixture(tree=>{
  const path=join(tree,'tests/reliability.test.mjs');writeFileSync(path,readFileSync(path,'utf8')+extra);
  assert.notEqual(check(tree).status,0);
 });
});

test('credential diagnostics never disclose matched values',()=>fixture(tree=>{
 const sentinel='gh'+'p_'+'Z'.repeat(40),path=join(tree,'README.md');
 writeFileSync(path,readFileSync(path,'utf8')+'\n'+sentinel);
 const result=check(tree);assert.notEqual(result.status,0);assert.match(result.stderr,/Possible credential/);
 assert.ok(!(result.stdout+result.stderr).includes(sentinel));
}));

test('operational overrides cannot sneak into an exported tree',()=>fixture(tree=>{
 const path=join(tree,'lib/operational-decisions.ts');writeFileSync(path,readFileSync(path,'utf8')+'\n// unexpected operational payload\n');
 assert.notEqual(check(tree).status,0);
}));

test('action pin updates must remain synchronized with the publication default',()=>fixture(tree=>{
 const workflow=join(tree,'.github/workflows/ci.yml');
 const template=join(tree,'publication/defaults/ci.yml.txt');
 const updated=readFileSync(workflow,'utf8').replace(/actions\/checkout@[a-f0-9]{40}/,'actions/checkout@'+'a'.repeat(40));
 assert.notEqual(updated,readFileSync(workflow,'utf8'));
 writeFileSync(workflow,updated);
 const mismatch=check(tree);assert.notEqual(mismatch.status,0);
 assert.match(mismatch.stderr,/publication\/defaults\/ci.yml.txt/);
 writeFileSync(template,updated);
 assert.equal(check(tree).status,0);
}));


test('environment examples cannot acquire active values',()=>fixture(tree=>{
 const path=join(tree,'.env.example');writeFileSync(path,'EXAMPLE_KEY=synthetic-value\n');
 const result=check(tree);assert.notEqual(result.status,0);assert.match(result.stderr,/Environment example/);
}));

test('ownership filenames cannot leak through exclusions, source, or diagnostics',()=>{
 const synthetic='a'.repeat(32),name='public/'+synthetic+'.txt';
 for(const target of ['exclusion','source','unlisted'])fixture(tree=>{
  if(target==='exclusion'){
   const path=join(tree,'publication/manifest.json'),manifest=JSON.parse(readFileSync(path));
   manifest.privateFiles.push(name);writeFileSync(path,JSON.stringify(manifest));
  }else if(target==='source'){
   const path=join(tree,'README.md');writeFileSync(path,readFileSync(path,'utf8')+'\n'+name);
  }else writeFileSync(join(tree,name),synthetic);
  const result=check(tree);assert.notEqual(result.status,0);
  assert.ok(!(result.stdout+result.stderr).includes(synthetic));
 });
});

test('IndexNow artifacts are rejected even when explicitly allowlisted',()=>{
 for(const name of ['public/indexnow/ownership.txt','public/indexnow-verification.txt','public/synthetic-indexnow-key.txt'])fixture(tree=>{
  const path=join(tree,'publication/manifest.json'),manifest=JSON.parse(readFileSync(path));
  manifest.files.push(name);writeFileSync(path,JSON.stringify(manifest));
  mkdirSync(join(tree,name,'..'),{recursive:true});writeFileSync(join(tree,name),'synthetic-indexnow-key');
  assert.notEqual(check(tree).status,0);
 });
});

test('operational ignores preserve migration, configuration, and public text source',()=>fixture(tree=>{
 const git=(args,input)=>spawnSync('git',['-C',tree,...args],{encoding:'utf8',input});
 assert.equal(git(['init','--quiet']).status,0);
 const ignored=['private.key','backups/export.sql','backup.sql','export-production.sql','production.sql','backup.sql.gz','database.db.bak','state.sqlite3','wrangler.production.jsonc','wrangler.toml','wrangler.staging.json','.secrets','scripts/registry/indexnow.json','public/indexnow/ownership.txt','public/'+('b'.repeat(32))+'.txt'];
 for(const name of ignored)assert.equal(git(['check-ignore','--no-index','-q','--',name]).status,0,'Expected operational artifact to be ignored');
 for(const name of ['wrangler.local.jsonc','drizzle/0000_nice_pandemic.sql','scripts/schema.sql','db/schema.ts','public/robots.txt','public/human-readable-notes.txt'])assert.equal(git(['check-ignore','--no-index','-q','--',name]).status,1,name);
}));

// Model both filesystem layouts and Git success/failure without creating any
// repositories, commits or worktrees. Only the read-only Git subprocess is mocked.
for(const layout of ['directory','file'])test('Git '+layout+' metadata is allowed only at the validated root',()=>fixture(tree=>{
 const script=String.raw`
import sys
from pathlib import Path
from subprocess import CalledProcessError
from unittest import TestCase
from unittest.mock import patch
source, root, layout = Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3]
ns = {'__file__': str(source), '__name__': 'publication_regression'}
exec(compile(source.read_text(), str(source), 'exec'), ns)
metadata = root / '.git'
if layout == 'directory':
    metadata.mkdir()
    (metadata / 'config').write_text('synthetic metadata')
else:
    metadata.write_text('gitdir: ../synthetic-worktree-metadata\n')
case = TestCase()
with patch.object(ns['subprocess'], 'check_output', return_value=b'') as git:
    files = ns['check_tree'](root, True)
    case.assertNotIn('.git', files)
    git.assert_called_once_with(['git', '-C', str(root), 'ls-files', '--cached', '-z'])
    with case.assertRaises(ValueError):
        ns['check_tree'](root, False)
    for name in ['.unexpected', 'tests/.git']:
        extra = root / name
        extra.write_text('synthetic unlisted file')
        with case.assertRaises(ValueError):
            ns['check_tree'](root, True)
        extra.unlink()
with patch.object(ns['subprocess'], 'check_output', side_effect=CalledProcessError(128, 'git')):
    with case.assertRaises(CalledProcessError):
        ns['check_tree'](root, True)
with patch.object(ns['subprocess'], 'check_output', return_value=b'dist/accidental.js\0'):
    with case.assertRaises(ValueError):
        ns['check_tree'](root, True)
if layout == 'directory':
    (metadata / 'config').unlink()
    metadata.rmdir()
else:
    metadata.unlink()
metadata.symlink_to(root / 'LICENSE')
with patch.object(ns['subprocess'], 'check_output') as git:
    with case.assertRaises(ValueError):
        ns['check_tree'](root, True)
    git.assert_not_called()
`;
 const result=spawnSync(python,['-c',script,exporter,tree,layout],{encoding:'utf8'});
 assert.equal(result.status,0,result.stderr);
}));

test('the reviewed typeface cannot be replaced by arbitrary binary data',()=>fixture(tree=>{
 const font=join(tree,'public/brand/fraunces-bold.ttf');
 const data=readFileSync(font);data[data.length-1]^=1;writeFileSync(font,data);
 const result=check(tree);assert.notEqual(result.status,0);assert.match(result.stderr,/Unexpected font contents/);
}));

test('the reviewed Cuba classroom cover is not interchangeable with another JPEG',()=>fixture(tree=>{
 const cover=join(tree,'public/brand/cuba-school-access.jpg');
 const data=readFileSync(cover);data[data.length-1]^=1;writeFileSync(cover,data);
 const result=check(tree);assert.notEqual(result.status,0);assert.match(result.stderr,/Unexpected reviewed cover contents/);
}));

test('the relay artwork registry rejects replaced JPEGs and reuse across tasks',()=>fixture(tree=>{
 const registryPath=join(tree,'lib/relay-cover-registry.json');
 const registry=JSON.parse(readFileSync(registryPath,'utf8'));
 const originals=Object.entries(registry).filter(([,item])=>item.sha256);
 const [id,art]=originals[0],file=join(tree,'public','brand','relay-covers',id+'.'+art.sha256.slice(0,12)+'.jpg');
 const bytes=readFileSync(file),modified=Buffer.from(bytes);modified[100]^=1;writeFileSync(file,modified);
 assert.match(check(tree).stderr,/Unexpected reviewed relay artwork contents/);
 writeFileSync(file,bytes);
 const [other]=originals[1];registry[other]={...art};
 writeFileSync(registryPath,JSON.stringify(registry));
 assert.match(check(tree).stderr,/Invalid or repeated artwork digest/);
}));

test('archival SVG format permits shapes and internal gradients but no active or remote SVG',()=>{
 const code=[
  "import importlib.util",
  "spec=importlib.util.spec_from_file_location(\"exporter\",\"scripts/export-source.py\")",
  "m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)",
  "def svg(inside): return b'<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"1200\" height=\"630\">'+inside+b'</svg>'",
  "m.check_relay_vector(\"fixture.svg\",svg(b'<defs><linearGradient id=\"ok\"><stop offset=\"0\" stop-color=\"black\"/></linearGradient></defs><rect fill=\"url(#ok)\"/>'))",
  "for bad in [b'<image href=\"https://example.org/a.png\"/>',b'<script/>',b'<rect onload=\"stop()\"/>',b'<rect fill=\"url(//example.org/a.png)\"/>',b'<rect fill=\"url(#missing)\"/>',b'<rect style=\"fill: red\"/>',b'<!DOCTYPE bad []>']:",
  " try: m.check_relay_vector(\"fixture.svg\",svg(bad))",
  " except ValueError: continue",
  " raise AssertionError(\"unexpected SVG accepted\")"
].join('\n');
 const result=spawnSync(python,['-c',code],{encoding:'utf8'});
 assert.equal(result.status,0,result.stderr);
});



test('older source snapshots may omit the registry only when no relay-cover files are present',()=>{
 const pythonCode=[
  'import importlib.util',
  'spec=importlib.util.spec_from_file_location("exporter", "scripts/export-source.py")',
  'm=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)',
  'assert m.checked_relay_covers({})=={}',
  'try:',
  ' m.checked_relay_covers({"public/brand/relay-covers/unregistered.jpg":b""})',
  'except ValueError as e:',
  ' assert "requires an approved registry" in str(e)',
  'else:',
  ' raise AssertionError("unregistered art file should be rejected")',
 ].join('\n');
 const result=spawnSync(python,['-c',pythonCode],{encoding:'utf8'});
 assert.equal(result.status,0,result.stderr);
});
