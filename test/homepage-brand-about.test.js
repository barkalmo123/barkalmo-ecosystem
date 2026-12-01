import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const homepage=readFileSync(new URL("../src/main.js",import.meta.url),"utf8");
const theme=readFileSync(new URL("../public/barkalmo-ecosystem-theme.css",import.meta.url),"utf8");
const platform=readFileSync(new URL("../src/platform.css",import.meta.url),"utf8");

test("homepage keeps product and service navigation inside All Modules",()=>{
 const nav=homepage.match(/<nav class="platform-nav"[\s\S]*?<\/nav>/)?.[0]||"";
 assert.match(nav,/<a href="#home">Home<\/a>/);
 assert.match(nav,/<a href="#about">About Us<\/a>/);
 assert.match(nav,/platform-nav-dropdown-trigger/);
 assert.match(nav,/publicModules\.filter/);
 for(const direct of ['href="#services"','href="#academy"','href="#products"','href="/careers/"','href="/code-studio/overview.html"']) assert.equal(nav.includes(direct),false);
});

test("About Us explains mission, vision, virtues and approved public leadership roles",()=>{
 for(const phrase of ["OUR MISSION","OUR VISION","OUR VIRTUES","Barkalmo-Connected","DEPARTMENTAL HEADS","CUSTOMER CARE","SYSTEM TROUBLESHOOTER","/v1/public/company/team"]) assert.ok(homepage.includes(phrase),phrase);
});

test("shared theme uses Barkalmo navy and teal instead of purple brand tokens",()=>{
 assert.match(theme,/--bk-purple:#087f9a/);
 assert.match(theme,/--bk-purple-dark:#12345b/);
 assert.match(platform,/--p-purple:#087f9a/);
 assert.doesNotMatch(theme,/--bk-purple:#7652d6/);
});
