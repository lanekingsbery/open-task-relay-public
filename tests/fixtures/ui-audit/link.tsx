// Vinext consumes prefetch itself. Keep it off the fixture's native anchor.
import React,{type AnchorHTMLAttributes} from 'react';
export default function Link(props:AnchorHTMLAttributes<HTMLAnchorElement>&{prefetch?:boolean}){
 const anchor={...props};
 delete anchor.prefetch;
 return <a {...anchor}/>;
}
