import test from "node:test";
import assert from "node:assert/strict";
import {booleanPolygonPaths} from "../src/studio/polygon-boolean.js";

const square=(x1,y1,x2,y2)=>[{x:x1,y:y1},{x:x2,y:y1},{x:x2,y:y2},{x:x1,y:y2}];
const area=points=>Math.abs(points.reduce((sum,p,i)=>{const q=points[(i+1)%points.length];return sum+p.x*q.y-q.x*p.y;},0)/2);

test("intersects two overlapping simple polygons",()=>{
 const result=booleanPolygonPaths(square(0,0,10,10),square(5,-5,15,5),"intersect");
 assert.equal(area(result),25);
});
test("unions two overlapping simple polygons",()=>{
 const result=booleanPolygonPaths(square(0,0,10,10),square(5,-5,15,5),"union");
 assert.equal(area(result),175);
});
test("subtracts the second overlapping polygon from the first",()=>{
 const result=booleanPolygonPaths(square(0,0,10,10),square(5,-5,15,5),"subtract");
 assert.equal(area(result),75);
});
test("handles containment where the result remains one contour",()=>{
 assert.equal(area(booleanPolygonPaths(square(0,0,20,20),square(5,5,10,10),"union")),400);
 assert.equal(area(booleanPolygonPaths(square(0,0,20,20),square(5,5,10,10),"intersect")),25);
});
test("rejects unsupported hole and multi-contour outcomes",()=>{
 assert.throws(()=>booleanPolygonPaths(square(0,0,20,20),square(5,5,10,10),"subtract"),/hole/);
 assert.throws(()=>booleanPolygonPaths(square(0,0,5,5),square(10,10,15,15),"union"),/multiple contours/);
});
test("rejects invalid polygons and operations",()=>{
 assert.throws(()=>booleanPolygonPaths([{x:0,y:0},{x:1,y:1}],square(0,0,1,1),"union"));
 assert.throws(()=>booleanPolygonPaths(square(0,0,1,1),square(0,0,1,1),"xor"));
});
