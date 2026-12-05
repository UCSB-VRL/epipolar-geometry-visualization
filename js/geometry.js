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

export const BOX_EDGES = [[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]];
export const BOX_FACES = [[0,1,2,3],[4,7,6,5],[0,4,5,1],[1,5,6,2],[2,6,7,3],[3,7,4,0]];
export function boxVertices(center, half) {
  return [
    [-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],
    [-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1],
  ].map(sign => add(center, sign.map((v,i) => v * half[i])));
}
export const objectVertices = X => boxVertices(X, [.30,.30,.30]);
export const cameraVertices = c => boxVertices([0,0,-.26],[.25,.18,.23]).map(v => fromCamera(c,v));
export const planeDepth = 1.15;
export const imageCorners = c => [
  [0,0],[c.width,0],[c.width,c.height],[0,c.height],
].map(p => atDepth(c,p,planeDepth));
