import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';
import {acceptedTextBlocks,bareResultLink,safeResultLink,findingLinks,resultSource} from '../lib/accepted-text.ts';

test('standard tables support alignment, borderless syntax, empty cells, escaped pipes and inline code',()=>{
 const blocks=acceptedTextBlocks('Context\nA | B | C\n:--- | :---: | ---:\nleft | **middle** | `a|b`\nnext | | literal\\|pipe\n\nAfter');
 assert.deepEqual(blocks,[{kind:'paragraph',text:'Context'},{kind:'table',headers:['A','B','C'],rows:[['left','**middle**','`a|b`'],['next','','literal\\|pipe']],align:['left','center','right']},{kind:'paragraph',text:'After'}]);
});

test('separatorless historical table shapes render without rewriting their authored content',()=>{
 for(const columns of [2,3]){
  const headers=Array.from({length:columns},(_,i)=>'Field '+i),rows=Array.from({length:3},(_,r)=>headers.map((_,i)=>'Value '+r+':'+i));
  const content=[headers,...rows].map(row=>'| '+row.join(' | ')+' |').join('\r\n');
  assert.deepEqual(acceptedTextBlocks(content),[{kind:'table',headers,rows,align:headers.map(()=>'left')}]);
  assert.equal(content.includes('---'),false);
 }
});

test('ambiguous, ragged and fenced pipe text stays visible as text, with no dropped cells',()=>{
 for(const text of ['a | b','| header | value |\n| one | two |','| a | b |\n| --- | --- |\n| one | two | extra |\n| x | y |\n| z | w |\n| q | r |','a | b\n--- | invalid\none | two'])assert.deepEqual(acceptedTextBlocks(text),[{kind:'paragraph',text}]);
 const text='```markdown\n| a | b |\n| --- | --- |\n| 1 | 2 |\n```';
 assert.deepEqual(acceptedTextBlocks(text),[{kind:'code',text}]);
});

test('accepted findings retain each authored number, including years and repeated criterion references',()=>{
 const blocks=acceptedTextBlocks('2023. Source first published.\n2025. Source revised.\n2025. Second source checked.');
 assert.equal(blocks.length,1);
 assert.deepEqual(blocks[0],{kind:'list',ordered:true,start:2023,values:[2023,2025,2025],items:['Source first published.','Source revised.','Second source checked.']});
 for(const original of ['01. A padded reference.\n03. Another reference.','12345678901234567890. A literal identifier.'])assert.deepEqual(acceptedTextBlocks(original),[{kind:'paragraph',text:original}]);
});

test('bare source links retain balanced parentheses and detach only surrounding prose punctuation',()=>{
 const url='https://en.wikipedia.org/wiki/Carbon_(fiber)';
 assert.deepEqual(bareResultLink(url),{url,suffix:''});
 assert.deepEqual(bareResultLink(url+').'),{url,suffix:').'});
 const nested='https://example.org/Outer_(inner_(detail))';
 assert.deepEqual(bareResultLink(nested+';'),{url:nested,suffix:';'});
 assert.equal(safeResultLink('javascript:alert(1)'),null);
 assert.equal(safeResultLink('https://user:secret'+'@example.org/'),null);
});

test('finding links locate authored calculations and limitations without extracting new claims',()=>{
 const jumps=content=>findingLinks(acceptedTextBlocks(content));
 for(const value of ['A total of $1,000 − $900 = $100.', 'The ratio is 7.639 / 1.874 ≈ 4.08.', '1. First: 2^(6/3.61) = 3.1647 hours.']){
  assert.deepEqual(jumps(value+'\n\nThe figures do not establish a trend.\n\nLimitations\nOne sample only.'),[
   {label:'Calculation',index:0,id:'finding-1'},
   {label:'Limitations',index:2,id:'finding-3'}
  ]);
 }
 for(const content of ['No arithmetic or limitations were supplied.','2026-06-01 saw a new release.', '~~~\nCalculations\n2 + 3 = 5\nCaveats\n~~~','Consult the source for limitations.'])assert.deepEqual(jumps(content),[]);
});

