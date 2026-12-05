import {cameraParts, clipLine, project, sphereOutline} from "./geometry.js";
import {cameraPaint, COLORS} from "./lessons.js";

const place = (ctx, p) => ctx.moveTo(p[0],p[1]);
const drawTo = (ctx, p) => ctx.lineTo(p[0],p[1]);

function line(ctx, points, color, width) {
  if (!points) return;
  ctx.beginPath();
  place(ctx,points[0]);
  for (const point of points.slice(1)) drawTo(ctx,point);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

function pointLabel(ctx,text,x,y,color,bounds,align="right") {
  const size = Math.max(21,13/(bounds.cssScale || 1));
  ctx.font='650 '+size+'px system-ui';
  const width = ctx.measureText(text).width;
  const offset = align==="left" ? -width-13 : align==="center" ? -width/2 : 13;
  const lx = Math.max(5,Math.min(bounds.width-width-5,x+offset));
  const ly = Math.max(size,Math.min(bounds.height-5,y));
  ctx.strokeStyle="#fff";
  ctx.lineWidth=3.5;
  ctx.strokeText(text,lx,ly);
  ctx.fillStyle=color;
  ctx.fillText(text,lx,ly);
}

function dot(ctx, point, color, radius, label, bounds, labelColor=color, align="right") {
  const [x,y] = point;
  ctx.beginPath();
  ctx.arc(x,y,radius,0,Math.PI*2);
  ctx.fillStyle=color;
  ctx.fill();
  ctx.strokeStyle="#fff";
  ctx.lineWidth=radius<5?1.7:2.8;
  ctx.stroke();
  if (label) pointLabel(ctx,label,x,y-12,labelColor,bounds,align);
}

function polygon(ctx,points,fill) {
  ctx.beginPath();
  place(ctx,points[0]);
  for (const point of points.slice(1)) drawTo(ctx,point);
  ctx.closePath();
  ctx.fillStyle=fill;
  ctx.fill();
}

function drawCamera(ctx, viewer, other, index) {
  const paint = cameraPaint(index);
  const faces = cameraParts(other).flatMap(part=>{
    const projected = part.vertices.map(v=>project(viewer,v));
    return part.faces.map(face=>{
      const vertices = face.map(i=>projected[i]);
      if (vertices.some(v=>v.local[2]<=.025)) return null;
      const depth = vertices.reduce((sum,v)=>sum+v.local[2],0)/vertices.length;
      return {points:vertices.map(v=>v.p), depth, role:part.role};
    }).filter(Boolean);
  });
  for (const {points,role} of faces.sort((a,b)=>b.depth-a.depth)) {
    polygon(ctx,points,paint[role]);
  }
}

function drawSphere(ctx, camera, center) {
  const outline = sphereOutline(camera,center);
  if (!outline.length) return;
  const [x,y] = project(camera,center).p;
  const radius = Math.max(...outline.map(p=>Math.hypot(p[0]-x,p[1]-y)));
  if (!radius) return;
  const shade = ctx.createRadialGradient(x-.31*radius,y-.31*radius,.05*radius,x,y,1.15*radius);
  shade.addColorStop(0,"#fff1da");
  shade.addColorStop(1,"#ea8c41");
  polygon(ctx,outline,shade);
  ctx.lineWidth=1.6;
  ctx.strokeStyle="#b96b2d";
  ctx.stroke();
}

function planeGrid(ctx,camera) {
  const {width,height} = camera;
  ctx.fillStyle="#f7fbfe";
  ctx.fillRect(0,0,width,height);
  for (let i=1;i<8;i++) line(ctx,[[width*i/8,0],[width*i/8,height]],"#dce8f1",1.35);
  for (let i=1;i<6;i++) line(ctx,[[0,height*i/6],[width,height*i/6]],"#dce8f1",1.35);
}

function sensorBorder(ctx,camera,color,cssScale) {
  const width=1.6/cssScale;
  ctx.lineWidth=width;
  ctx.strokeStyle=color;
  ctx.strokeRect(width/2,width/2,camera.width-width,camera.height-width);
}

function principalPoint(ctx,c) {
  line(ctx,[[c.cx-12,c.cy],[c.cx+12,c.cy]],"#596c7c",2);
  line(ctx,[[c.cx,c.cy-12],[c.cx,c.cy+12]],"#596c7c",2);
}

function setup(canvas,camera) {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(devicePixelRatio || 1, 2);
  const w = Math.round(rect.width*dpr), h = Math.round(rect.height*dpr);
  if (!w || !h) return null;
  if (canvas.width!==w || canvas.height!==h) {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(1,0,0,1,0,0);
  ctx.fillStyle="#edf4f9";
  ctx.fillRect(0,0,w,h);
  const s = Math.min(w/camera.width,h/camera.height);
  const left = (w-camera.width*s)/2, top = (h-camera.height*s)/2;
  ctx.setTransform(s,0,0,s,left,top);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0,0,camera.width,camera.height);
  ctx.clip();
  return {ctx,cssScale:s/dpr,pixel:(x,y)=>[(x*dpr-left)/s,(y*dpr-top)/s]};
}

export class SensorView {
  constructor(canvas,index,onSelect) {
    this.canvas = canvas;
    this.index = index;
    this.select = onSelect;
    this.hits = [];
    new ResizeObserver(() => this.draw()).observe(canvas);
    canvas.addEventListener("click",event => {
      if (!this.pixel) return;
      const rect = canvas.getBoundingClientRect();
      const [x,y] = this.pixel(event.clientX-rect.left,event.clientY-rect.top);
      const nearest = this.hits.find(({p,r}) => Math.hypot(x-p[0],y-p[1])<r);
      if (nearest) this.select(nearest.key);
      else if (this.line) {
        const [a,b,c] = this.line;
        if (Math.abs(a*x+b*y+c)/Math.hypot(a,b) < 14) this.select("l"+(this.index+1));
      }
    });
  }

  update(model) {
    this.model = model;
    this.draw();
  }

  draw() {
    if (!this.model) return;
    const {cameras,p,e,l,fans,X,layers,candidates,oneCamera,displayLines} = this.model;
    const i = this.index, c = cameras[i], id = i+1, color = COLORS.camera[i];
    const frame = setup(this.canvas,c);
    if (!frame) return;
    const {ctx,pixel} = frame;
    const bounds = {width:c.width, height:c.height, cssScale:frame.cssScale};
    this.pixel = pixel;
    this.hits = [];
    this.line = null;
    planeGrid(ctx,c);
    principalPoint(ctx,c);
    this.hits.push({p:[c.cx,c.cy], key:"principal"+id, r:16});
    if (!oneCamera && layers.bodies) drawCamera(ctx,c,cameras[1-i],1-i);
    if (displayLines[i]) {
      for (const fan of fans) line(ctx,clipLine(fan[i],c.width,c.height),"#c0a1dc",1/frame.cssScale);
      line(ctx,clipLine(l[i],c.width,c.height),COLORS.epi,2.1/frame.cssScale);
      this.line = l[i];
    }
    const visible = layers.candidates ? candidates.filter(item=>item.p[i].status==="visible") : [];
    const candidateRadius = Math.max(7,4.55/frame.cssScale);
    ctx.globalAlpha=visible.length ? .33 : 1;
    drawSphere(ctx,c,X);
    ctx.globalAlpha=1;
    if (i===1) {
      for (const item of visible) {
        const point = item.p[i].p;
        dot(ctx,point,item.color,candidateRadius,null,bounds);
        pointLabel(ctx,item.label,point[0],point[1]-candidateRadius-7,item.color,bounds,"center");
        this.hits.unshift({p:point,key:"candidate"+item.label,r:candidateRadius+4});
      }
    }
    if (p[i].status==="visible") {
      const point=p[i].p;
      if (i===1 && visible.length) {
        const radius=candidateRadius+5;
        ctx.beginPath();
        ctx.arc(point[0],point[1],radius,0,Math.PI*2);
        ctx.lineWidth=1.8/frame.cssScale;
        ctx.strokeStyle=color;
        ctx.stroke();
        pointLabel(ctx,"p₂",point[0],point[1]+radius+Math.max(19,11/frame.cssScale),color,bounds,"center");
        this.hits.push({p:point,key:"p2",r:radius+5});
      } else {
        dot(ctx,point,color,Math.max(7.7,4.55/frame.cssScale),i===0?(visible.length?"p₁ (A–D)":"p₁"):"p₂",bounds);
        this.hits.unshift({p:point,key:"p"+id,r:16});
      }
    }
    if (layers.epipoles && !oneCamera && e[i].status==="visible") {
      const point = e[i].p;
      const [x,y] = point;
      line(ctx,[[x-11,y],[x+11,y]],COLORS.camera[1-i],2.4);
      line(ctx,[[x,y-11],[x,y+11]],COLORS.camera[1-i],2.4);
      dot(ctx,point,COLORS.epi,Math.max(8,5.2/frame.cssScale),id===1?"e₁":"e₂",bounds,COLORS.epi,"left");
      this.hits.unshift({p:point,key:"e"+id,r:18});
    }
    if (p[i].status!=="visible") {
      ctx.font='600 22px system-ui';
      ctx.fillStyle=COLORS.ink;
      ctx.fillText("X · "+p[i].status,20,c.height-19);
    }
    sensorBorder(ctx,c,i===0?"#8fb1cd":"#88b8aa",frame.cssScale);
    ctx.restore();
  }
}

export class DisparityView {
  constructor(canvas) {
    this.canvas = canvas;
    new ResizeObserver(()=>this.draw()).observe(canvas);
  }

  update(model, depth) {
    this.model = model;
    this.depth = depth;
    this.draw();
  }

  draw() {
    if (!this.model) return;
    const {cameras,p} = this.model;
    const c = cameras[0], frame = setup(this.canvas,c);
    if (!frame) return;
    const {ctx} = frame;
    const bounds = {width:c.width, height:c.height, cssScale:frame.cssScale};
    planeGrid(ctx,c);
    if (!this.depth.rectified) {
      ctx.font="600 23px system-ui";
      ctx.fillStyle=COLORS.ink;
      ctx.fillText("Overlay requires rectified stereo",30,60);
    } else if (p.every(item=>item.status==="visible")) {
      const [a,b] = p.map(item=>item.p);
      const y = Math.max(32,a[1]-49);
      line(ctx,[[a[0],a[1]],[a[0],y],[b[0],y],[b[0],b[1]]],COLORS.ink,2.5);
      [a,b].forEach((point,i)=>dot(ctx,point,COLORS.camera[i],9,i===0?"u₁":"u₂",bounds));
      ctx.font="600 22px system-ui";
      ctx.fillStyle=COLORS.ink;
      const label = "d = "+this.depth.d.toFixed(1)+" px";
      ctx.fillText(label,(a[0]+b[0]-ctx.measureText(label).width)/2,y-10);
    }
    sensorBorder(ctx,c,"#a3b7c6",frame.cssScale);
    ctx.restore();
  }
}
