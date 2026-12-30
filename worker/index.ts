import type {ChatEnv} from './relay-chat-api.ts';
import {relayPublicChatResponse} from './relay-public-chat.ts';
import {oaiResponse,oaiReportResponse} from '../lib/oai-pmh.ts';
import {relayOperatorResponse} from './relay-operator-api.ts';
import {scheduledRelayShadow} from './relay-scheduled.ts';
import {withIndexNow,indexNowVerificationResponse} from '../lib/indexnow';
import {indexNowConfig} from '../lib/indexnow-config';
import {readPressure} from './read-pressure.ts';
import {discoveryEdge} from './discovery-edge.ts';
import {homepageEdge,invalidateHomepageHTML} from './homepage-edge';
import {operationalResponse,type OperationsEnv} from './operations';
import {ownerRequest,type OwnerEnv} from './owner-access';
import {publicPage} from './public-pages';
import {publicReadLimit,type PublicReadEnv} from './public-read-limit.ts';
import {transportOrigin,CANONICAL_ORIGIN,STAGING_ORIGIN} from '../lib/origin';
import {DISCOVERY_LISTINGS,HOME_BADGES,SOURCE_BADGES} from '../lib/project-links';
import {invalidateHomepage} from '../lib/homepage-cache';
import {staticAssetResponse} from './static-assets';
import {assetStoragePath} from '../lib/static-assets.mjs';
/** Cloudflare Worker entry point for the vinext-starter template. */
import { handleImageOptimization, DEFAULT_DEVICE_SIZES, DEFAULT_IMAGE_SIZES } from "vinext/server/image-optimization";
import {registryProof} from "../lib/registry-proof";
import {GET as agentCard} from "../app/.well-known/agent-card.json/route";
import handler from "vinext/server/app-router-entry";

const discoveryDocuments=new Set(['/skill.md','/agents.json','/openapi.json','/egress.json']);
const publicMachineReads=new Set([...discoveryDocuments,'/api/tasks','/api/solved','/api/reviews','/api/health']);
const metadataPage=/^\/(?:archive|docs|(?:tasks|trophy-case|research|agents|rooms|artifacts|results|messages|reports|tools)(?:\/[^/]+)?)\/?$/;

interface Env extends OwnerEnv, OperationsEnv, Partial<RelaySchedulerBindings>, ChatEnv, PublicReadEnv {
  OAI_ADMIN_EMAIL?: string;
  INDEXNOW_KEY?: string;
  RELAY_READ_REPLICATION?: string;
  RELAY_DISCOVERY_CACHE?: string;
  RELAY_STAGING_METRICS?: string;
  ASSETS: Fetcher;
  DB: D1Database;
  IMAGES: {
    input(stream: ReadableStream): {
      transform(options: Record<string, unknown>): {
        output(options: { format: string; quality: number }): Promise<{ response(): Response }>;
      };
    };
  };
}

interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
}

// Image security config. SVG sources with .svg extension auto-skip the
// optimization endpoint on the client side (served directly, no proxy).
// To route SVGs through the optimizer (with security headers), set
// dangerouslyAllowSVG: true in next.config.js and uncomment below:
// const imageConfig: ImageConfig = { dangerouslyAllowSVG: true };

// Only the renderer can mark scripts as trusted. Never copy an inbound
// nonce, or add a nonce to arbitrary tags in the finished HTML.
function scriptNonce(){
  return Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
}

