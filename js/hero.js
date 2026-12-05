import {atDepth, calibrate, imageCorners, project} from "./geometry.js";
import {COLORS, preset} from "./lessons.js";

export function showHero(canvas) {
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
    ctx.fillStyle="#f0f6fb";
    ctx.fillRect(-600,-600,1720,1400);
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
    for (let x=0;x<518;x+=24) path([[x,13],[x,318]],"#dfebf3",1);
    for (let y=13;y<=318;y+=24) path([[0,y],[518,y]],"#dfebf3",1);
    const [c1,c2] = cameras;
    path([map(c1.C),map(c2.C),map(config.X)],"#c4add5",1.2,"#c1a0d82a");
    path([map(c1.C),map(c2.C)],"#7994a7",1.9,null,[5,6]);
    cameras.forEach((c,i) => {
      const color = COLORS.camera[i];
      const corners = imageCorners(c);
      path(corners.map(map),color,1.8,color+"2B");
      path([map(c.C),map(config.X)],color,2.7);
      marker(atDepth(c,project(c,config.X).p,1.15),i?"p₂":"p₁",color,6,i?[11,-10]:[-29,-10]);
      marker(c.C,i?"C₂":"C₁",color,10,i?[12,25]:[-25,25]);
    });
    marker(config.X,"X",COLORS.object,12,[15,-14]);
  }
  new ResizeObserver(draw).observe(canvas);
  draw();
}
