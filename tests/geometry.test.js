import assert from "node:assert/strict";
import test from "node:test";
import {
  atDepth, calibrate, cameraRotation, clipLine, dot, length, multiply, objectRadius, project,
  projectSegment, ray, rectifiedDepth, sphereOutline, stereo, timesVector, toCamera, transpose,
} from "../js/geometry.js";
import {camera, candidatesZ, classroom, preset, rayPixel, sceneModel} from "../js/lessons.js";

const close = (actual, expected, tol=1e-8) => {
  if (Array.isArray(expected)) return expected.forEach((value,i)=>close(actual[i],value,tol));
  assert.ok(Math.abs(actual-expected)<=tol, actual+" ≠ "+expected);
};

const rig = name => {
  const s = preset(name);
  return [s.cameras.map(calibrate),s.X];
};

test("K and P map the same physical point and the normalized ray returns to it",()=>{
  const c = calibrate(camera([1.2,-.7,1],{yaw:27,pitch:-11,roll:33,fx:511,fy:476,cx:287,cy:256}));
  const X = [1.5,.8,7.5];
  const p = project(c,X);
  close(p.h,timesVector(c.K,toCamera(c,X)));
  close(p.h,timesVector(c.P,[...X,1]));
  close(atDepth(c,p.p,p.local[2]),X);
  close(timesVector(c.R,c.C).map(x=>-x),c.t);
});

test("360-degree yaw wraps and rotations remain orthonormal",()=>{
  const settings = {yaw:35,pitch:-37,roll:78};
  const R = cameraRotation(settings);
  for (const sign of [-1,1]) close(cameraRotation({...settings,yaw:settings.yaw+360*sign}),R);
  close(multiply(R,transpose(R)),[[1,0,0],[0,1,0],[0,0,1]]);
});

test("the A–D candidates share p1 and lie on the same epipolar line in Camera 2",()=>{
  const s=classroom(2);
  const model=sceneModel(s,2,"classroom",{});
  const [c1,c2]=model.cameras;
  const line=model.l[1];
  const second=[];
  for (const Z of candidatesZ) {
    const X=atDepth(c1,rayPixel,Z);
    close(project(c1,X).p,[...rayPixel,1]);
    const p2=project(c2,X);
    assert.equal(p2.status,"visible");
    close(dot(line,p2.p),0);
    second.push(p2.p[0]);
  }
  assert.equal(new Set(second).size,4);
});

test("both camera centers and X are visible in the finite epipole preset",()=>{
  const [cameras,X]=rig("visible");
  const result=stereo(...cameras,X);
  const afterMove=stereo(...cameras,[.17,.77,3.2]);
  for (let i=0;i<2;i++) {
    const epi=result.e[i];
    assert.equal(epi.status,"visible");
    assert.equal(result.p[i].status,"visible");
    close(epi.p,project(cameras[i],cameras[1-i].C).p);
    close(epi.p,afterMove.e[i].p);
    close(dot(result.l[i],epi.p),0);
    const [u,v]=epi.p;
    assert.ok(u>64 && u<576 && v>48 && v<432,"epipole has a comfortable image margin");
  }
});

test("the optional epipole line family shares the same fixed epipoles",()=>{
  const settings=classroom(3);
  const basic=sceneModel(settings,3,"classroom",{lines:true});
  assert.equal(basic.fans.length,0);
  const withFamily=sceneModel(settings,3,"classroom",{lines:true,lineFamily:true});
  assert.ok(withFamily.fans.length>1);
  for (const pair of withFamily.fans) {
    pair.forEach((line,i)=>close(dot(line,withFamily.e[i].p),0));
  }
});

test("correct correspondences satisfy the epipolar constraint for different intrinsics",()=>{
  const a=calibrate(camera([.3,-.4,0],{yaw:26,pitch:-5,roll:8,fx:511,fy:476,cx:287,cy:256}));
  const b=calibrate(camera([2.1,.7,.1],{yaw:-17,pitch:15,roll:-8,fx:402,fy:430,cx:348,cy:220}));
  for (const X of [[-.3,-.5,2.5],[1.5,.8,7.5],[2,-.3,10],[.3,1.2,4.3]]) {
    const g=stereo(a,b,X);
    close(g.residual,0);
    close(dot(g.l[0],g.p[0].p),0);
  }
  const X=[1.5,.8,7.5], g=stereo(a,b,X);
  close(timesVector(g.relativeR,toCamera(a,X)).map((x,i)=>x+g.relativeT[i]),toCamera(b,X));
  assert.ok(length(g.E.flat())>0);
});

test("parallel horizontal cameras have infinite epipoles and correct metric depth",()=>{
  const [cameras,X]=rig("parallel");
  for (const Z of [3,6,12]) {
    const point = [...X.slice(0,2),Z];
    const g=stereo(...cameras,point);
    assert.ok(g.e.every(e=>e.status==="at infinity" && e.p===null));
    close(g.p[0].p[1],g.p[1].p[1]);
    close(g.l[1][0],0);
    close(rectifiedDepth(...cameras,g).depth,Z);
    assert.ok(rectifiedDepth(...cameras,g,2).depth<Z);
  }
  const [a,b]=rig("visible")[0];
  assert.equal(rectifiedDepth(a,b,stereo(a,b,X)).rectified,false);
});

test("out-of-image, camera plane, and behind-camera projections have explicit states",()=>{
  const c=calibrate(camera([0,0,0]));
  assert.equal(project(c,[6,0,2]).status,"outside image");
  assert.equal(project(c,[1,0,0]).p,null);
  assert.equal(project(c,[0,0,-3]).status,"behind camera");
  assert.equal(projectSegment(c,[0,0,-3],[1,0,-2]),null);
  assert.ok(projectSegment(c,[0,0,-3],[1,0,2]).flat().every(Number.isFinite));
  const outside=calibrate(camera([1,0,.05]));
  const behind=calibrate(camera([.2,0,-3]));
  assert.equal(stereo(c,outside,[0,0,4]).e[0].status,"outside image");
  assert.equal(stereo(c,behind,[0,0,4]).e[0].status,"behind camera");
});

test("pure rotation and coincident centers have no defined epipolar lines",()=>{
  const c=calibrate(camera([1,2,3]));
  const rotated=calibrate(camera([1,2,3],{yaw:65,pitch:8}));
  const g=stereo(c,rotated,[0,1,8]);
  assert.ok(g.e.every(e=>e.p===null && e.status==="undefined (same center)"));
  assert.deepEqual(g.l,[null,null]);
  close(g.E.flat(),new Array(9).fill(0));
  close(g.F.flat(),new Array(9).fill(0));
  assert.equal(g.residual,null);
});

test("image line clipping handles horizontal, vertical, offscreen and degenerate lines",()=>{
  close(clipLine([0,1,-31],640,480),[[0,31],[640,31]]);
  close(clipLine([1,0,-120],640,480),[[120,0],[120,480]]);
  assert.equal(clipLine([0,0,0],640,480),null);
  assert.equal(clipLine([0,1,-500],640,480),null);
});

test("the drawn sphere silhouette is tangent to the same world sphere",()=>{
  const c=calibrate(camera([.3,-.4,0],{yaw:26,pitch:-5,roll:8,fx:511,fy:476,cx:287,cy:256}));
  const X=[1.5,.8,7.5], local=toCamera(c,X);
  const outline=sphereOutline(c,X);
  assert.equal(outline.length,48);
  for (const pixel of outline) {
    const direction=ray(c,pixel);
    const along=dot(local,direction)/length(direction);
    close(Math.sqrt(dot(local,local)-along**2),objectRadius);
  }
});
