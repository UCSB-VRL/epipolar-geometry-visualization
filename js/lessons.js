import {atDepth, calibrate, project, stereo} from "./geometry.js";

export const ACTIVITIES = [
  {
    name:"Perspective projection", question:"What changes when a point moves away?",
    direction:"Move the sphere in depth. Compare its size and position in Camera 1.",
    takeaway:"Perspective projection divides by depth. Doubling Z halves the displacement from the principal point when X and Y stay fixed.",
    slider:"Object depth", units:"units", min:2.4, max:10, step:.05,
  },
  {
    name:"Depth from one image", question:"Can one pixel tell you how far away the point is?",
    direction:"Slide X along Camera 1’s viewing ray. Watch the pixel as X passes the candidates.",
    takeaway:"Every point on a viewing ray has the same ratios X/Z and Y/Z. One pixel specifies a ray, so the depth is still unknown.",
    slider:"Depth on ray", units:"units", min:2.5, max:9, step:.05,
  },
  {
    name:"The epipolar line", question:"Where should Camera 2 look for a match?",
    direction:"A–D sit on one viewing ray. Move X and compare their projections in both images.",
    takeaway:"Camera 1’s viewing ray projects to a line in Camera 2. The rays and both camera centers lie in the same epipolar plane.",
    slider:"Depth on ray", units:"units", min:2.5, max:9, step:.05,
  },
  {
    name:"Epipoles", question:"Where does the other camera appear?",
    direction:"Move X, then compare the inward-looking and parallel camera presets.",
    takeaway:"An epipole is the image of the other camera center. Each epipolar plane contains the baseline, so its line passes through the same epipole. With parallel horizontal stereo, the epipoles are at infinity and the lines are parallel.",
    slider:"Object horizontal position", units:"units", min:-.60, max:.60, step:.02,
  },
  {
    name:"Disparity and depth", question:"How does pixel displacement give us depth?",
    direction:"Change the sphere’s depth. Watch the horizontal separation between its two projections.",
    takeaway:"For rectified stereo with matching intrinsics, disparity is inversely proportional to depth. The same pixel error causes a larger depth error for distant objects.",
    slider:"Object depth", units:"units", min:2.6, max:14, step:.05,
  },
];

export const camera = (C, overrides = {}) => ({
  C:[...C], yaw:0, pitch:0, roll:0, fx:380, fy:380, cx:320, cy:240, width:640, height:480,
  ...overrides,
});
export const rayPixel = [381, 205];
export const candidatesZ = [3.0, 4.5, 6.2, 8.35];
export const candidateColors = ["#9250a5", "#176ac2", "#00836b", "#b04f30"];
export const COLORS = {camera:["#176ac2","#00806b"], object:"#c15d13", epi:"#7946aa", ink:"#16324a"};
export const cameraPaint = index => ({
  body:COLORS.camera[index], finder:index ? "#277368" : "#286296", barrel:index ? "#255d52" : "#284e74",
  rim:"#163147", glass:index ? "#70aba0" : "#81aec9", aperture:"#102334",
});

export function preset(name) {
  if (name === "visible") return {
    cameras:[camera([-2,0,0],{yaw:65,fx:330,fy:330}), camera([2,0,0],{yaw:-65,fx:330,fy:330})],
    X:[0,.5,3], depth:3, error:0,
  };
  if (name === "parallel") return {
    cameras:[camera([-1.4,0,0],{fx:440,fy:440}), camera([1.4,0,0],{fx:440,fy:440})],
    X:[.2,-.35,6], depth:6, error:0,
  };
  return {
    cameras:[camera([0,0,0]), camera([2.15,-.15,.75],{yaw:-13,pitch:3,fx:407,fy:410})],
    X:[.85,-.52,5.5], depth:5.5, error:0,
  };
}

export function classroom(index) {
  const settings = preset(index === 3 ? "visible" : index === 4 ? "parallel" : "converging");
  if (index === 1 || index === 2) {
    settings.X = atDepth(calibrate(settings.cameras[0]), rayPixel, settings.depth);
  }
  return settings;
}

export function sceneModel(settings, lesson, mode, layers) {
  const cameras = settings.cameras.map(calibrate);
  const result = stereo(...cameras, settings.X);
  const oneCamera = mode === "classroom" && lesson < 2;
  const samples = mode === "classroom" && (lesson === 1 || lesson === 2)
    ? candidatesZ.map((z,i) => ({
      X:atDepth(cameras[0],rayPixel,z), label:"ABCD"[i], color:candidateColors[i],
    }))
    : [];
  const candidates = samples.map(item => ({...item, p:cameras.map(c => project(c,item.X))}));
  const displayLines = [0,1].map(i=>layers.lines && !oneCamera &&
    !(mode==="classroom" && lesson===2 && i===0));
  const offsets = [[-.70,-1.30,.6],[.35,1.32,.8],[-.8,.64,1.2],[.85,-.63,.65]];
  const fans = lesson === 3 && mode === "classroom" && layers.lineFamily
    ? offsets.map(offset => stereo(...cameras, settings.X.map((v,i) => v+offset[i])).l)
    : [];
  return {...result, candidates, oneCamera, displayLines, fans, layers};
}