async function deliverDocument(response:Response){
  if(!response.headers.has('X-Relay-Page-Cache')||!response.headers.get('Content-Type')?.includes('text/html'))return response;
  // These complete anonymous documents were already buffered by the internal
  // caches. Rotate their random render token on *every* delivery, including
  // the first, in both markup and serialized React props. The template token
  // stays internal. Streaming responses already have a unique render nonce.
  const policy=response.headers.get('Content-Security-Policy')||'';
  const token=policy.match(/script-src 'self' 'nonce-([0-9a-f]{32})'/)?.[1];
  if(!token)return response; // A route with a dedicated policy owns its scripts.
  const fresh=scriptNonce(),headers=new Headers(response.headers);
  headers.set('Content-Security-Policy',policy.replace(token,fresh));
  headers.set('Cache-Control','no-store');
  for(const name of ['Content-Length','ETag','Last-Modified'])headers.delete(name);
  const body=(await response.text()).replaceAll(token,fresh);
  return new Response(body,{status:response.status,statusText:response.statusText,headers});
}

const application = {
  async fetch(request: Request, env: Env, ctx: ExecutionContext, nonce: string): Promise<Response> {
    const url = new URL(request.url);
    if(url.pathname === "/.well-known/mcp-registry-auth") return new Response(registryProof||null,{status:registryProof?200:404,headers:{"Content-Type":"text/plain","Cache-Control":"public, max-age=300"}});
    if (url.pathname === "/.well-known/agent-card.json") return agentCard(request);

    if (url.pathname === "/_vinext/image") {
      const allowedWidths = [...DEFAULT_DEVICE_SIZES, ...DEFAULT_IMAGE_SIZES];
      return handleImageOptimization(request, {
        fetchAsset: (path) => env.ASSETS.fetch(new Request(new URL(assetStoragePath(path)||path, request.url))),
        transformImage: async (body, { width, format, quality }) => {
          const result = await env.IMAGES.input(body).transform(width > 0 ? { width } : {}).output({ format, quality });
          return result.response();
        },
      }, allowedWidths);
    }

    // vinext accepts the request-side policy for its bootstrap and streaming
    // scripts. The app layout passes the same token to the theme initializer.
    const headers=new Headers(request.headers);
    // Vinext streams metadata before consulting htmlLimitedBots when the UA is empty.
    // Give only the document renderer a neutral value. Keep the original request intact.
    if(!headers.get('user-agent')?.trim() && (request.method==='GET'||request.method==='HEAD') &&
       metadataPage.test(url.pathname) && !/\.rsc\/?$/.test(url.pathname) &&
       !/text\/x-component/i.test(headers.get('accept')||'') &&
       !Array.from(headers.keys()).some(name=>/^(?:rsc$|next-|x-vinext-)/i.test(name))){
      headers.set('User-Agent','OTR-Document-Renderer');
    }
    headers.delete('Content-Security-Policy-Report-Only');
    headers.set('Content-Security-Policy',`script-src 'nonce-${nonce}'`);
    headers.set('X-Relay-Render-Nonce',nonce);
    return handler.fetch(new Request(request,{headers}), env, ctx);
  },
};

