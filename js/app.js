import {atDepth, calibrate, rectifiedDepth, toCamera} from "./geometry.js";
import {ACTIVITIES, classroom, preset, rayPixel, sceneModel} from "./lessons.js";
import {calculation, depthText, describePart, matrixReadouts, num, vec} from "./readouts.js";
import {WorldView} from "./world.js";
import {DisparityView, SensorView} from "./sensor.js";
import {showHero} from "./hero.js";

const $ = id => document.getElementById(id);
const clamp = (x,min,max) => Math.max(min,Math.min(max,x));
const captions = ["₁","₂"];
const layersSpec = [
  ["grid","Ground grid"], ["worldAxes","World axes"], ["bodies","Camera bodies"],
  ["cameraAxes","Camera axes"], ["optical","Optical axes"], ["planes","Image planes"],
  ["frustums","Frustums"], ["rays","Viewing rays"], ["baseline","Baseline"],
  ["epiPlane","Epipolar plane"], ["lines","Epipolar lines"], ["epipoles","Epipoles"],
  ["candidates","Candidate points"], ["labels","Scene symbols"],
];

function layerDefaults(index, lab=false) {
  return {
    grid:true, worldAxes:false, bodies:true, cameraAxes:false, optical:lab, planes:true,
    frustums:true, rays:true, baseline:true, epiPlane:false, lines:lab || index===2 || index===3,
    epipoles:lab || index===3, lineFamily:false, candidates:true, labels:true,
  };
}

let mode = "about", lesson = 0;
const classroomStates = ACTIVITIES.map((_,i)=>classroom(i));
const classLayers = ACTIVITIES.map((_,i)=>layerDefaults(i));
let labSettings = null, labLayers = layerDefaults(3,true);
let world = null, attemptedWorld = false, model = null, selected = "X";
let enlarged = null, enlargeSource = null;
let animationId = null, animationLabel = null;
let overlayWanted = true;
let presetChoice = "visible";
const inputs = new Map(), matrixSlots = [];
const sensors = [new SensorView($("sensor1"),0,selectPart),new SensorView($("sensor2"),1,selectPart)];
const overlay = new DisparityView($("overlay"));

function currentSettings() {
  return mode==="lab" ? labSettings : classroomStates[lesson];
}

function currentLayers() {
  return mode==="lab" ? labLayers : classLayers[lesson];
}

function node(tag,text,className) {
  const item = document.createElement(tag);
  if (text!==undefined) item.textContent = text;
  if (className) item.className = className;
  return item;
}

function link(label, href, kind) {
  const item = node("a",label,kind);
  item.href=href;
  return item;
}

function button(text, fn) {
  const item = node("button", text);
  item.type="button";
  item.addEventListener("click", fn);
  return item;
}

function setPressed(button,isPressed) {
  button.setAttribute("aria-pressed",String(isPressed));
}

function buildLessonLinks() {
  ACTIVITIES.forEach((activity,i)=>{
    const href = "#lesson-"+(i+1), item = node("li");
    const a = link("",href);
    a.append(node("span",String(i+1).padStart(2,"0")),document.createTextNode(activity.name));
    item.append(a);
    $("lesson-index-list").append(item);
    $("lesson-tabs").append(link((i+1)+"  "+activity.name,href));
  });
}

function buildLayers() {
  for (const [key,label] of layersSpec) {
    const name = node("label");
    const input = node("input");
    input.type="checkbox";
    input.dataset.layer=key;
    input.checked=labLayers[key];
    input.addEventListener("change",()=>{
      labLayers[key]=input.checked;
      update();
    });
    name.append(input,document.createTextNode(" "+label));
    $("layers").append(name);
  }
}

