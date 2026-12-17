import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

const pages=[
  "products/code-studio/source/public/download.html",
  "products/code-studio/source/public/download/index.html"
];

for(const path of pages){
  test(`Code Studio download page ${path} uses Barkalmo-hosted releases only`,async()=>{
    const html=await readFile(new URL(`../${path}`,import.meta.url),"utf8");
    assert.match(html,/\/downloads\/releases\.json/);
    assert.match(html,/startsWith\(["']\/downloads\/["']\)/);
    assert.doesNotMatch(html,/api\.github\.com|github\.com\/.*releases/i);
    for(const platform of ["windows","macos","linux","android"])assert.match(html,new RegExp(platform));
    assert.match(html,/will not redirect you to a source-code host|never redirects customers to GitHub/i);
  });
}