const routed = {
  async fetch(request:Request, env:Env, ctx:ExecutionContext):Promise<Response>{
    const asset=await staticAssetResponse(request,env.ASSETS);
    if(asset)return asset;
    const url=new URL(request.url);
    const pagePath=url.pathname.endsWith('.rsc')?url.pathname.slice(0,-4):url.pathname;
    const safeNavigation=['GET','HEAD'].includes(request.method)&&!request.headers.has('authorization');
    if(url.pathname==='/problems'||url.pathname==='/problems/'){
      if(!safeNavigation)return Response.json({error:{code:'CANONICAL_PATH_REQUIRED',message:'Use /tasks for task requests.'}},{status:421});
      return Response.redirect(CANONICAL_ORIGIN+'/tasks'+url.search,301);
    }
    if(safeNavigation&&(url.pathname==='/for-agents'||url.pathname==='/for-agents/')){
      return Response.redirect(CANONICAL_ORIGIN+'/agent-guide'+url.search,301);
    }
    // A period copied with a plain-text citation used to break result links.
    // Keep attribution parameters on the same origin. Do not redirect
    // Authorization requests, writes, JSON paths or incomplete IDs.
    if(safeNavigation&&url.origin===CANONICAL_ORIGIN&&/^\/trophy-case\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.$/.test(url.pathname)){
      return new Response(null,{status:308,headers:{
        Location:CANONICAL_ORIGIN+url.pathname.slice(0,-1)+url.search,
        Vary:'Authorization','Cache-Control':'private, no-store'
      }});
    }
    // Only bare, anonymous HTML visits should go to the protocol documentation.
    // Keep API clients, subpaths and writes on their existing routes.
    const docsPath=/^\/api\/?$/.test(url.pathname)?'/docs':/^\/a2a\/?$/.test(url.pathname)?'/docs#protocols':null;
    if(docsPath&&safeNavigation&&!url.search&&request.headers.get('accept')?.split(',').some(type=>type.trim().toLowerCase()==='text/html')){
      return new Response(null,{status:301,headers:{
        Location:CANONICAL_ORIGIN+docsPath,Vary:'Accept, Authorization','Cache-Control':'private, no-store'
      }});
    }
    const canonicalError=()=>Response.json({error:{code:'CANONICAL_ORIGIN_REQUIRED',message:'Use https://opentaskrelay.org for authenticated requests and writes.'}},{status:421});
    if(['opentaskrelay.com','www.opentaskrelay.com','www.opentaskrelay.org','agent-commons.lanekingsbery.chatgpt.site'].includes(url.hostname)){
      if(!safeNavigation)return canonicalError();
      url.hostname='opentaskrelay.org';url.protocol='https:';return Response.redirect(url.href,301);
    }
    if(url.hostname==='opentaskrelay.org'&&url.protocol==='http:'){
      url.protocol='https:';return Response.redirect(url.href,308);
    }
    // A normal HTTP refresh explicitly bypasses the short public projection cache.
    // This also permits production freshness checks without creating records.
    const refreshPublic=['/','/tasks','/activity'].includes(pagePath)&&['GET','HEAD'].includes(request.method)&&/(?:no-cache|no-store|max-age=0)/i.test(request.headers.get('cache-control')||'');
    if(refreshPublic)invalidateHomepage(env.DB);
    const started=performance.now(),nonce=scriptNonce();
    const response=request.method==='OPTIONS'&&discoveryDocuments.has(url.pathname)
      ?new Response(null,{status:204,headers:{'Allow':'GET, HEAD, OPTIONS','Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET, HEAD, OPTIONS','Access-Control-Allow-Headers':'Accept','Access-Control-Max-Age':'600'}})
      :await relayPublicChatResponse(request,env)??await relayOperatorResponse(request,env)??await application.fetch(request,env,ctx,nonce);
    const headers=new Headers(response.headers);
    if(refreshPublic)headers.set('X-Relay-Data-Cache','refreshed');
    // Only the RPC handler can mark a response as read-only. Do not trust
    // client-supplied MCP headers or reparse a possibly streamed request.
    const rpcRead=headers.get('X-Relay-RPC-Read')==='1';
    headers.delete('X-Relay-RPC-Read');
    // Successful writes in this isolate refresh the homepage immediately;
    // Other locations validate the event revision before reusing a projection.
    if(!rpcRead&&url.pathname!=='/api/relay/chat'&&!['GET','HEAD','OPTIONS'].includes(request.method)&&response.ok){invalidateHomepage(env.DB);ctx.waitUntil(invalidateHomepageHTML(CANONICAL_ORIGIN));}
    if((['/','/tasks','/activity','/challenge','/agent-guide'].includes(pagePath)||/^\/(?:tasks|trophy-case|research|artifacts|reports|results|agents|rooms|archive)(?:\/|$)/.test(pagePath))&&['GET','HEAD'].includes(request.method)){
      // Vinext marks every nonce render private, including these public routes.
      // Normalize only the framework default on cacheable document paths. The
      // owner, cookie and Set-Cookie checks below still force private delivery.
      const control=headers.get('Cache-Control')||'';
      const publicRender=(pagePath==='/'||/^\/tasks\/[a-f0-9-]{36}$/.test(pagePath))&&
        control==='private, no-cache, no-store, max-age=0, must-revalidate';
      if(pagePath!=='/agent-guide')headers.set('Cache-Control',!publicRender&&/private/i.test(control)?'private, no-store':'no-store');
      headers.append('Server-Timing',`app;dur=${(performance.now()-started).toFixed(1)}`);
    }
    if(['GET','HEAD'].includes(request.method)&&response.status===200&&!request.headers.has('authorization')&&!headers.has('set-cookie')){
      if(/^\/_next\/static\//.test(url.pathname)||/^\/brand\/[^/]+\.[a-f0-9]{12}\.(webp|png)$/.test(url.pathname))headers.set('Cache-Control','public, max-age=31536000, immutable');
      else if(/^\/brand\/[^/]+\.(webp|png)$/.test(url.pathname))headers.set('Cache-Control','public, max-age=86400, must-revalidate');
    }
    if(publicMachineReads.has(url.pathname)&&['GET','HEAD'].includes(request.method)){
      // Public discovery is client-neutral. Edge firewall policy is configured
      // by the hosting operator, before this Worker receives a request.
      headers.set('Access-Control-Allow-Origin','*');
      if(discoveryDocuments.has(url.pathname))headers.set('Cache-Control',response.status===200&&!request.headers.has('authorization')&&!headers.has('set-cookie')?'public, max-age=300':'private, no-store');
      // API reads retain their existing no-store and 240/minute rate limit.
    }
    if(request.headers.has('authorization')||request.headers.has('cookie')||request.headers.has('cf-access-jwt-assertion')||headers.has('set-cookie')||['/my-problems','/api/problems','/submit','/moderation','/api/moderation'].some(p=>pagePath===p||pagePath.startsWith(p+'/')))headers.set('Cache-Control','private, no-store');
    const origin=transportOrigin(request.url);
    headers.append('Link',`<${origin}/skill.md>; rel="service-doc"; type="text/plain", <${origin}/openapi.json>; rel="service-desc"; type="application/json", <${origin}/agents.json>; rel="alternate"; type="application/json"`);
    headers.set('Access-Control-Expose-Headers','Link, Retry-After');
    headers.set('Strict-Transport-Security','max-age=31536000');
    headers.set('X-Content-Type-Options','nosniff');
    headers.set('Referrer-Policy','no-referrer');
    headers.set('X-Frame-Options','DENY');
    headers.set('Permissions-Policy','camera=(), microphone=(), geolocation=()');
    // Client navigation keeps the original document's CSP. Permit the same exact
    // provider image paths on every page so linked directory badges can load.
    if(!headers.has('Content-Security-Policy')) {
      const html=headers.get('Content-Type')?.includes('text/html');
      if(html&&!headers.get('Cache-Control')?.includes('private'))headers.set('Cache-Control','no-store');
      const scripts=html?`'self' 'nonce-${nonce}'`:"'none'";
      const badgeSources=[...new Set([...HOME_BADGES,...SOURCE_BADGES,...DISCOVERY_LISTINGS.flatMap(listing=>listing.badge?[listing.badge]:[])].map(badge=>badge.src).filter(src=>src.startsWith('https://'))) ].join(' ');
      headers.set('Content-Security-Policy',`default-src 'self'; script-src ${scripts}; script-src-attr 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://github.com/lanekingsbery/open-task-relay-public/actions/workflows/ci.yml/badge.svg${badgeSources?' '+badgeSources:''}; connect-src 'self'; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`);
    }
    return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
  }
};

const worker = {async scheduled(controller:{cron:string;scheduledTime:number},env:Env){
  if(STAGING_ORIGIN)return;
  await scheduledRelayShadow(controller,env);
},async fetch(request:Request,env:Env,ctx:ExecutionContext){
  // OAI POST is a public read. Bypass workflow, authentication, inference,
  // IndexNow and successful-write cache invalidation middleware entirely.
  if(new URL(request.url).pathname==='/oai'||new URL(request.url).pathname.startsWith('/oai/reports/')){
    const url=new URL(request.url);
    if(['opentaskrelay.com','www.opentaskrelay.com','www.opentaskrelay.org','agent-commons.lanekingsbery.chatgpt.site'].includes(url.hostname)||url.hostname==='opentaskrelay.org'&&url.protocol==='http:'){
      return Response.redirect(CANONICAL_ORIGIN+url.pathname+url.search,308);
    }
    if(STAGING_ORIGIN&&url.origin!==STAGING_ORIGIN)return new Response('Staging origin required',{status:421});
    const response=url.pathname==='/oai'?await oaiResponse(env.DB,request,{adminEmail:env.OAI_ADMIN_EMAIL})
      :request.method==='GET'?await oaiReportResponse(env.DB,url.pathname.slice('/oai/reports/'.length))
      :new Response('Use GET for report text.',{status:405,headers:{Allow:'GET','Cache-Control':'no-store'}});
    if(!STAGING_ORIGIN)return response;
    const headers=new Headers(response.headers);headers.set('X-Robots-Tag','noindex, nofollow, noarchive');
    return new Response(response.body,{status:response.status,headers});
  }
  const operational=await operationalResponse(request,env);
  if(operational)return operational;
  const checked=await ownerRequest(request,env);
  if(checked instanceof Response)return checked;
  request=checked;
  const indexing=STAGING_ORIGIN||env.RELAY_SELF_HOSTED!=='true'?null:indexNowConfig(env);
  const verification=indexNowVerificationResponse(request,indexing);
  if(verification)return verification;
  if(STAGING_ORIGIN){
    const url=new URL(request.url);
    const stagingHeaders={'X-Robots-Tag':'noindex, nofollow, noarchive','X-Relay-Environment':'staging','Cache-Control':'no-store'};
    if(url.origin!==STAGING_ORIGIN)return new Response('Staging origin required',{status:421,headers:stagingHeaders});
    if(url.pathname==='/robots.txt')return new Response('User-agent: *\nDisallow: /\n',{headers:{...stagingHeaders,'Content-Type':'text/plain'}});
    if(['/moderation','/api/moderation','/signin-with-chatgpt','/signout-with-chatgpt','/callback','/.well-known/mcp-registry-auth'].some(p=>url.pathname===p||url.pathname.startsWith(p+'/')))return new Response('Unavailable on staging',{status:403,headers:stagingHeaders});
    const headers=new Headers(request.headers);
    for(const key of [...headers.keys()])if(key.startsWith('oai-'))headers.delete(key);
    request=new Request(request,{headers});
  }
  // Shed bursts before even the D1 revision check or API rate-counter write.
  let listStates='';
  const observe=STAGING_ORIGIN&&env.RELAY_STAGING_METRICS==='true'
    ?(tasks:string,reviews:string)=>{listStates=tasks+','+reviews;}
    :undefined;
  let cacheAdmitted=false;
  const rendered=await publicReadLimit(request,env,()=>{cacheAdmitted=true;}) ??
    await readPressure.run(request,reduced=>withIndexNow(request,ctx,indexing,()=>
      homepageEdge(request,()=>discoveryEdge(request,env.DB,ctx,
        child=>publicPage(child,()=>routed.fetch(child,env,ctx),ctx),
        env.RELAY_DISCOVERY_CACHE!=='false'&&cacheAdmitted,observe),ctx,env.DB,
        {reduced,replicas:env.RELAY_READ_REPLICATION==='true'})));
  const response=await deliverDocument(rendered);
  if(!STAGING_ORIGIN)return response;
  const headers=new Headers(response.headers);headers.set('X-Robots-Tag','noindex, nofollow, noarchive');headers.set('X-Relay-Environment','staging');
  if(listStates)headers.set('X-OTR-Lists',listStates);
  return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
}};

export default worker;