const fieldSpecs = [
  ["C.0","X", -10,10,.05],["C.1","Y", -7,7,.05],["C.2","Z", -7,12,.05],
  ["yaw","Yaw °",-360,360,1],["pitch","Pitch °",-180,180,1],["roll","Roll °",-360,360,1],
  ["fx","fx (px)",60,1600,1],["fy","fy (px)",60,1600,1],
  ["cx","cx (px)",-320,1920,1],["cy","cy (px)",-240,1440,1],
  ["width","Width",160,1920,1],["height","Height",120,1440,1],
];
const objectSpecs = [["0","X",-10,10,.05],["1","Y",-8,8,.05],["2","Z",-5,18,.05]];
const fieldValue = (owner,path) => path.split(".").reduce((obj,key)=>obj[key],owner);
function setField(owner,path,value) {
  const [field,index] = path.split(".");
  if (index===undefined) owner[field]=value;
  else owner[field][index]=value;
}

function buildControl(id,owner,[path,label,min,max,step],onChange) {
  const row=node("div",undefined,"param");
  const title=node("label",label); title.htmlFor=id+"-number";
  const range=node("input"); range.type="range"; range.id=id+"-range";
  const exact=node("input"); exact.type="number"; exact.id=id+"-number";
  range.setAttribute("aria-label",label+" slider");
  for (const inp of [range,exact]) {
    inp.min=min; inp.max=max; inp.step=step;
    inp.addEventListener("input",()=>{
      if (inp.value==="" || !Number.isFinite(inp.valueAsNumber)) return;
      const value=clamp(inp.valueAsNumber,min,max);
      onChange(value);
      if (inp===exact) range.value=value;
      update(inp);
    });
    inp.addEventListener("change",()=>syncControls());
  }
  row.append(title,range,exact);
  inputs.set(id,{range,exact,owner,path});
  return row;
}

function buildLabControls() {
  for (const [i,name] of ["Camera 1", "Camera 2", "Scene point X"].entries()) {
    const fieldset = node("fieldset",undefined,"control-group");
    fieldset.append(node("legend",name));
    const owner = () => i<2 ? labSettings.cameras[i] : labSettings.X;
    for (const spec of i<2 ? fieldSpecs : objectSpecs) {
      const path=spec[0], controlId=(i<2 ? "c"+(i+1) : "object")+"-"+path.replace(".","");
      fieldset.append(buildControl(controlId,owner,spec,value=>setField(owner(),path,value)));
    }
    $("control-groups").append(fieldset);
  }
  for (const [label,name] of [["Converging","converging"],["Visible epipoles","visible"],["Epipoles at infinity","parallel"]]) {
    $("lab-presets").append(button(label,()=>{
      labSettings=preset(name);
      update();
    }));
  }
}

function syncControls(skip) {
  if (mode!=="lab") return;
  for (const {range,exact,owner,path} of inputs.values()) {
    const value=fieldValue(owner(),path);
    if (skip!==range) range.value=value;
    if (skip!==exact) exact.value=Number(value.toFixed(4));
  }
  for (const control of document.querySelectorAll("[data-layer]")) control.checked=labLayers[control.dataset.layer];
}

function setupWorld() {
  if (attemptedWorld) return;
  attemptedWorld=true;
  try {
    world = new WorldView($("world"),selectPart,dragObject);
  } catch (error) {
    console.warn(error);
    $("world").append(node("p","3D rendering needs WebGL 2. The camera images, controls and calculations are available below.","world-unavailable"));
  }
}

function cameraView(name) {
  world?.setView(name);
  for (const item of document.querySelectorAll("[data-view]")) setPressed(item,item.dataset.view===name);
}

function closeEnlarge() {
  if (!enlarged) return;
  enlarged.classList.remove("is-enlarged");
  enlargeSource.classList.remove("is-close");
  enlargeSource.firstChild.textContent="Enlarge";
  enlarged=null;
  $("enlarge-backdrop").hidden=true;
  enlargeSource.focus();
  enlargeSource=null;
}

