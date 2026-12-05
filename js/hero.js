import {atDepth, calibrate, imageCorners, planeDepth, project} from "./geometry.js";
import {COLORS, preset, sceneModel} from "./lessons.js";
import {WorldView} from "./world.js";

function drawFallback(canvas) {
  const config = preset("visible");
  const cameras = config.cameras.map(calibrate);
  const ctx = canvas.getContext("2d");
  const map = ([x,y,z]) => [256+x*72+z*13,238-z*41+y*35+x*5];
  function draw() {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dpr = Math.min(devicePixelRatio || 1,2);
    canvas.width = Math.round(rect.width*dpr);
    canvas.height = Math.round(rect.height*dpr);
    const fit = Math.min(canvas.width/518,canvas.height/336);
    ctx.setTransform(fit,0,0,fit,(canvas.width-518*fit)/2,(canvas.height-336*fit)/2);
    function path(points,color,width,fill=null,dash=[]) {
      ctx.beginPath();
      points.forEach((p,i)=>i?ctx.lineTo(...p):ctx.moveTo(...p));
      if (fill) {
        ctx.closePath();
        ctx.fillStyle=fill; ctx.fill();
      }
      ctx.setLineDash(dash);
      ctx.strokeStyle=color; ctx.lineWidth=width; ctx.stroke();
      ctx.setLineDash([]);
    }
    function marker(position,label,color,radius,offset) {
      const [x,y] = map(position);
      ctx.beginPath();
      ctx.arc(x,y,radius,0,Math.PI*2);
      ctx.fillStyle=color; ctx.fill();
      ctx.strokeStyle="white"; ctx.lineWidth=2; ctx.stroke();
      ctx.font="650 19px system-ui";
      ctx.fillText(label,x+offset[0],y+offset[1]);
    }
    const [c1,c2] = cameras;
    path([map(c1.C),map(c2.C),map(config.X)],"#c4add5",1.2,"#c1a0d82a");
    path([map(c1.C),map(c2.C)],"#7994a7",1.9,null,[5,6]);
    cameras.forEach((c,i) => {
      const color = COLORS.camera[i];
      const corners = imageCorners(c);
      path(corners.map(map),color,1.8,color+"2B");
      path([map(c.C),map(config.X)],color,2.7);
      marker(atDepth(c,project(c,config.X).p,planeDepth),i?"p₂":"p₁",color,6,i?[11,-10]:[-29,-10]);
      const epipole=project(c,cameras[1-i].C);
      if (epipole.status==="visible") {
        marker(atDepth(c,epipole.p,planeDepth),i?"e₂":"e₁",COLORS.epi,6,i?[-20,21]:[6,21]);
      }
      marker(c.C,i?"C₂":"C₁",color,10,i?[12,25]:[-25,25]);
    });
    marker(config.X,"X",COLORS.object,12,[15,-14]);
  }
  new ResizeObserver(draw).observe(canvas);
  draw();
}

export function showHero(container) {
  const fallback=container.querySelector("canvas");
  const preference=matchMedia("(prefers-reduced-motion: reduce)");
  let attempted=false, visible=false, paused=preference.matches;
  let view, animation=null, last=null, elapsed=0;

  function renderOrbit() {
    const angle=.85+elapsed*2*Math.PI/26000;
    const elevation=4.9+.58*Math.sin(angle-.85);
    view.orbit.position.set(11.2*Math.sin(angle),elevation,-1.675+11.2*Math.cos(angle));
    view.orbit.lookAt(0,-.66,-1.675);
    view.render();
  }

  function move(now) {
    if (last===null) last=now;
    if (now-last>=30) {
      elapsed+=Math.min(now-last,120);
      last=now;
      renderOrbit();
    }
    animation=requestAnimationFrame(move);
  }

  function updatePlayback() {
    if (!view) return;
    view.canvas.setAttribute("aria-pressed",String(!paused));
    if (visible && !paused && !document.hidden) {
      if (animation===null) animation=requestAnimationFrame(move);
    } else if (animation!==null) {
      cancelAnimationFrame(animation);
      animation=null;
      last=null;
    }
  }

  function togglePlayback() {
    paused=!paused;
    updatePlayback();
  }

  function setup() {
    attempted=true;
    try {
      view=new WorldView(container,null,null,{preview:true});
      const layers={grid:true,bodies:true,planes:true,rays:true,baseline:true,epiPlane:true,epipoles:true,labels:true};
      view.update(sceneModel(preset("visible"),3,"classroom",layers));
      fallback.hidden=true;
      renderOrbit();
      view.canvas.tabIndex=0;
      view.canvas.setAttribute("role","button");
      view.canvas.setAttribute("aria-label","Animate the 3D camera orbit");
      view.canvas.addEventListener("click",togglePlayback);
      view.canvas.addEventListener("keydown",event=>{
        if (event.key===" " || event.key==="Enter") {
          event.preventDefault();
          if (!event.repeat) togglePlayback();
        }
      });
    } catch {
      view=null;
      container.replaceChildren(fallback);
      fallback.hidden=false;
      drawFallback(fallback);
    }
  }

  preference.addEventListener("change",event=>{
    paused=event.matches;
    updatePlayback();
  });
  document.addEventListener("visibilitychange",updatePlayback);
  new IntersectionObserver(([entry])=>{
    visible=entry.isIntersecting;
    if (visible && !attempted) setup();
    updatePlayback();
  }).observe(container);
}
