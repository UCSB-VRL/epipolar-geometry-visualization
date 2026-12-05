import * as T from "three";
import {OrbitControls} from "three/addons/controls/OrbitControls.js";
import {Line2} from "three/addons/lines/Line2.js";
import {LineGeometry} from "three/addons/lines/LineGeometry.js";
import {LineMaterial} from "three/addons/lines/LineMaterial.js";
import {
  add, atDepth, cameraParts, clipLine, cross, fromCamera,
  imageCorners, length, objectRadius, planeDepth, scale, subtract,
} from "./geometry.js";
import {cameraPaint, COLORS} from "./lessons.js";

const three = ([x,y,z]) => new T.Vector3(x,-y,-z);
const world = ({x,y,z}) => [x,-y,-z];
const camSymbol = ["₁","₂"];
const overlaps = (a,b) => a[0]<b[2] && a[2]>b[0] && a[1]<b[3] && a[3]>b[1];
const FLOOR_Y = -1.55;
const STUDIO = {halfWidth:8,near:-3.5,far:15.5,wallHeight:1.9};
const PREVIEW_STUDIO = {halfWidth:4.25,near:-1.75,far:5.75,wallHeight:1.05};

function studioBackdrop({halfWidth,near,far,wallHeight}) {
  const group=new T.Group();
  const width=2*halfWidth, depth=far-near, centerZ=-(near+far)/2;
  const surface=(w,h,color)=>new T.Mesh(new T.PlaneGeometry(w,h),
    new T.MeshBasicMaterial({color,depthWrite:false}));
  const floor=surface(width,depth,"#eaf2f8");
  floor.rotation.x=-Math.PI/2;
  floor.position.set(0,FLOOR_Y,centerZ);
  floor.renderOrder=-5;
  group.add(floor);

  // Inward-facing walls recede into the background on whichever side the viewer is on.
  const walls=[
    [width,0,-far,0],[width,0,-near,Math.PI],
    [depth,-halfWidth,centerZ,Math.PI/2],[depth,halfWidth,centerZ,-Math.PI/2],
  ];
  for (const [length,x,z,rotation] of walls) {
    const wall=surface(length,wallHeight,"#e3edf5");
    wall.rotation.y=rotation;
    wall.position.set(x,FLOOR_Y+wallHeight/2,z);
    wall.renderOrder=-4;
    const cap=surface(length,.035,"#b3c7d7");
    cap.position.set(0,wallHeight/2-.0175,.002);
    cap.renderOrder=-3;
    wall.add(cap);
    group.add(wall);
  }

  const gridPoints=[];
  for (let x=Math.ceil(-halfWidth); x<halfWidth; x++) {
    gridPoints.push(new T.Vector3(x,FLOOR_Y+.004,-near),new T.Vector3(x,FLOOR_Y+.004,-far));
  }
  for (let z=Math.ceil(near); z<far; z++) {
    gridPoints.push(new T.Vector3(-halfWidth,FLOOR_Y+.004,-z),new T.Vector3(halfWidth,FLOOR_Y+.004,-z));
  }
  const grid=new T.LineSegments(new T.BufferGeometry().setFromPoints(gridPoints),
    new T.LineBasicMaterial({color:"#ccdce8",depthWrite:false}));
  grid.renderOrder=-2;
  group.add(grid);

  const perimeter=[[-halfWidth,-near],[halfWidth,-near],[halfWidth,-far],[-halfWidth,-far],[-halfWidth,-near]];
  const edge=new T.Line(new T.BufferGeometry().setFromPoints(perimeter.map(([x,z])=>new T.Vector3(x,FLOOR_Y+.006,z))),
    new T.LineBasicMaterial({color:"#a9bfd0",depthWrite:false}));
  edge.renderOrder=-1;
  group.add(edge);
  return {group,grid};
}