function changeRoute() {
  const hash = location.hash.replace(/^#/,"");
  const next = /^lesson-[1-5]$/.test(hash) ? Number(hash.at(-1))-1 : -1;
  const previous=mode;
  closeEnlarge();
  stopAnimation();
  mode = next>=0 ? "classroom" : hash==="lab" ? "lab" : "about";
  if (next>=0) lesson=next;
  if (mode==="lab" && !labSettings) {
    labSettings = previous==="classroom" ? structuredClone(classroomStates[lesson]) : preset("visible");
  }
  $("landing").hidden=mode!=="about";
  $("explorer").hidden=mode==="about";
  $("lab-controls").hidden=mode!=="lab";
  $("layers-panel").hidden=mode!=="lab";
  $("matrices-panel").hidden=mode!=="lab";
  for (const item of ["about","classroom","lab"]) {
    if (item===mode) $("nav-"+item).setAttribute("aria-current","page");
    else $("nav-"+item).removeAttribute("aria-current");
  }
  if (mode==="about") {
    window.scrollTo(0,0);
    return;
  }
  const lab = mode==="lab";
  $("lesson-tabs").hidden=lab;
  $("experiment").hidden=lab;
  $("progress-nav").hidden=lab;
  $("takeaway-panel").hidden=lab;
  $("takeaway-panel").open=false;
  $("numbers-panel").open=false;
  $("inspector-panel").open=false;
  $("lab-controls").open=lab;
  $("activity-name").textContent=lab?"Explore Lab":"Lesson "+(lesson+1)+" · "+ACTIVITIES[lesson].name;
  $("question").textContent=lab?"Build your own camera rig":ACTIVITIES[lesson].question;
  $("direction").textContent=lab?"Drag the cameras and sphere, or set exact values in Camera and object settings.":ACTIVITIES[lesson].direction;
  $("takeaway").textContent=ACTIVITIES[lesson].takeaway;
  for (const [i,tab] of [...$("lesson-tabs").children].entries()) {
    if (i===lesson) tab.setAttribute("aria-current","step");
    else tab.removeAttribute("aria-current");
  }
  if (!lab) {
    const tabs=$("lesson-tabs"), active=tabs.children[lesson];
    tabs.scrollLeft=active.offsetLeft-tabs.offsetLeft-(tabs.clientWidth-active.offsetWidth)/2;
  }
  $("progress-nav").replaceChildren();
  if (!lab) buildExperiment();
  if (lesson>0) $("progress-nav").append(link("Previous lesson","#lesson-"+lesson,"button secondary"));
  $("progress-nav").append(link(lesson===4?"Open Explore Lab":"Next lesson",lesson===4?"#lab":"#lesson-"+(lesson+2),"button primary"));
  if (!lab && lesson<2) $("selected-camera").value="0";
  selected="X";
  $("selection-chip").hidden=true;
  setupWorld();
  if (world?.view==="camera2" && !lab && lesson<2) cameraView("perspective");
  update();
  window.scrollTo(0,0);
}

function setDepth(settings,value) {
  settings.depth=value;
  if (lesson===1 || lesson===2) {
    settings.X=atDepth(calibrate(settings.cameras[0]),rayPixel,value);
  } else {
    const axis = lesson===3?0:2;
    settings.X[axis]=value;
  }
}

function controlPanel(label,key,min,max,step,read,write) {
  const title=node("label",label); title.htmlFor=key;
  const control=node("input"); control.id=key; control.type="number";
  control.min=min; control.max=max; control.step=step;
  control.value=read();
  control.addEventListener("input",()=>{
    if (!Number.isFinite(control.valueAsNumber)) return;
    write(clamp(control.valueAsNumber,min,max));
    update(control);
  });
  control.addEventListener("change",()=>control.value=read());
  const row=node("div",undefined,"extra-param");
  row.append(title,control);
  return row;
}

function buildExperiment() {
  const options=$("experiment-options");
  options.replaceChildren();
  const conf=ACTIVITIES[lesson], slider=$("main-slider");
  slider.min=conf.min; slider.max=conf.max; slider.step=conf.step;
  $("main-label").textContent=conf.slider;
  if (lesson===2) {
    animationLabel=button("Play depth sweep",toggleAnimation);
    options.append(animationLabel);
    const plane=button("Epipolar plane",()=>{
      const l=currentLayers();
      l.epiPlane=!l.epiPlane;
      setPressed(plane,l.epiPlane);
      update();
    });
    setPressed(plane,currentLayers().epiPlane);
    options.append(plane);
  }
  if (lesson===3) {
    const buttons={};
    for (const [key,label] of [["visible","Visible epipoles"],["parallel","Epipoles at infinity"]]) {
      const choose=button(label,()=>{
        const X=[...currentSettings().X];
        classroomStates[3]=preset(key);
        classroomStates[3].X=X;
        presetChoice=key;
        for (const [name,b] of Object.entries(buttons)) setPressed(b,name===key);
        update();
      });
      buttons[key]=choose;
      setPressed(choose,presetChoice===key);
      options.append(choose);
    }
    const family = button("Show line family",()=>{
      const layers=currentLayers();
      layers.lineFamily=!layers.lineFamily;
      syncFamily();
      update();
    });
    function syncFamily() {
      const enabled=currentLayers().lineFamily;
      family.textContent=enabled?"Hide line family":"Show line family";
      setPressed(family,enabled);
    }
    syncFamily();
    options.append(family);
  }
  if (lesson===4) {
    const toggle=button("Image overlay",()=>{
      overlayWanted=!overlayWanted;
      setPressed(toggle,overlayWanted);
      update();
    });
    setPressed(toggle,overlayWanted);
    options.append(toggle);
    const advanced=node("details",undefined,"stereo-adjust");
    advanced.append(node("summary","Baseline, focal length and error"));
    const row=node("div",undefined,"depth-settings");
    const state=()=>classroomStates[4];
    row.append(
      controlPanel("Baseline","stereo-baseline",.1,5,.1,()=>2*state().cameras[1].C[0],v=>{
        state().cameras[0].C[0]=-v/2; state().cameras[1].C[0]=v/2;
      }),
      controlPanel("Focal length (px)","stereo-focal",180,800,5,()=>state().cameras[0].fx,v=>{
        for (const camera of state().cameras) camera.fx=camera.fy=v;
      }),
      controlPanel("Disparity error (px)","stereo-error",-30,30,.25,()=>state().error,v=>state().error=v),
    );
    advanced.append(row);
    options.append(advanced);
  }
}

function stopAnimation() {
  if (animationId!==null) cancelAnimationFrame(animationId);
  animationId=null;
  if (animationLabel) animationLabel.textContent="Play depth sweep";
}

function toggleAnimation() {
  if (animationId!==null) { stopAnimation(); return; }
  animationLabel.textContent="Pause depth sweep";
  let origin=null, last=-Infinity;
  function frame(now) {
    if (origin===null) origin=now;
    if (now-last>=33) {
      const phase=((now-origin)%7600)/7600;
      setDepth(currentSettings(),2.70+6.05*(.5-.5*Math.cos(phase*2*Math.PI)));
      update();
      last=now;
    }
    animationId=requestAnimationFrame(frame);
  }
  animationId=requestAnimationFrame(frame);
}

function dragObject(key,position) {
  const enabled=mode==="lab" || key==="X";
  if (!position) return enabled;
  if (!enabled) return false;
  stopAnimation();
  const s=currentSettings();
  if (key==="X") {
    if (mode==="classroom" && (lesson===1 || lesson===2)) {
      const [,,z]=toCamera(calibrate(s.cameras[0]),position);
      const {min,max}=ACTIVITIES[lesson];
      setDepth(s,clamp(z,min,max));
    } else {
      const limits=[[-10,10],[-8,8],mode==="lab"?[-5,18]:[2.4,14]];
      s.X=position.map((value,i)=>clamp(value,...limits[i]));
    }
  } else {
    s.cameras[key==="c1"?0:1].C=position.map((value,i)=>clamp(value,...[[-10,10],[-7,7],[-7,12]][i]));
  }
  selected=key;
  $("selection-chip").hidden=false;
  update();
  return true;
}

function selectPart(key) {
  selected=key;
  $("inspector-panel").open=true;
  $("selection-chip").hidden=false;
  updateInspection();
}

function updateInspection() {
  if (!model) return;
  const parts=["X","c1","plane1","p1","principal1","ray1","optical1","axes1","frustum1","worldAxes"];
  if (!model.oneCamera) parts.push("c2","plane2","p2","principal2","ray2","optical2","axes2","frustum2","baseline","e1","e2","l1","l2","epiPlane");
  parts.push(...model.candidates.map(c=>"candidate"+c.label));
  if (!parts.includes(selected)) selected="X";
  const picker=$("selected-part");
  if (picker.dataset.keys!==parts.join(",")) {
    picker.replaceChildren(...parts.map(key=>{
      const option=node("option",describePart(key,model)[0]);
      option.value=key;
      return option;
    }));
    picker.dataset.keys=parts.join(",");
  }
  picker.value=selected;
  const [title,description,value]=describePart(selected,model);
  $("inspection-description").textContent=description;
  $("inspection-value").textContent=value;
  $("selection-chip").textContent=title;
}

function updateNumbers(depth) {
  const index=Number($("selected-camera").value);
  const rows=calculation(model.cameras[index],model.p[index],model.X);
  for (const [i,row] of rows.entries()) {
    if (!$("calculation").children[i]) {
      const li=node("li");
      li.append(node("strong"),node("code"));
      $("calculation").append(li);
    }
    const [title,code]=$("calculation").children[i].children;
    title.textContent=row[0];
    code.textContent=row[1];
  }
  const showDepth=mode==="lab" || lesson===4;
  $("depth-calculation").replaceChildren(...(showDepth
    ? depthText(depth,model.cameras[0],currentSettings().error,model.p[0].local[2]).map(text=>node("p",text,"math-readout"))
    : []));
  if (mode==="lab") {
    for (const [i,[title,value]] of matrixReadouts(model).entries()) {
      if (!matrixSlots[i]) {
        const slot=node("details"); const pre=node("pre");
        slot.append(node("summary",title),pre);
        $("matrices").append(slot);
        matrixSlots.push(pre);
      }
      matrixSlots[i].textContent=value;
    }
  }
}

function readout(label,value) {
  const item=node("span"); item.append(node("b",label+" "),document.createTextNode(value));
  return item;
}

function update(skipInput=null) {
  if (mode==="about") return;
  const settings=currentSettings(), lab=mode==="lab";
  model=sceneModel(settings,lesson,mode,currentLayers());
  const {cameras,p,e,oneCamera}=model;
  const depth=rectifiedDepth(...cameras,model,settings.error);
  const showOverlay = !lab && lesson===4 && overlayWanted;
  $("camera-panel2").hidden=oneCamera;
  $("key-camera2").hidden=oneCamera;
  $("key-epipolar").hidden=oneCamera;
  $("overlay-panel").hidden=!showOverlay;
  document.querySelector('[data-view="camera2"]').hidden=oneCamera;
  $("selected-camera").options[1].disabled=oneCamera;
  for (let i=0;i<(oneCamera?1:2);i++) {
    const box=$("sensor-readout"+(i+1));
    const q=p[i];
    const values=[readout("p"+captions[i],q.p ? vec(q.p.slice(0,2),2)+" px" : q.status)];
    if (q.p && q.status!=="visible") values.push(node("span",q.status));
    if (model.layers.epipoles && !oneCamera) values.push(readout("e"+captions[i],e[i].status));
    if (model.layers.candidates && model.candidates.length) {
      values.push(node("span",i===0?"A–D share one pixel":"A–D are separate points on ℓ₂"));
    }
    box.replaceChildren(...values);
    box.dataset.pixel=q.p ? q.p.slice(0,2).join(",") : "";
    box.dataset.epipole=e[i].p ? e[i].p.slice(0,2).join(",") : e[i].status;
    sensors[i].update(model);
  }
  if (showOverlay) overlay.update(model,depth);
  const strip=[
    readout("X",vec(model.X)),
    readout("Z₁",num(p[0].local[2])+" units"),
    readout("f₁",num(cameras[0].fx,0)+" px"),
  ];
  if (!oneCamera) strip.push(readout("B",num(model.B)+" units"));
  if ((lesson===4 || lab) && depth.rectified && Number.isFinite(depth.d)) {
    strip.push(readout("Disparity",num(depth.d)+" px"));
    if (depth.valid) strip.push(readout("Estimated Z",num(depth.depth)+" units"));
  } else if (lab && !depth.rectified) {
    strip.push(node("span","Horizontal disparity formula requires rectified stereo"));
  }
  $("live-strip").replaceChildren(...strip);
  if (!lab) {
    const value=lesson===3 ? settings.X[0] : lesson===1 || lesson===2 ? settings.depth : settings.X[2];
    $("main-slider").value=value;
    $("main-value").value=num(value)+" "+ACTIVITIES[lesson].units;
  }
  syncControls(skipInput);
  updateNumbers(depth);
  updateInspection();
  world?.update(model);
}

buildLessonLinks();
buildLabControls();
buildLayers();
showHero($("hero-canvas"));
window.addEventListener("hashchange",changeRoute);
document.querySelector(".skip-link").addEventListener("click",event=>{
  event.preventDefault();
  $("main").focus();
});
$("main-slider").addEventListener("input",()=>{
  stopAnimation();
  setDepth(currentSettings(),$("main-slider").valueAsNumber);
  update();
});
$("reset").addEventListener("click",()=>{
  stopAnimation();
  if (mode==="lab") {
    labSettings=preset("visible");
    labLayers=layerDefaults(3,true);
  } else {
    classroomStates[lesson]=classroom(lesson);
    classLayers[lesson]=layerDefaults(lesson);
    if (lesson===3) presetChoice="visible";
    if (lesson===4) overlayWanted=true;
    buildExperiment();
  }
  selected="X";
  $("selection-chip").hidden=true;
  cameraView("perspective");
  update();
});
$("presentation").addEventListener("click",async()=>{
  if (document.fullscreenElement) await document.exitFullscreen();
  else if (document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen();
});
document.addEventListener("fullscreenchange",()=>{
  $("presentation").textContent=document.fullscreenElement?"Exit fullscreen":"Fullscreen";
});
$("selected-camera").addEventListener("change",update);
$("selected-part").addEventListener("change",event=>selectPart(event.target.value));
$("selection-chip").addEventListener("click",()=>{
  $("inspector-panel").open=true;
  $("inspector-panel").scrollIntoView({block:"nearest"});
});
$("view-tabs").addEventListener("click",event=>{
  const control=event.target.closest("[data-view]");
  if (control) cameraView(control.dataset.view);
});
for (const control of document.querySelectorAll("[data-enlarge]")) {
  control.addEventListener("click",()=>{
    if (enlarged) { closeEnlarge(); return; }
    enlarged=$(control.dataset.enlarge);
    enlargeSource=control;
    enlarged.classList.add("is-enlarged");
    control.firstChild.textContent="Close enlarged view";
    $("enlarge-backdrop").hidden=false;
  });
}
$("enlarge-backdrop").addEventListener("click",closeEnlarge);
document.addEventListener("keydown",event=>{
  if (event.key==="Escape") closeEnlarge();
});
changeRoute();
