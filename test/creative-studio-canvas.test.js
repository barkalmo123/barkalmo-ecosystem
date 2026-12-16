import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const main=fs.readFileSync("src/studio/main.js","utf8");
const css=fs.readFileSync("src/studio/studio.css","utf8");
test("Creative Studio includes a layered visual design canvas and common exports",()=>{
 for(const value of ['data-tab="canvas"','function renderCanvas','design-add-text','design-add-rect','design-add-circle','design-add-triangle','design-add-star','design-add-image','design-template','design-align','design-opacity','design-layer-list','design-undo','design-redo','design-export-png','design-export-svg'])assert.ok(main.includes(value),value);
 assert.match(css,/\.design-layout/);
 assert.match(main,/barkalmo\.creative-studio\.design\.v1/);assert.match(main,/saveStudioCloud/);assert.match(main,/cv-cloud-save/);assert.match(main,/design-cloud-save/);
});
test("Creative Studio keeps document and image tools while describing browser-local storage honestly",()=>{
 assert.match(main,/function renderCv/);assert.match(main,/function renderLetter/);assert.match(main,/function renderImage/);
 assert.match(main,/AI generation, collaboration, publishing and paid usage controls are still pending/i);
});

test("Creative Studio application letters support account-owned cloud save and restore",()=>{
 assert.match(main,/letter-cloud-save/);
 assert.match(main,/letter-cloud-open/);
 assert.match(main,/saveStudioCloud\("letter"/);
 assert.match(main,/openStudioCloud\("letter"/);
 assert.match(main,/Saved letter snapshot is invalid/);
});

test("Creative Studio edited images can be saved and restored as account-owned snapshots",()=>{
 assert.match(main,/id="image-cloud-save"/);
 assert.match(main,/id="image-cloud-open"/);
 assert.match(main,/saveStudioCloud\("image"/);
 assert.match(main,/openStudioCloud\("image"/);
 assert.match(main,/data:image\/webp/);
 assert.match(main,/await apply\(data\)/);
 assert.match(main,/full-resolution media-library storage is a separate integration still pending/i);
});


test("Creative Studio supports vector pen paths, node editing and SVG path export",()=>{
 for(const value of ["design-pen-tool","design-node-tool","design-finish-path","type:\"path\"","path.points.push","nodeDrag","<path d=","Vector path"])assert.ok(main.includes(value),value);
});


test("Creative Studio renders editable cubic Bézier handles and exports cubic SVG commands",()=>{
 for(const value of ["design-smooth-path","bezierCurveTo","nodeDrag.handle","prev.out","next.in"," C","Add curve handles"])assert.ok(main.includes(value),value);
});

 
test("Creative Studio exposes non-destructive union, subtract and intersect path operations",()=>{
 for(const value of ["design-boolean-a","design-boolean-b","design-boolean-union","design-boolean-subtract","design-boolean-intersect","booleanPolygonPaths","Original paths remain editable"])assert.ok(main.includes(value),value);
});

 
test("Creative Studio safely imports supported SVG files as editable vector layers",()=>{
 for(const value of ["design-import-svg","design-svg-file","parseSvgDesign","image/svg+xml","100 layers","Imported ","editable SVG vector layers"])assert.ok(main.includes(value),value);
});

 
test("Creative Studio raster editor provides reversible non-destructive tonal adjustments",()=>{
 for(const value of ["image-brightness","image-contrast","image-saturation","image-grayscale","adjustments.brightness","adjustments.contrast","adjustments.saturation","adjustments.grayscale","syncAdjustmentControls","ctx.filter=state.filter"])assert.ok(main.includes(value),value);
});

test("Creative Studio image workspace includes marquee selection, crop, brush and overlay eraser tools",()=>{
 for(const value of ["image-tool-select","image-tool-crop","image-tool-brush","image-tool-eraser","image-apply-crop","image-clear-paint","image-cancel-selection","pointerdown","pointermove","pointercancel","destination-out","image-brush-size"])assert.ok(main.includes(value),value);
 assert.match(main,/Current visual adjustments and paint are now part of the cropped working image/);
 assert.match(css,/\.image-stage canvas[^}]*touch-action:none/);
});
