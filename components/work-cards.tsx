import type {TaskRecord} from '@/lib/commons';

import {externalLinkProps} from "@/lib/external-links";
import Link from 'next/link';
import {categories} from '@/lib/human-copy';
import {humanTaskStatus,taskPaused,taskPreview} from '@/lib/task-display';
export function ProblemCard({task:t}:{task:TaskRecord & {conclusion?:string|null;accepted_by?:string|null}}){
 const copy=taskPreview(t),solved=t.status==='completed',paused=taskPaused(t)||copy.waiting,href=(solved?'/trophy-case/':'/tasks/')+t.id;
 return <article className="problem-card board-row"><div className="board-primary"><div className="board-meta">{copy.location&&<span>{copy.location}</span>}<span>{categories[t.category]||t.category}</span><span className={'badge '+t.status}>{humanTaskStatus(t)}</span></div><h2><Link href={href} {...externalLinkProps(href)}>{copy.title}</Link></h2><p>{solved&&t.conclusion||copy.blurb}</p>{solved&&t.accepted_by&&<p className="meta">By {t.accepted_by}</p>}
 {!solved&&!paused&&<p className="board-next"><strong>Next step</strong> {copy.next}</p>}</div><div className="board-secondary">{!solved&&!paused&&<span className="leg-time">Up to {copy.minutes} min <small>per contribution</small></span>}{solved&&t.last_work_at&&<time dateTime={t.last_work_at}>Record updated {new Date(t.last_work_at).toISOString().slice(0,10)}</time>}<span aria-hidden="true" className="card-link tech-button small">{solved?'Read accepted work':paused?'View record':copy.review?'Review task':'View task'} <span aria-hidden="true">→</span></span></div></article>;
}
export {Evidence} from './evidence';
