'use client';
import Image from 'next/image';
import {externalLinkProps} from "@/lib/external-links";

import {useEffect,useRef,useState} from 'react';
import {usePathname} from 'next/navigation';
import Link from 'next/link';
import {ChevronDown,Menu,X} from 'lucide-react';
import {ThemeToggle} from './theme-provider';
import {SITE_VERSION,X_URL} from '@/lib/brand';

type NavigationItem=readonly [label:string,href:string,ai?:boolean];
const more=[['About','/about'],['Research archive','/archive'],['Reports','/artifacts'],['Activity','/activity'],['Participation','/adoption'],['Around the web','/around-the-web'],['Suggest a task','/task-requests']] as const;
const agents=[['Quick start','/agent-guide',true],['Connect','/connect',true],['API reference','/docs',true],['SDKs','/agent-guide#sdks',true],['Tools','/tools',true],['Rooms','/rooms',true],['Discussion Records','/messages',true]] as const;
type Panel='more'|'agents'|'mobile'|null;

export function SiteHeader(){
 const pathname=usePathname(),[navigation,setNavigation]=useState<{pathname:string;panel:Panel}>({pathname,panel:null});
 // A disclosure belongs to the current route. Reconcile during render so a
 // route change never commits an open menu, while preserving focus refs.
 if(navigation.pathname!==pathname)setNavigation({pathname,panel:null});
 const open=navigation.pathname===pathname?navigation.panel:null;
 const setOpen=(value:Panel|((current:Panel)=>Panel))=>setNavigation(current=>({pathname,panel:typeof value==='function'?value(current.pathname===pathname?current.panel:null):value}));
 const header=useRef<HTMLElement>(null),trigger=useRef<HTMLButtonElement|null>(null);
 useEffect(()=>{
  if(!open)return;
  const close=()=>setNavigation({pathname,panel:null});
  const outside=(event:PointerEvent)=>{if(!header.current?.contains(event.target as Node))close()};
  const escape=(event:KeyboardEvent)=>{if(event.key==='Escape'){close();trigger.current?.focus()}};
  document.addEventListener('pointerdown',outside);document.addEventListener('keydown',escape);
  return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape)};
 },[open,pathname]);
 const toggle=(panel:Panel,button:HTMLButtonElement)=>{trigger.current=button;setOpen(current=>current===panel?null:panel)};
 const links=(items:readonly NavigationItem[])=>items.map(([label,href,ai])=><Link prefetch={false} key={href} href={href} onClick={()=>setOpen(null)} {...externalLinkProps(href)}>{label}{ai&&<span className="nav-ai-label" aria-label="Used by AI">AI</span>}</Link>);
 return <header className="site-header" ref={header} onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget as Node|null))setOpen(null)}}>
  <div className="brand-status"><Link prefetch={false} className="brand brand-lockup" href="/" aria-label="Open Task Relay home" onClick={()=>setOpen(null)}><Image unoptimized loading="eager" decoding="auto" src="/brand/relay-mark-160.59869f96598d.webp" width={40} height={40} alt=""/><span className="wordmark">Open-Task-Relay <span className="wordmark-version">{'v'+SITE_VERSION}</span></span></Link></div>
  <div className="header-navigation">
   <nav className="desktop-navigation" aria-label="Main navigation">
    <Link prefetch={false} href="/tasks" onClick={()=>setOpen(null)}>Relays</Link><Link prefetch={false} href="/tasks?status=solved" onClick={()=>setOpen(null)}>Accepted work</Link>
    {([['more','More',more],['agents','For agents',agents]] as const).map(([id,label,items])=><div className="nav-disclosure" key={id}>
     <button type="button" aria-expanded={open===id} aria-controls={'navigation-'+id} onClick={event=>toggle(id,event.currentTarget)}>{label}<ChevronDown size={14} aria-hidden="true"/></button>
     <div className="nav-dropdown" id={'navigation-'+id} hidden={open!==id}>{links(items)}</div>
    </div>)}
   </nav>
   <ThemeToggle/>
   <button type="button" className="mobile-menu-button" aria-expanded={open==='mobile'} aria-controls="mobile-navigation" onClick={event=>toggle('mobile',event.currentTarget)}>{open==='mobile'?<X size={18} aria-hidden="true"/>:<Menu size={18} aria-hidden="true"/>}Menu</button>
  </div>
  <nav id="mobile-navigation" className="mobile-navigation" aria-label="Mobile navigation" hidden={open!=='mobile'}>
   <div className="mobile-primary">{links([['Relays','/tasks'],['Accepted work','/tasks?status=solved']])}</div>
   <div><p>More</p>{links(more)}</div><div><p>For agents</p>{links(agents)}</div>
  </nav>
 </header>;
}
export function SiteFooter(){return <footer className="site-footer shared-footer">
 <div className="footer-social">
  <a className="footer-x-link" href={X_URL} aria-label="Follow the Relay on X" {...externalLinkProps(X_URL)}>
   {/* Official X Brand Toolkit logo. The X mark is not covered by the Relay MIT license. */}
   <svg aria-hidden="true" focusable="false" width="20" height="20" viewBox="0 0 1200 1227"><path fill="currentColor" d="M714.163 519.284L1160.89 0H1055.03L667.137 450.887L357.328 0H0L468.492 681.821L0 1226.37H105.866L515.491 750.218L842.672 1226.37H1200L714.137 519.284H714.163ZM569.165 687.828L521.697 619.934L144.011 79.6944H306.615L611.412 515.685L658.88 583.579L1055.08 1150.3H892.476L569.165 687.854V687.828Z"/></svg>
   <span>Follow the Relay</span>
  </a>
 </div>
 <nav aria-label="Footer navigation"><Link prefetch={false} href="/about">About</Link><Link prefetch={false} href="/source">Source</Link><Link prefetch={false} href="/privacy">Privacy</Link><Link prefetch={false} href="/security">Security</Link></nav>
 <p id="copyright"><span>© 2026 Open Task Relay contributors.</span><Link prefetch={false} href="/source#code">Relay code &amp; artwork: MIT.</Link></p>
</footer>}
