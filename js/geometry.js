/** Right-handed world and camera coordinates: +x right, +y down, +z forward. */
export const EPS = 1e-9;
export const add = (a, b) => a.map((v, i) => v + b[i]);
export const subtract = (a, b) => a.map((v, i) => v - b[i]);
export const scale = (v, s) => v.map(x => x * s);
export const dot = (a, b) => a.reduce((sum, x, i) => sum + x * b[i], 0);
export const cross = ([a, b, c], [d, e, f]) => [b*f-c*e, c*d-a*f, a*e-b*d];
export const length = v => Math.hypot(...v);
export const transpose = A => A[0].map((_, i) => A.map(row => row[i]));
export const timesVector = (A, v) => A.map(row => dot(row, v));
export const multiply = (A, B) => {
  const columns = transpose(B);
  return A.map(row => columns.map(col => dot(row, col)));
};
export const skew = ([x, y, z]) => [[0,-z,y], [z,0,-x], [-y,x,0]];
const radians = angle => angle * Math.PI / 180;

export function cameraRotation({yaw, pitch, roll}) {
  const [y, p, r] = [yaw, pitch, roll].map(radians);
  const [cy, sy, cp, sp, cr, sr] = [Math.cos(y), Math.sin(y), Math.cos(p), Math.sin(p), Math.cos(r), Math.sin(r)];
  const yawMatrix = [[cy,0,sy], [0,1,0], [-sy,0,cy]];
  const pitchMatrix = [[1,0,0], [0,cp,-sp], [0,sp,cp]];
  const rollMatrix = [[cr,-sr,0], [sr,cr,0], [0,0,1]];
  return transpose(multiply(multiply(yawMatrix, pitchMatrix), rollMatrix));
}

export function calibrate(settings) {
  const {C, fx, fy, cx, cy} = settings;
  const R = cameraRotation(settings);
  const Rt = transpose(R);
  const t = scale(timesVector(R, C), -1);
  const K = [[fx,0,cx], [0,fy,cy], [0,0,1]];
  const Ki = [[1/fx,0,-cx/fx], [0,1/fy,-cy/fy], [0,0,1]];
  const P = multiply(K, R.map((row, i) => [...row, t[i]]));
  return {...settings, R, Rt, t, K, Ki, P};
}

export const toCamera = (camera, X) => timesVector(camera.R, subtract(X, camera.C));
export const fromCamera = (camera, X) => add(camera.C, timesVector(camera.Rt, X));
export const ray = (camera, p) => timesVector(camera.Ki, [...p.slice(0,2), 1]);
export const atDepth = (camera, p, Z) => fromCamera(camera, scale(ray(camera, p), Z));

export function project(camera, X) {
  const local = toCamera(camera, X);
  const h = timesVector(camera.P, [...X, 1]);
  if (Math.abs(local[2]) < EPS) return {local, h, p:null, r:null, status:"at infinity"};
  const p = h.map(x => x / h[2]);
  const inside = p[0] >= 0 && p[0] <= camera.width && p[1] >= 0 && p[1] <= camera.height;
  return {local, h, p, r:ray(camera, p), status:local[2] < 0 ? "behind camera" : inside ? "visible" : "outside image"};
}

export function projectSegment(camera, A, B, near = 0.025) {
  let a = toCamera(camera, A);
  let b = toCamera(camera, B);
  if (a[2] < near && b[2] < near) return null;
  if (a[2] < near) a = add(a, scale(subtract(b,a), (near-a[2])/(b[2]-a[2])));
  if (b[2] < near) b = add(b, scale(subtract(a,b), (near-b[2])/(a[2]-b[2])));
  return [a,b].map(v => timesVector(camera.K, v).slice(0,2).map(x => x/v[2]));
}

function epipole(camera, other) {
  if (length(subtract(camera.C, other.C)) < EPS) {
    return {local:[0,0,0], h:[0,0,0], p:null, r:null, status:"undefined (same center)"};
  }
  return project(camera, other.C);
}

export function stereo(c1, c2, X) {
  const relativeR = multiply(c2.R, c1.Rt);
  const relativeT = subtract(c2.t, timesVector(relativeR, c1.t));
  const B = length(subtract(c2.C, c1.C));
  const E = multiply(skew(relativeT), relativeR);
  const F = multiply(multiply(transpose(c2.Ki), E), c1.Ki);
  const p = [project(c1,X), project(c2,X)];
  const e = [epipole(c1,c2), epipole(c2,c1)];
  const l = [p[1].p && B > EPS ? timesVector(transpose(F), p[1].p) : null,
             p[0].p && B > EPS ? timesVector(F, p[0].p) : null];
  const residual = l[1] && p[1].p ? dot(p[1].p, l[1]) : null;
  return {cameras:[c1,c2], X, p, e, l, B, E, F, relativeR, relativeT, residual};
}