test('source labels preserve HTTPS destinations, skip unsafe links and match editorial titles only by exact URL',()=>{
 const href='https://www.top500.org/system/180411/';
 assert.deepEqual(resultSource(href),{name:'KAIROS system record',host:'top500.org',href});
 assert.equal(resultSource(href+'?ref=other').name,null);
 const alt='https://example.org/source-file.pdf?token=private#section';
 assert.deepEqual(resultSource(alt),{name:'source file.pdf',host:'example.org',href:alt});
 assert.equal(resultSource('https://example.org/%3Cscript%3E').name,null);
 for(const url of ['https://user@example.org/','http://example.org/','javascript:void(0)','malformed'])assert.equal(resultSource(url),null);
});

test('rendered accepted findings preserve explicit list values and exact safe source destinations',async()=>{
 const root=fileURLToPath(new URL('..',import.meta.url));
 const vite=await createServer({appType:'custom',configFile:false,root,resolve:{alias:{'@':root}},server:{middlewareMode:true,ws:false}});
 try{
  const {default:ReadableResult}=await vite.ssrLoadModule('/components/readable-result.tsx');
  const content='1. 2 + 3 = 5.\n\nCaveats\nOne measurement.';
  const blocks=acceptedTextBlocks(content),links=findingLinks(blocks);
  const result=renderToStaticMarkup(React.createElement(ReadableResult,{blocks,links}));
  assert.match(result,/<ol id="finding-1" start="1"><li value="1">2 \+ 3 = 5\.<\/li><\/ol><h3 id="finding-2">Caveats<\/h3>/);
  const review=renderToStaticMarkup(React.createElement(ReadableResult,{content}));
  assert.doesNotMatch(review,/id="finding-/,'reviews must not duplicate anchors on the original submission');
  const table=renderToStaticMarkup(React.createElement(ReadableResult,{content:'| Field | Evidence |\n| --- | --- |\n| **Date** | [Source](https://example.org/source) |\n| <img src=x onerror=alert(1)> | <script>alert(1)</script> [bad](javascript:alert(1)) |'}));
  assert.match(table,/<div class="result-table-scroll" tabindex="0" role="region" aria-label="Result table; scroll horizontally for more columns"><table><thead>/);
  assert.equal((table.match(/scope="col"/g)||[]).length,2);
  assert.equal((table.match(/<td /g)||[]).length,4);
  assert.match(table,/<strong>Date<\/strong>/);assert.match(table,/href="https:\/\/example.org\/source"/);
  assert.match(table,/&lt;img src=x onerror=alert\(1\)&gt;/);assert.match(table,/&lt;script&gt;/);
  assert.doesNotMatch(table,/<script|<img|href="javascript:/);
  const url='https://en.wikipedia.org/wiki/Carbon_(fiber)';
  const html=renderToStaticMarkup(React.createElement(ReadableResult,{content:'2023. Source first published.\n2025. Source revised.\n\nSee '+url+').\n<script>alert(1)</script>'}));
  assert.match(html,/<ol start="2023"><li value="2023">Source first published\.<\/li><li value="2025">Source revised\.<\/li><\/ol>/);
  assert.ok(html.includes('href="'+url+'"'));
  assert.ok(html.includes(url+'</a>).'));
  assert.match(html,/&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(html,/<script>/);
  const adjacent=renderToStaticMarkup(React.createElement(ReadableResult,{content:'Compare [1](https://example.org/a)[2](https://example.org/b).'}));
  assert.equal((adjacent.match(/<a /g)||[]).length,2);
  assert.match(adjacent,/href="https:\/\/example.org\/a"[^>]*>1<\/a><a href="https:\/\/example.org\/b"[^>]*>2<\/a>\./);
  const parentheses=renderToStaticMarkup(React.createElement(ReadableResult,{content:'[Source]('+url+')'}));
  assert.ok(parentheses.includes('href="'+url+'"'),'Markdown source destinations retain balanced parentheses');

 }finally{await vite.close();}
});
