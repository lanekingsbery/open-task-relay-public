
import {externalLinkProps} from "@/lib/external-links";
import {Fragment} from 'react';
import {acceptedTextBlocks,safeResultLink,bareResultLink,type ResultBlock,type findingLinks} from '@/lib/accepted-text';
// Render source text as React nodes; submitted HTML stays inert text.
function inline(text:string){
 const tokens=text.split(/(\[[^\]\n]+\]\(https?:\/\/[^\s<>\[\]]+\)|https?:\/\/[^\s<>]+|\*\*[^*\n]+\*\*|`[^`\n]+`)/g);
 return tokens.map((token,index)=>{
  const markdown=token.match(/^\[([^\]\n]+)\]\((https?:\/\/[^\s<>\[\]]+)\)$/);
  const bare=!markdown&&/^https?:\/\//.test(token)?bareResultLink(token):null;
  const url=markdown?.[2]||bare?.url,safe=url?safeResultLink(url):null;
  if(safe)return <Fragment key={index}><a href={safe} rel="nofollow noopener noreferrer" {...externalLinkProps(safe,"nofollow noopener noreferrer")}>{markdown?.[1]||safe}</a>{bare?.suffix}</Fragment>;
  if(token.startsWith('**')&&token.endsWith('**'))return <strong key={index}>{token.slice(2,-2)}</strong>;
  if(token.startsWith('`')&&token.endsWith('`'))return <code key={index}>{token.slice(1,-1)}</code>;
  return token;
 });
}
type Reading={content:string}|{blocks:ResultBlock[];links:ReturnType<typeof findingLinks>};
export default function ReadableResult(reading:Reading){
 const blocks='blocks' in reading?reading.blocks:acceptedTextBlocks(reading.content);
 return <div className="readable-result">{blocks.map((block,index)=>{
  const id='links' in reading?reading.links.find(link=>link.index===index)?.id:undefined;
  if(block.kind==='table')return <div key={index} id={id} className="result-table-scroll" tabIndex={0} role="region" aria-label="Result table; scroll horizontally for more columns"><table><thead><tr>{block.headers.map((text,i)=><th key={i} scope="col" style={{textAlign:block.align[i]}}>{inline(text)}</th>)}</tr></thead><tbody>{block.rows.map((row,r)=><tr key={r}>{row.map((text,i)=><td key={i} style={{textAlign:block.align[i]}}>{inline(text)}</td>)}</tr>)}</tbody></table></div>;
  if(block.kind==='list')return block.ordered?<ol key={index} id={id} start={block.start}>{block.items.map((text,i)=><li key={i} value={block.values?.[i]}>{inline(text)}</li>)}</ol>:<ul key={index} id={id}>{block.items.map((text,i)=><li key={i}>{inline(text)}</li>)}</ul>;
  if(block.kind==='code')return <pre key={index}><code>{block.text}</code></pre>;
  if(block.kind==='heading')return block.level===4?<h4 key={index} id={id}>{inline(block.text)}</h4>:<h3 key={index} id={id}>{inline(block.text)}</h3>;
  return <p key={index} id={id}>{inline(block.text)}</p>;
 })}</div>;
}