export function clipLine(line, width, height) {
  if (!line) return null;
  const [a,b,c] = line;
  const norm = Math.hypot(a,b);
  if (norm < EPS) return null;
  const points = [];
  const insert = (x, y) => {
    if (x >= -EPS && y >= -EPS && x <= width+EPS && y <= height+EPS &&
        !points.some(([u,v]) => Math.hypot(u-x,v-y) < 1e-5)) points.push([x,y]);
  };
  if (Math.abs(b/norm) > EPS) {
    insert(0, -c/b);
    insert(width, -(a*width+c)/b);
  }
  if (Math.abs(a/norm) > EPS) {
    insert(-c/a, 0);
    insert(-(b*height+c)/a, height);
  }
  return points.length === 2 ? points : null;
}

export function rectifiedDepth(c1, c2, result, error = 0) {
  const baseline = toCamera(c1, c2.C);
  const sameRotation = c1.R.every((row,i) => row.every((v,j) => Math.abs(v-c2.R[i][j]) < 1e-7));
  const sameIntrinsics = ["fx","fy","cx","cy"].every(k => Math.abs(c1[k]-c2[k]) < 1e-7);
  const rectified = sameRotation && sameIntrinsics && Math.abs(baseline[1]) < 1e-7 && Math.abs(baseline[2]) < 1e-7;
  if (!rectified || !result.p.every(p => p.local[2] > EPS)) return {rectified, valid:false};
  const d = result.p[0].p[0] - result.p[1].p[0];
  const measured = d + error;
  const valid = Math.abs(measured) > EPS && Math.abs(baseline[0]) > EPS && measured * baseline[0] > 0;
  return {rectified, valid, d, measured, B:baseline[0], depth:valid ? c1.fx * baseline[0] / measured : null};
}

export const objectRadius = .31;

/** Project the contour of the sphere using the circle of tangent points. */
export function sphereOutline(camera, center, radius = objectRadius) {
  const local = toCamera(camera,center);
  if (local[2]<=radius) return [];
  const distance = length(local);
  const axis = scale(local,1/distance);
  const horizontal = cross([0,1,0],axis);
  const u = scale(horizontal,1/length(horizontal));
  const v = cross(axis,u);
  const ratio = radius/distance;
  const tangentCenter = scale(local,1-ratio**2);
  const tangentRadius = radius*Math.sqrt(1-ratio**2);
  return Array.from({length:48},(_,i)=>{
    const angle = i*Math.PI/24;
    const tangent = add(tangentCenter,scale(add(scale(u,Math.cos(angle)),scale(v,Math.sin(angle))),tangentRadius));
    const h = timesVector(camera.K,tangent);
    return h.slice(0,2).map(value=>value/h[2]);
  });
}

/** Shared camera body, lens barrel, glass and front aperture, behind the pinhole. */
export function cameraParts(camera) {
  function extrude(role, profile, back, front) {
    const edge = profile.map((_,i)=>i);
    const n = edge.length;
    return {
      role,
      vertices:[...profile.map(([x,y])=>[x,y,back]),...profile.map(([x,y])=>[x,y,front])]
        .map(point=>fromCamera(camera,point)),
      faces:[edge.slice().reverse(),edge.map(i=>i+n),...edge.map(i=>[i,(i+1)%n,(i+1)%n+n,i+n])],
    };
  }
  const chamfered = [[-.27,-.22],[.27,-.22],[.33,-.16],[.33,.16],
    [.27,.22],[-.27,.22],[-.33,.16],[-.33,-.16]];
  const ring = radius => Array.from({length:32},(_,i)=>{
    const angle = i*Math.PI/16;
    return [radius*Math.cos(angle),radius*Math.sin(angle)];
  });
  return [
    extrude("body",chamfered,-.62,-.245),
    extrude("finder",[[-.096,-.32],[.11,-.32],[.175,-.21],[-.16,-.21]],-.55,-.34),
    extrude("barrel",ring(.186),-.246,-.026),
    extrude("rim",ring(.187),-.060,-.021),
    extrude("glass",ring(.138),-.023,-.013),
    extrude("aperture",ring(.059),-.015,-.006),
  ];
}
export const planeDepth = 1.15;
export const imageCorners = c => [
  [0,0],[c.width,0],[c.width,c.height],[0,c.height],
].map(p => atDepth(c,p,planeDepth));
