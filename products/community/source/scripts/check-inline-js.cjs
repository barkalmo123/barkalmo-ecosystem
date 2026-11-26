'use strict';
const fs = require('node:fs');
const vm = require('node:vm');
const html = fs.readFileSync('public/index.html', 'utf8');
const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
let checked = 0;
for (let i = 0; i < scripts.length; i++) {
  const attrs = scripts[i][1] || '', source = scripts[i][2] || '';
  if (/\bsrc\s*=/.test(attrs) || !source.trim()) continue;
  new vm.Script(source, { filename: 'public/index.html:inline-script-' + (i + 1) + '.js' });
  checked++;
}
const ids = ['authForm','authBirdFlight','tLogin','tReg','user','pass','go','amsg'];
for (const id of ids) {
  const count = (html.match(new RegExp('id=["\']' + id + '["\']','g')) || []).length;
  if (count !== 1) throw new Error('Expected exactly one #' + id + ', found ' + count);
}
if (!/<form\b[^>]*id=["']authForm["']/.test(html)) throw new Error('Login controls must be inside the auth form.');
console.log('Community checks passed: server syntax, ' + checked + ' inline scripts, and required login elements.');
