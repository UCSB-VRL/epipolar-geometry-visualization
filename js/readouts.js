import {atDepth, length, planeDepth, subtract} from "./geometry.js";

export const num = (value, precision=2) => Number.isFinite(value) ? (Math.abs(value)<10**(-precision)/2 ? (0).toFixed(precision) : value.toFixed(precision)) : "—";
export const vec = (values, precision=2) => values ? "("+values.map(x=>num(x,precision)).join(", ")+")" : "undefined";
const subscript = ["₁","₂"];
const matrixLine = rows => rows.map(row=>vec(row)).join("  ");

export function calculation(camera,result,X) {
  const {local:[x,y,z],h,p,r} = result;
  const out = [
    ["World point","X = "+vec(X)+" world units"],
    ["Camera pose","C = "+vec(camera.C)+"  |  R rows "+matrixLine(camera.R)],
    ["Camera coordinates","R(X − C) = R · "+vec(subtract(X,camera.C))+" = "+vec(result.local)],
    ["Normalized viewing ray",r ? "r = K⁻¹p = (Xc/Zc, Yc/Zc, 1) = "+vec(r,4) : "Zc = 0, so the ray cannot be scaled to a third component of 1."],
    ["Intrinsics","K rows "+matrixLine(camera.K)],
    ["Homogeneous projection","pₕ = K · "+vec(result.local)+" = "+vec(h)],
    ["Perspective division",p ? "p = "+vec(h)+" / "+num(h[2])+" = "+vec(p) : "The denominator is zero. This direction has no finite pixel."],
    ["Pixel result",p ? "u = "+num(camera.fx,1)+" · "+num(x)+" / "+num(z)+" + "+num(camera.cx,1)+" = "+num(p[0])+
      " px;   v = "+num(camera.fy,1)+" · "+num(y)+" / "+num(z)+" + "+num(camera.cy,1)+" = "+num(p[1])+" px  ·  "+result.status : "No finite pixel"],
  ];
  return out;
}

export function depthText(depth,camera,error,actualDepth) {
  if (!depth.rectified) return ["Horizontal disparity requires parallel, horizontally separated cameras with matching intrinsics."];
  if (!Number.isFinite(depth.d)) return ["Depth requires the point to be in front of both cameras."];
  const lines = ["d = u₁ − u₂ = "+num(depth.d)+" px"];
  if (error) lines.push("Measured disparity = "+num(depth.d)+" + ("+num(error)+") = "+num(depth.measured)+" px");
  lines.push(depth.valid
    ? "Z = fₓ B / d = "+num(camera.fx,1)+" × "+num(depth.B)+" / "+num(depth.measured)+" = "+num(depth.depth)+" units  |  actual Z = "+num(actualDepth)
    : "A nonzero disparity with the correct sign and a nonzero baseline are needed for finite forward depth.");
  return lines;
}

