import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

const html = await readFile(new URL("../ai-assistant/index.html", import.meta.url), "utf8");
const script = await readFile(new URL("../src/ai/assistant-page.js", import.meta.url), "utf8");

test("Barkalmo AI exposes advanced capabilities inside its existing chat composer", () => {
  assert.match(html, /id="chat-workspace"/);
  assert.match(html, /id="form"/);
  assert.match(html, /id="ai-capability"/);
  assert.match(html, /option value="python"/);
  assert.match(html, /option value="website"/);
  assert.match(html, /option value="web-application"/);
  assert.match(html, /option value="platform"/);
  assert.match(html, /id="project-result"/);
  assert.doesNotMatch(html, /id="project-workspace"|id="projectWorkspacePanel"/);
});

test("Barkalmo AI sends normal chat to the independent AI product", () => {
  assert.match(script, /product:"barkalmo-ai"/);
  assert.match(script, /fetch\(api/);
  assert.doesNotMatch(script, /product:"assistant"/);
});

test("Python execution is initiated from the existing composer with explicit consent", () => {
  assert.match(script, /capability==="python"/);
  assert.match(script, /\/api\/ai\/python\/execute/);
  assert.match(script, /code:prompt,consent:true/);
});

test("website, application and platform generation returns in-chat preview and ZIP export", () => {
  assert.match(script, /generate-project-from-prompt/);
  assert.match(script, /\/api\/ai\/files/);
  assert.match(script, /sandboxed iframe|setAttribute\("sandbox","allow-scripts"\)/);
  assert.match(script, /Download complete project ZIP/);
  assert.match(script, /package-project/);
  assert.match(script, /Package edited source as ZIP/);
});

test("generated preview does not grant same-origin or network access", () => {
  assert.match(script, /setAttribute\("sandbox","allow-scripts"\)/);
  assert.match(script, /connect-src &#39;none&#39;/);
  assert.doesNotMatch(script, /sandbox","allow-scripts allow-same-origin/);
});

test("file sharing is part of the existing chat composer and sends private file references",()=>{
  assert.match(html,/id="chat-files"/);
  assert.match(html,/Attach files for Barkalmo AI to analyse/);
  assert.match(script,/uploadChatFiles\(token\)/);
  assert.match(script,/attachments\}\)/);
  assert.match(script,/storage_path:path/);
  assert.match(script,/100\*1024\*1024/);
  assert.match(script,/25\*1024\*1024/);
  assert.match(script,/create-upload-session/);
  assert.match(script,/upload-chunk/);
});

test("selected files are not silently ignored in Python or project modes",()=>{
  assert.match(script,/capability!=="chat"&&selectedFiles\(\)\.length/);
});

test("Barkalmo AI exposes consent-gated image generation in the existing composer",()=>{
 assert.match(html,/option value="image"/);
 assert.match(script,/capability==="image"/);
 assert.match(script,/action:"generate-image"/);
 assert.match(script,/\/api\/ai\/files/);
 assert.match(script,/Download generated image/);
});

test("generated project and image downloads use the streaming file endpoint",()=>{
 assert.match(script,/\/api\/ai\/files\/content\?storage_path=/);
});

test("Python-generated files are exposed as private downloadable workspace artifacts",()=>{
 assert.match(script,/output\?\.artifacts/);
 assert.match(script,/\/api\/ai\/files\/content\?storage_path=/);
 assert.match(script,/Download /);
});

test("Barkalmo AI composer accepts image attachments for visual analysis",()=>{
 assert.match(html,/image\/png/);
 assert.match(script,/image\/png/);
 assert.match(script,/3\*1024\*1024/);
});

test("Barkalmo AI composer exposes fal video generation and previews private MP4 output",()=>{
 assert.match(html,/<option value="video">Generate a video<\/option>/);
 assert.match(script,/action:"generate-video"/);
 assert.match(script,/action:"poll-video"/);
 assert.match(script,/createElement\("video"\)/);
 assert.match(script,/Download generated video/);
});

test("Barkalmo AI video controls expose supported duration and aspect ratios",()=>{
 assert.match(html,/id="video-duration"/);
 assert.match(html,/value="15">15 seconds/);
 assert.match(html,/id="video-aspect"/);
 assert.match(html,/value="9:16"/);
 assert.match(script,/Number\(\$\("video-duration"\)\.value\|\|5\)/);
 assert.match(script,/\$\("video-aspect"\)\.value/);
});
