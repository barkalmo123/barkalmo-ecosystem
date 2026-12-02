import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const homepage=readFileSync(new URL("../src/main.js",import.meta.url),"utf8");
const theme=readFileSync(new URL("../public/barkalmo-ecosystem-theme.css",import.meta.url),"utf8");
const platform=readFileSync(new URL("../src/platform.css",import.meta.url),"utf8");
test("home page keeps module navigation in All Modules",()=>{const nav=homepage.match(/<nav class="platform-nav"[\s\S]*?<\/nav>/)?.[0]||"";assert.match(nav,/<a href="#home">Home<\/a>/);assert.doesNotMatch(nav,/>Products<\/a>/);assert.doesNotMatch(nav,/>Services<\/a>/);assert.doesNotMatch(nav,/<a href="#about">About Us<\/a>/);assert.match(nav,/platform-nav-dropdown-trigger/);assert.match(nav,/publicModules\.filter/);});
test("home page is a dedicated showcase with About Us in the footer",()=>{assert.match(homepage,/id="explore-ecosystem"/);assert.match(homepage,/bk-orbit-stage/);assert.match(homepage,/bk-experience-section/);assert.match(homepage,/bk-footer-main/);assert.match(homepage,/About Barkalmo/);assert.match(homepage,/Our team/);assert.match(homepage,/Address & location/);assert.match(homepage,/loadPublicSocialLinks/);assert.doesNotMatch(homepage,/id="services"|id="course-catalogue"|id="products"/);assert.match(homepage,/platform-footer-social/);assert.match(homepage,/bk-footer-navline/);assert.doesNotMatch(homepage,/EXPLORE THE ECOSYSTEM/);assert.match(platform,/bk-experience-path/);assert.match(platform,/bk-footer-main/);});
test("shared theme uses Barkalmo navy and teal",()=>{assert.match(theme,/--bk-purple:#087f9a/);assert.match(theme,/--bk-purple-dark:#12345b/);assert.match(platform,/--p-purple:#087f9a/);});

test("public help control remains a Help Assistant and escalates official clarification requests to Customer Care",()=>{assert.match(homepage,/Help Assistant/);assert.doesNotMatch(homepage,/Barkalmo AI<\/button>/);assert.match(homepage,/help_assistant_official_clarification/);assert.match(homepage,/team will connect with you as soon as possible/);assert.match(homepage,/api\/customer-care\/cases/);});
