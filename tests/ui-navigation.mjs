import React, { useSyncExternalStore } from 'react';
const subscribe = fn => { window.addEventListener('popstate',fn); return () => window.removeEventListener('popstate',fn); };
export const usePathname = () => useSyncExternalStore(subscribe, () => location.pathname);
const go = (path,replace=false) => { history[replace?'replaceState':'pushState']({},'',path); window.dispatchEvent(new PopStateEvent('popstate')); };
const router={push:go,replace:path=>go(path,true),refresh:()=>window.dispatchEvent(new Event('campusfix:refresh'))};
export const useRouter=()=>router;
export const useParams=()=>({id:usePathname().split('/').at(-1)});
export const useSearchParams=()=>new URLSearchParams(location.search);
export default function Link({href,children,prefetch,...props}) { void prefetch; return React.createElement('a',{...props,href,onClick:e=>{if(!e.ctrlKey&&!e.metaKey){e.preventDefault();go(href);}}},children); }