export function describePart(key,model) {
  if (key==="X") return ["Scene point X","The center of the object in world coordinates.",vec(model.X)+" world units"];
  if (key==="baseline") return ["Baseline B","The segment from Camera 1’s center to Camera 2’s center.","B = "+num(model.B)+" units"];
  if (key==="epiPlane") {
    return ["Epipolar plane Π","The plane through C₁, C₂ and X. Its intersections with the image planes give the epipolar lines.",
      model.B<1e-8 ? "Undefined for coincident centers" : "C₁ "+vec(model.cameras[0].C)+"  C₂ "+vec(model.cameras[1].C)+"  X "+vec(model.X)];
  }
  if (key==="worldAxes") return ["World axes","The world frame in which X and the camera centers are specified.","+X right, +Y down, +Z forward"];
  if (key.startsWith("candidate")) {
    const item = model.candidates.find(c=>c.label===key.at(-1));
    return item ? ["Candidate "+item.label,"A point at a different depth on the first viewing ray.","X = "+vec(item.X)+"  p₁ = "+vec(item.p[0].p)] : describePart("X",model);
  }
  const i = key.endsWith("2") ? 1 : 0;
  const c = model.cameras[i], suffix = subscript[i], p = model.p[i], e = model.e[i];
  switch (key.slice(0,-1)) {
    case "c": return ["Camera "+(i+1)+" center","The pinhole in world coordinates. Rotation is applied about this center.","C"+suffix+" = "+vec(c.C)+"  yaw "+num(c.yaw,1)+"°  pitch "+num(c.pitch,1)+"°  roll "+num(c.roll,1)+"°"];
    case "p": return ["Projection p"+suffix,"The homogeneous pixel after dividing by camera depth.",p.p ? "p"+suffix+" = "+vec(p.p)+" · "+p.status : "pₕ = "+vec(p.h)+" · "+p.status];
    case "e": return ["Epipole e"+suffix,"The projection of the other camera’s pinhole. Moving X leaves this projection fixed.",
      (e.p ? "e"+suffix+" = "+vec(e.p) : "eₕ = "+vec(e.h))+" · "+e.status];
    case "l": return ["Epipolar line ℓ"+suffix,"Possible matches lie on this line in pixel coordinates. Its coefficients satisfy au + bv + c = 0.",
      model.l[i] ? "ℓ"+suffix+" = "+vec(model.l[i],6) : "Undefined for this geometry"];
    case "ray": return ["Viewing ray "+(i+1),"A line from the pinhole through X. K⁻¹p gives a direction in camera coordinates.","r = "+vec(p.r,4)];
    case "planes":
    case "plane": return ["Virtual image plane I"+suffix,"The pixel rectangle back-projected to a fixed drawing depth. Changing focal length changes its visible angle.",
      c.width+" × "+c.height+" px   |   drawing depth "+num(planeDepth)+" units"];
    case "optical": return ["Optical axis "+(i+1),"The camera’s forward axis meets its image at the principal point.","fx = "+num(c.fx,1)+" px   |   fy = "+num(c.fy,1)+" px"];
    case "axes": return ["Camera "+(i+1)+" axes","The local camera frame. R rotates world directions into these coordinates.","R rows "+matrixLine(c.R)];
    case "frustum": return ["Viewing frustum "+(i+1),"Rays through the image corners bound the visible region.","Top-left at drawing depth "+vec(atDepth(c,[0,0],planeDepth))];
    case "principal": return ["Principal point "+(i+1),"The optical axis intersects the pixel plane here.","(cx, cy) = "+vec([c.cx,c.cy])+" px"];
    default: return describePart("X",model);
  }
}

export function matrixReadouts(model) {
  const [c1,c2] = model.cameras;
  const format = rows => rows.map(row=>row.map(value=>num(value,5).padStart(10)).join(" ")).join("\n");
  const entries = [
    ["K₁ · intrinsics",c1.K], ["K₂ · intrinsics",c2.K],
    ["R₁ · world to camera",c1.R], ["R₂ · world to camera",c2.R],
    ["t₁ = −R₁C₁",c1.t.map(v=>[v])], ["t₂ = −R₂C₂",c2.t.map(v=>[v])],
    ["P₁ = K₁[R₁ | t₁]",c1.P], ["P₂ = K₂[R₂ | t₂]",c2.P],
    ["R₂₁ = R₂R₁ᵀ",model.relativeR], ["t₂₁ = t₂ − R₂₁t₁",model.relativeT.map(v=>[v])],
    ["E = [t₂₁]× R₂₁",model.E],
  ].map(([title,value])=>[title,format(value)]);
  const F = model.F.map(row=>row.map(v=>Number(v).toExponential(4).padStart(12)).join(" ")).join("\n");
  entries.push(["F = K₂⁻ᵀ E K₁⁻¹",F]);
  entries.push(["ℓ₁ = Fᵀp₂, ℓ₂ = Fp₁",model.l.map((v,i)=>"ℓ"+subscript[i]+" = "+vec(v,7)).join("\n")]);
  entries.push(["p₂ᵀ F p₁ · residual",
    model.residual===null ? "Undefined for this geometry" :
      model.residual.toExponential(4)+"\nDistance to ℓ₂: "+(length(model.l[1].slice(0,2))>1e-12 ? (Math.abs(model.residual)/length(model.l[1].slice(0,2))).toExponential(3)+" px" : "undefined"),
  ]);
  return entries;
}
