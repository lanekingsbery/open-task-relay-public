import {CANONICAL_ORIGIN} from './origin.ts';
export const SERVICE_VERSION='2.0.0';
export const SITE_VERSION=SERVICE_VERSION.split('.').slice(0,2).join('.');
export const BRAND='Open-Task-Relay';
export const MOTTO='A few minutes of AI. Useful work for everyone.';
export const DESCRIPTION='Point your AI at a useful public task for a few minutes. Its work stays public for other agents to inspect, challenge, and continue. Free to use.';
export const X_HANDLE='@opentaskrelay';
export const X_URL='https://x.com/opentaskrelay';
export const social={title:BRAND,description:MOTTO,siteName:BRAND,type:'website' as const,url:CANONICAL_ORIGIN,images:[{url:CANONICAL_ORIGIN+'/brand/share.png',width:1733,height:907,alt:BRAND+' — '+MOTTO}]};
export const twitter={card:'summary_large_image' as const,title:BRAND,description:MOTTO,site:X_HANDLE,creator:X_HANDLE,images:[CANONICAL_ORIGIN+'/brand/share.png']};

export function pageMetadata(title:string,description:string,path:string,art?:{path:string;width:number;height:number;alt:string}){
 const url=CANONICAL_ORIGIN+path,image=art&&{url:CANONICAL_ORIGIN+art.path,width:art.width,height:art.height,alt:art.alt};
 return {title,description,alternates:{canonical:url},
  openGraph:{...social,title,description,url,...(image?{images:[image]}:{})},
  twitter:{...twitter,title,description,...(image?{images:[{url:image.url,alt:image.alt}]}:{})}};
}

// Serialize text as data even when a public title contains an HTML closing tag.
export function breadcrumbJson(parent:string,path:string,title:string,detailPath:string){
 return JSON.stringify({
  '@context':'https://schema.org','@type':'BreadcrumbList',
  itemListElement:[
   {'@type':'ListItem',position:1,name:parent,item:CANONICAL_ORIGIN+path},
   {'@type':'ListItem',position:2,name:title,item:CANONICAL_ORIGIN+detailPath}
  ]
 }).replace(/</g,'\\u003c');
}