function shadowTexture() {
  const canvas=document.createElement("canvas");
  canvas.width=canvas.height=96;
  const ctx=canvas.getContext("2d");
  const gradient=ctx.createRadialGradient(48,48,0,48,48,47);
  gradient.addColorStop(0,"rgba(47,75,104,.47)");
  gradient.addColorStop(.46,"rgba(47,75,104,.27)");
  gradient.addColorStop(1,"rgba(47,75,104,0)");
  ctx.fillStyle=gradient;
  ctx.fillRect(0,0,96,96);
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;
  return texture;
}

// Drawing helpers own no camera geometry; all vertices arrive in world coordinates.
function mesh(vertices, faces, color, key, opacity) {
  const pos = [];
  for (const face of faces) {
    for (let n=1; n+1<face.length; n++) {
      for (const i of [face[0],face[n],face[n+1]]) three(vertices[i]).toArray(pos,pos.length);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position",new T.Float32BufferAttribute(pos,3));
  geometry.computeVertexNormals();
  const material = new T.MeshStandardMaterial({
    color, side:T.DoubleSide, opacity, transparent:opacity<1, depthWrite:opacity===1,
    roughness:.74, metalness:0,
  });
  const object = new T.Mesh(geometry,material);
  object.userData.key = key;
  return object;
}

export class WorldView {
  constructor(container, onSelect, onDrag, {preview=false} = {}) {
    this.container = container;
    this.onSelect = onSelect;
    this.onDrag = onDrag;
    this.preview = preview;
    this.renderer = new T.WebGLRenderer({antialias:true, alpha:false});
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setClearColor("#f3f8fc");
    this.canvas = this.renderer.domElement;
    if (preview) {
      this.canvas.setAttribute("role","img");
      this.canvas.setAttribute("aria-label","Orbiting view of two cameras, the projected point, and the two epipoles.");
    } else {
      this.canvas.tabIndex = 0;
      this.canvas.setAttribute("aria-label","Interactive 3D scene. Drag to orbit, Shift-drag to pan, scroll to zoom. Use arrow keys to orbit.");
    }
    container.append(this.canvas);
    this.labels = document.createElement("div");
    this.labels.className = "world-labels";
    this.labels.setAttribute("aria-hidden","true");
    container.append(this.labels);
    this.scene = new T.Scene();
    this.scene.fog = new T.Fog("#f3f8fc", 26, 46);
    this.scene.add(new T.HemisphereLight("#fbfeff","#a9b8c7",2.2));
    const sunlight = new T.DirectionalLight("#ffffff",2.35);
    sunlight.position.set(-4,8,3);
    this.scene.add(sunlight);
    this.dynamic = new T.Group();
    this.scene.add(this.dynamic);
    this.studio = preview ? PREVIEW_STUDIO : STUDIO;
    const {group,grid}=studioBackdrop(this.studio);
    this.grid=grid;
    this.scene.add(group);
    this.shadowTexture=shadowTexture();
    this.orbit = new T.PerspectiveCamera(40,1,.06,150);
    this.firstPerson = new T.PerspectiveCamera();
    this.controls = new OrbitControls(this.orbit,this.canvas);
    this.controls.minDistance = 1.6;
    this.controls.maxDistance = 36;
    this.controls.cursor.set(0,-.2,-4);
    this.controls.maxTargetRadius = 13;
    this.controls.addEventListener("change",() => this.render());
    this.raycaster = new T.Raycaster();
    this.raycaster.params.Line.threshold = .115;
    this.raycaster.params.Line2 = {threshold:4};
    this.raycaster.params.Points.threshold = .12;
    this.view = "perspective";
    this.markers = [];
    this.pointTextures = new Map();
    this.setView("perspective");
    if (preview) this.controls.dispose();
    else this.bindPointers();
    new ResizeObserver(() => this.resize()).observe(container);
  }

  resize() {
    this.width = Math.max(1,this.container.clientWidth);
    this.height = Math.max(1,this.container.clientHeight);
    this.orbit.aspect = this.width / this.height;
    this.orbit.updateProjectionMatrix();
    this.renderer.setSize(this.width,this.height,false);
    this.render();
  }

  setView(name) {
    this.view = name;
    const target = new T.Vector3(0,-.1,-3.0);
    const positions = {
      perspective:[7,5.6,6.1], top:[0,12,-2.98], side:[13.2,.38,-3],
      front:[0,1.10,-16.8],
    };
    if (name in positions) {
      this.controls.enabled = true;
      this.controls.target.copy(target);
      this.orbit.position.set(...positions[name]);
      this.controls.update();
    } else {
      this.controls.enabled = false;
    }
    this.render();
  }

  line(points, color, key, {opacity=1,dashed=false,width=1} = {}) {
    const positions = points.map(three);
    const props = {color, opacity, transparent:opacity<1, depthWrite:opacity===1};
    const dashes = {dashSize:.14,gapSize:.10};
    // WebGL's native line width is effectively fixed at one pixel on many devices.
    const object = width>1
      ? new Line2(new LineGeometry().setFromPoints(positions),
        new LineMaterial({...props,...dashes,dashed,linewidth:width,alphaToCoverage:!dashed}))
      : new T.Line(new T.BufferGeometry().setFromPoints(positions),dashed
        ? new T.LineDashedMaterial({...props,...dashes}) : new T.LineBasicMaterial(props));
    if (dashed) object.computeLineDistances();
    object.userData.key = key;
    this.dynamic.add(object);
  }

  solid(vertices, faces, color, key, opacity = 1) {
    this.dynamic.add(mesh(vertices,faces,color,key,opacity));
  }

  shadow([x,y,z], width, depth, yaw = 0) {
    const {halfWidth,near,far}=this.studio;
    if (Math.abs(x)>halfWidth || z<near || z>far || -y<FLOOR_Y) return;
    const opacity=1/(1+.11*(-y-FLOOR_Y));
    const material=new T.MeshBasicMaterial({map:this.shadowTexture,opacity,transparent:true,depthWrite:false});
    const patch=new T.Mesh(new T.PlaneGeometry(width,depth),material);
    patch.rotation.x=-Math.PI/2;
    patch.rotateZ(-yaw*Math.PI/180);
    patch.position.set(x,FLOOR_Y+.012,-z);
    this.dynamic.add(patch);
  }

  marker(position, color, key, caption, radius = .072, offset = [9,-12]) {
    const material = new T.MeshStandardMaterial({color, roughness:.5, emissive:color, emissiveIntensity:.13});
    const object = new T.Mesh(new T.SphereGeometry(radius,16,10),material);
    object.position.copy(three(position));
    object.userData.key = key;
    this.dynamic.add(object);
    this.label(position,caption,color,offset);
  }

  flatPoint(position, color, key, caption, {size=12,offset=[9,-14],overlay=false} = {}) {
    if (!this.pointTextures.has(color)) {
      const canvas=document.createElement("canvas");
      canvas.width=canvas.height=48;
      const ctx=canvas.getContext("2d");
      ctx.beginPath();
      ctx.arc(24,24,22,0,Math.PI*2);
      ctx.fillStyle="#fff";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(24,24,17,0,Math.PI*2);
      ctx.fillStyle=color;
      ctx.fill();
      const texture=new T.CanvasTexture(canvas);
      texture.colorSpace=T.SRGBColorSpace;
      this.pointTextures.set(color,texture);
    }
    const geometry=new T.BufferGeometry().setFromPoints([three(position)]);
    const material=new T.PointsMaterial({map:this.pointTextures.get(color),size,sizeAttenuation:false,
      transparent:true,depthTest:!overlay,depthWrite:false,fog:false,toneMapped:false});
    const dot=new T.Points(geometry,material);
    if (overlay) dot.renderOrder=3;
    dot.userData.key=key;
    this.dynamic.add(dot);
    this.label(position,caption,color,offset);
  }

  imagePoint(camera, pixel, color, key, caption, offset, radius = .059, hollow = false) {
    const point = atDepth(camera,pixel,planeDepth);
    if (this.preview) {
      // Keep the marks round and legible even when the orbit sees a plane edge-on.
      this.flatPoint(point,color,key,caption,{size:key.startsWith("e")?12:13,offset,overlay:true});
      return;
    }
    const normal = three(fromCamera(camera,[0,0,1])).sub(three(camera.C)).normalize();
    const rotation = new T.Quaternion().setFromUnitVectors(new T.Vector3(0,0,1),normal);
    const shape = hollow ? new T.RingGeometry(radius*.71,radius,24) : new T.CircleGeometry(radius,24);
    const disk = new T.Mesh(shape,new T.MeshBasicMaterial({
      color, side:T.DoubleSide, fog:false, toneMapped:false,
      polygonOffset:true, polygonOffsetFactor:-1, polygonOffsetUnits:-2,
    }));
    const outline = new T.Mesh(new T.RingGeometry(radius,radius+.013,24),new T.MeshBasicMaterial({
      color:"#fff", side:T.DoubleSide, polygonOffset:true, polygonOffsetFactor:-1, polygonOffsetUnits:-2,
    }));
    for (const part of [disk,outline]) {
      part.position.copy(three(point));
      part.quaternion.copy(rotation);
      part.userData.key = key;
      this.dynamic.add(part);
    }
    this.label(point,caption,color,offset);
  }

  label(position, text, color, offset = [8,-10], body = null) {
    if (!text || !this.model.layers.labels) return;
    const element = document.createElement("span");
    element.textContent = text;
    element.style.color = color;
    this.labels.append(element);
    this.markers.push({element, position:three(position), offset, body:body?.map(three)});
  }

  update(model) {
    this.model = model;
    for (const object of [...this.dynamic.children]) {
      this.dynamic.remove(object);
      object.geometry.dispose();
      object.material.dispose();
    }
    this.labels.replaceChildren();
    this.markers = [];
    const {cameras, X, p, e, l, candidates, layers, oneCamera, displayLines} = model;
    this.grid.visible = layers.grid;
    const count = oneCamera ? 1 : 2;
    if (layers.worldAxes) {
      const origin = [-3.2,.55,.2];
      [[1,0,0],[0,.82,0],[0,0,1]].forEach((dir,i) => {
        const tip = add(origin,dir);
        this.line([origin,tip],["#af4746","#00806b","#176ac2"][i],"worldAxes");
        this.label(tip,["X","Y","Z"][i],COLORS.ink);
      });
    }
    if (count===2 && model.B>1e-8) {
      const [a,b] = cameras.map(c=>c.C);
      if (layers.baseline) {
        this.line([a,b],"#526b80","baseline",{dashed:true,width:1.5,opacity:.85});
        if (!this.preview) this.label(scale(add(a,b),.5),"B","#425d74",[0,14]);
      }
      if (layers.epiPlane && length(cross(subtract(b,a),subtract(X,a)))>1e-8) {
        this.solid([a,b,X],[[0,1,2]],COLORS.epi,"epiPlane",.16);
        this.label(scale(add(add(a,b),X),1/3),"Π",COLORS.epi,[7,-7]);
      }
    }
    for (let i=0; i<count; i++) {
      const c = cameras[i], id = i+1, suffix = camSymbol[i], color = COLORS.camera[i];
      const corners = imageCorners(c);
      if (layers.bodies) {
        const parts = cameraParts(c), paint = cameraPaint(i);
        this.shadow(fromCamera(c,[0,0,-.29]),1.40,1.02,c.yaw);
        for (const part of parts) this.solid(part.vertices,part.faces,paint[part.role],"c"+id);
        this.label(c.C,"C"+suffix,color,[0,0],parts.flatMap(part=>part.vertices));
      } else {
        this.marker(c.C,color,"c"+id,"C"+suffix,.075,[-9,11]);
      }
      if (layers.planes) {
        this.solid(corners,[[0,1,2,3]],color,"plane"+id,.12);
        this.line([...corners,corners[0]],color,"plane"+id,{width:1.9});
        for (const [a,b] of [
          [[c.cx,c.cy-11],[c.cx,c.cy+11]], [[c.cx-11,c.cy],[c.cx+11,c.cy]],
        ]) this.line([atDepth(c,a,planeDepth),atDepth(c,b,planeDepth)],color,"plane"+id,{opacity:.48});
        if (!this.preview) this.label(corners[0],"I"+suffix,color,[4,-16]);
      }
      if (layers.frustums) {
        for (const point of corners) this.line([c.C,point],color,"frustum"+id,{opacity:.28});
      }
      if (layers.optical) {
        const tip = fromCamera(c,[0,0,2.22]);
        this.line([c.C,tip],color,"optical"+id,{opacity:.75,dashed:true});
        this.label(tip,"f"+suffix,color);
      }
      if (layers.cameraAxes) {
        for (const [axis,v] of [["x",[.62,0,0]],["y",[0,.62,0]],["z",[0,0,.66]]]) {
          const end = fromCamera(c,v);
          this.line([c.C,end],color,"axes"+id);
          this.label(end,axis+suffix,color);
        }
      }
      if (layers.rays) {
        let end=X;
        if (layers.candidates && candidates.length) {
          if (i===0 && p[i].p) {
            // Keep the fixed viewing ray visible through the farthest depth candidate.
            const depth=Math.max(p[i].local[2],...candidates.map(item=>item.p[i].local[2]));
            end=atDepth(c,p[i].p,depth+.45);
          }
          if (i===1) {
            for (const item of candidates) {
              // A sightline passes through both the candidate and its image-plane mark.
              this.line([c.C,item.X],item.color,"candidate"+item.label,{opacity:.72,width:1.65});
            }
          }
        }
        this.line([c.C,end],color,"ray"+id,{opacity:.94,width:2.2});
      }
      if (displayLines[i]) {
        for (const coeff of [...model.fans.map(f=>f[i]), l[i]]) {
          const clipped = clipLine(coeff,c.width,c.height);
          if (!clipped) continue;
          const endpoints = clipped.map(pixel=>atDepth(c,pixel,planeDepth));
          const active=coeff===l[i];
          this.line(endpoints,COLORS.epi,"l"+id,active?{width:2.55}:{opacity:.38});
          if (active) this.label(scale(add(...endpoints),.5),"ℓ"+suffix,COLORS.epi,[8,-18]);
        }
      }
      if (layers.epipoles && count===2 && e[i].status==="visible") {
        const offset=this.preview && i===1?[-20,9]:[8,9];
        this.imagePoint(c,e[i].p,COLORS.epi,"e"+id,"e"+suffix,offset,.066);
      }
      const projected = layers.candidates ? candidates.filter(item=>item.p[i].status==="visible") : [];
      if (i===1) {
        projected.forEach((item,j)=>this.imagePoint(c,item.p[i].p,item.color,
          "candidate"+item.label,item.label+"′",[-4,j%2===0?-20:8],.037));
      }
      if (p[i].status==="visible") {
        const caption = i===0 && projected.length ? "p₁ (A–D)" : "p"+suffix;
        const hollow = i===1 && projected.length>0;
        const offset=hollow?[8,12]:this.preview && i===1?[-20,-18]:[8,-18];
        this.imagePoint(c,p[i].p,color,"p"+id,caption,offset,hollow ? .054 : .059,hollow);
      }
    }
    if (layers.candidates) for (const item of candidates) {
      if (length(subtract(item.X,X))>.15) this.flatPoint(item.X,item.color,"candidate"+item.label,item.label);
    }
    this.shadow(X,1.34,1.34);
    this.marker(X,"#e77925","X",null,objectRadius);
    this.label(add(X,[.19,-.39,0]),"X",COLORS.object,[7,-7]);
    this.render();
  }

  activeCamera() {
    const i = this.view === "camera1" ? 0 : this.view === "camera2" ? 1 : -1;
    return i >= 0 && this.model ? this.firstPerson : this.orbit;
  }

  render() {
    if (!this.width || !this.height) return;
    const camera = this.activeCamera();
    const cameraIndex = this.view === "camera1" ? 0 : 1;
    let width = this.width, height = this.height, left = 0, bottom = 0;
    if (camera === this.firstPerson) {
      const c = this.model.cameras[cameraIndex], n = .065, f = 150;
      const forward = fromCamera(c,[0,0,1]);
      camera.position.copy(three(c.C));
      camera.up.copy(three(subtract(fromCamera(c,[0,-1,0]),c.C)));
      camera.lookAt(three(forward));
      camera.projectionMatrix.makePerspective(-c.cx*n/c.fx, (c.width-c.cx)*n/c.fx,
        c.cy*n/c.fy, -(c.height-c.cy)*n/c.fy,n,f);
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      const fit = Math.min(width/c.width,height/c.height);
      width = c.width*fit;
      height = c.height*fit;
      left = (this.width-width)/2;
      bottom = (this.height-height)/2;
    }
    this.viewBounds = {width,height,left,bottom};
    this.renderer.setViewport(0,0,this.width,this.height);
    this.renderer.clear();
    this.renderer.setViewport(left,bottom,width,height);
    this.renderer.render(this.scene,camera);
    this.placeLabels(camera,this.viewBounds);
  }

  placeLabels(camera,{left,bottom,width,height}) {
    const screen = p => [left+(p.x+1)*width/2, bottom+(1-p.y)*height/2];
    const markers = this.markers.flatMap(({element,position,offset,body})=>{
      const p = position.clone().project(camera);
      const visible = p.z<1 && p.z>-1 && Math.abs(p.x)<.97 && Math.abs(p.y)<.93;
      element.hidden = !visible;
      if (!visible) return [];
      const [x,y] = screen(p);
      let obstacle=[x-4,y-4,x+4,y+4];
      if (body) {
        const points=body.map(v=>v.clone().project(camera)).filter(v=>v.z>-1 && v.z<1).map(screen);
        for (const [px,py] of points) obstacle=[Math.min(obstacle[0],px),Math.min(obstacle[1],py),
          Math.max(obstacle[2],px),Math.max(obstacle[3],py)];
      }
      return [{element,x,y,offset,obstacle,body}];
    });
    const blocked=markers.map(marker=>marker.obstacle);
    for (const {element,x,y,offset,obstacle,body} of markers) {
      const w=element.offsetWidth, h=element.offsetHeight;
      const [ax,ay,bx,by]=obstacle;
      if (this.preview) {
        // A camera move should carry a label with its anchor, without flipping sides.
        const [px,py]=body?[x-w/2,by+7]:[x+offset[0],y+offset[1]];
        element.style.transform=`translate(${px}px,${py}px)`;
        continue;
      }
      const placements=body
        ? [[x-w/2,by+7],[x-w/2,ay-h-7],[ax-w-7,y-h/2],[bx+7,y-h/2]]
        : [[x+offset[0],y+offset[1]],[x+8,y-h-8],[x-w-8,y-h-8],[x+8,y+7],
           [x-w-8,y+7],[x-w/2,y-2*h-8],[x-w/2,y+h+8]];
      let placed=false;
      for (const [px,py] of placements) {
        const tx=Math.max(left+3,Math.min(px,left+width-w-3));
        const ty=Math.max(bottom+3,Math.min(py,bottom+height-h-3));
        const bounds=[tx-2,ty-1,tx+w+2,ty+h+1];
        if (blocked.some(box=>overlaps(bounds,box))) continue;
        element.style.transform=`translate(${tx}px,${ty}px)`;
        blocked.push(bounds);
        placed=true;
        break;
      }
      // Crowded views retain the geometry and let the inspector name a point on click.
      element.hidden=!placed;
    }
  }

  pointerRay(event) {
    const rect = this.canvas.getBoundingClientRect();
    const {width,height,left,bottom} = this.viewBounds;
    const x = (event.clientX-rect.left-left)/width*2-1;
    const y = 1-(event.clientY-rect.top-bottom)/height*2;
    const camera = this.activeCamera();
    this.raycaster.setFromCamera(new T.Vector2(x,y),camera);
    return this.raycaster;
  }

  bindPointers() {
    const isDragHandle = key => ["X","c1","c2"].includes(key);
    let held = null;
    this.canvas.addEventListener("pointerdown",event => {
      if (event.button!==0 || event.shiftKey || !this.model || !this.viewBounds) return;
      const ray = this.pointerRay(event);
      const hits = ray.intersectObjects(this.dynamic.children);
      const hit = hits.find(h=>isDragHandle(h.object.userData.key)) || hits.find(h=>h.object.userData.key);
      if (!hit) return;
      const key = hit.object.userData.key;
      const object = key==="X" ? this.model.X : key==="c1" ? this.model.cameras[0].C : this.model.cameras[1].C;
      const draggable = isDragHandle(key) && this.onDrag(key,null);
      held = {key, started:[event.clientX,event.clientY], draggable};
      if (!draggable) return;
      const point = three(object);
      held.plane = new T.Plane().setFromNormalAndCoplanarPoint(this.activeCamera().getWorldDirection(new T.Vector3()),point);
      const start = ray.ray.intersectPlane(held.plane,new T.Vector3());
      held.offset = start ? point.clone().sub(start) : new T.Vector3();
      this.controls.enabled = false;
      this.canvas.style.cursor = "grabbing";
      this.canvas.setPointerCapture(event.pointerId);
    },true);
    this.canvas.addEventListener("pointermove",event => {
      if (!held?.draggable || Math.hypot(event.clientX-held.started[0],event.clientY-held.started[1])<3) return;
      const point = this.pointerRay(event).ray.intersectPlane(held.plane,new T.Vector3());
      if (point) this.onDrag(held.key,world(point.add(held.offset)));
    });
    const release = event => {
      if (event.type==="pointerup" && held && Math.hypot(event.clientX-held.started[0],event.clientY-held.started[1])<5) {
        this.onSelect(held.key);
      }
      held = null;
      this.controls.enabled = !this.view.startsWith("camera");
      this.canvas.style.cursor = "";
    };
    this.canvas.addEventListener("pointerup",release);
    this.canvas.addEventListener("pointercancel",release);
    this.canvas.addEventListener("keydown",event => {
      if (!this.controls.enabled || !["ArrowRight","ArrowLeft","ArrowUp","ArrowDown","+","-","="].includes(event.key)) return;
      event.preventDefault();
      const vector = this.orbit.position.clone().sub(this.controls.target);
      const spherical = new T.Spherical().setFromVector3(vector);
      if (event.key==="ArrowLeft") spherical.theta -= .14;
      if (event.key==="ArrowRight") spherical.theta += .14;
      if (event.key==="ArrowUp") spherical.phi -= .12;
      if (event.key==="ArrowDown") spherical.phi += .12;
      if (["-","+","="].includes(event.key)) spherical.radius *= event.key==="-" ? 1.1 : .91;
      this.orbit.position.copy(this.controls.target).add(vector.setFromSpherical(spherical.makeSafe()));
      this.controls.update();
    });
  }
}
