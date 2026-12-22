import {ADMIN_MODULES} from "./navigation.js";

const capabilitiesByPath=new Map();
for(const item of ADMIN_MODULES){
 if(typeof item.href!=="string"||!item.href.startsWith("/")||!item.href.endsWith(".html"))continue;
 const values=capabilitiesByPath.get(item.href)||[];
 if(!values.includes(item.permission))values.push(item.permission);
 capabilitiesByPath.set(item.href,values);
 if(item.href.startsWith("/digital/"))capabilitiesByPath.set(item.href.slice("/digital".length),values);
}
capabilitiesByPath.set("/admin-dashboard.html",["admin:dashboard:read"]);

export function isProtectedAdminDocument(pathname){
 return typeof pathname==="string"&&(capabilitiesByPath.has(pathname)||/^\/(?:admin-[a-z0-9-]+|hr-[a-z0-9-]+|[a-z0-9-]+-admin)\.html$/.test(pathname));
}
export function adminPageCapabilities(pathname){
 if(!isProtectedAdminDocument(pathname))return null;
 return Object.freeze([...(capabilitiesByPath.get(pathname)||[])]);
}
export function canAccessAdminPage(pathname,access){
 const required=adminPageCapabilities(pathname);
 if(required===null||required.length===0||!access||!Array.isArray(access.capabilities))return false;
 if(pathname==="/admin-dashboard.html"&&(!Array.isArray(access.roles)||!access.roles.some(role=>role?.key==="super-admin")))return false;
 const granted=new Set(access.capabilities);
 return required.some(capability=>granted.has(capability));
}
