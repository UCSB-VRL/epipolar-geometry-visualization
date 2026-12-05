import assert from "node:assert/strict";
import {mkdir} from "node:fs/promises";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {chromium} from "playwright";

const base = process.env.EXPLORER_URL || "http://127.0.0.1:8765";
const browser = await chromium.launch({
  channel:process.env.EXPLORER_BROWSER || "chrome",
  args:["--enable-unsafe-swiftshader","--use-angle=swiftshader"],
});
const page = await browser.newPage({viewport:{width:1440,height:1000}});
const errors = [];
page.on("pageerror", error=>errors.push(error.message));
const pixel = id => page.locator("#sensor-readout"+id).getAttribute("data-pixel");
const epipole = id => page.locator("#sensor-readout"+id).getAttribute("data-epipole");
const go = async url => {
  await page.goto(base+url);
  await page.locator("#explorer").waitFor({state:"visible"});
};
const slider = value => page.locator("#main-slider").evaluate((input,value)=>{
  input.value=value;
  input.dispatchEvent(new Event("input",{bubbles:true}));
},value);
const shot = async name => {
  await page.evaluate(()=>window.scrollTo({top:0,behavior:"instant"}));
  await page.screenshot({path:"preview/"+name+".png"});
};
const lesson = async name => {
  const tab=page.locator("#lesson-tabs").getByText(name);
  await tab.click();
  await page.getByRole("heading",{name,exact:true}).waitFor();
};

try {
  await mkdir("preview",{recursive:true});
  await page.goto(base);
  await page.getByRole("heading",{name:"Epipolar Geometry Explorer"}).waitFor();
  assert.equal(await page.locator(".brand").innerText(),"Vision Research Lab");
  assert.equal(await page.locator(".brand-logo").evaluate(async img=>{await img.decode(); return img.naturalWidth;}),127);
  assert.equal(await page.locator("#explorer").isVisible(),false);
  assert.equal(await page.locator(".site-footer span").textContent(),"Created by Awsaf Rahman");
  const orbit=page.getByRole("button",{name:"Animate the 3D camera orbit"});
  await orbit.waitFor();
  for (const symbol of ["p₁","p₂","e₁","e₂"]) {
    await page.locator("#hero-view .world-labels span").filter({hasText:new RegExp("^"+symbol+"$")}).waitFor();
  }
  const opening=await orbit.screenshot();
  await page.waitForTimeout(450);
  assert.notDeepEqual(await orbit.screenshot(),opening);
  await orbit.click();
  assert.equal(await orbit.getAttribute("aria-pressed"),"false");
  const stationary=await orbit.screenshot();
  await page.waitForTimeout(250);
  assert.deepEqual(await orbit.screenshot(),stationary);
  await shot("landing");
  await page.getByRole("link",{name:"Start with projection"}).click();
  await page.locator("#world canvas").waitFor();
  assert.equal(await page.locator("#camera-panel2").isVisible(),false);
  const near=await pixel(1);
  await slider(9);
  assert.notEqual(await pixel(1),near);
  await page.locator("#numbers-panel summary").click();
  assert.match(await page.locator("#calculation").innerText(),/Perspective division/);
  await page.locator("#numbers-panel summary").click();
  await shot("projection");

  await lesson("Depth from one image");
  const rayPixel=await pixel(1);
  await slider(8.65);
  assert.deepEqual((await pixel(1)).split(",").map(Number).map(Math.round),rayPixel.split(",").map(Number).map(Math.round));
  await lesson("The epipolar line");
  assert.match(await page.locator("#sensor-readout1").innerText(),/A–D share one pixel/);
  assert.match(await page.locator("#sensor-readout2").innerText(),/A–D are separate points on ℓ₂/);
  for (const letter of "ABCD") {
    assert.equal(await page.locator("#world .world-labels span:visible").filter({hasText:new RegExp("^"+letter+"′$")}).count(),1);
  }
  const fixedFirst=await pixel(1);
  const second=await pixel(2);
  await slider(8.55);
  assert.deepEqual((await pixel(1)).split(",").map(Number).map(Math.round),fixedFirst.split(",").map(Number).map(Math.round));
  assert.notEqual(await pixel(2),second);
  const plane=page.getByRole("button",{name:"Epipolar plane",exact:true});
  await plane.click();
  assert.equal(await plane.getAttribute("aria-pressed"),"true");
  const animated=await pixel(2);
  await page.getByRole("button",{name:"Play depth sweep"}).click();
  await page.waitForFunction(before=>document.querySelector("#sensor-readout2").dataset.pixel!==before,animated);
  await page.getByRole("button",{name:"Pause depth sweep"}).click();
  await slider(5.5);
  await shot("epipolar-line");

  await lesson("Epipoles");
  const e1=await epipole(1), e2=await epipole(2);
  assert.match(await page.locator("#sensor-readout1").innerText(),/e₁ visible/);
  assert.match(await page.locator("#sensor-readout2").innerText(),/e₂ visible/);
  const image1=page.locator("#sensor1");
  const singleLine=await image1.evaluate(canvas=>canvas.toDataURL());
  await page.getByRole("button",{name:"Show line family"}).click();
  assert.notEqual(await image1.evaluate(canvas=>canvas.toDataURL()),singleLine);
  assert.equal(await epipole(1),e1);
  await page.getByRole("button",{name:"Hide line family"}).click();
  assert.equal(await image1.evaluate(canvas=>canvas.toDataURL()),singleLine);
  await slider(.54);
  assert.equal(await epipole(1),e1);
  assert.equal(await epipole(2),e2);
  await page.getByRole("button",{name:"Enlarge Camera 2 image"}).click();
  assert.equal(await page.locator("#camera-panel2").getAttribute("class"),"panel camera-panel is-enlarged");
  await page.keyboard.press("Escape");
  assert.equal(await epipole(2),e2);
  await page.locator('[data-view="top"]').click();
  const before=await pixel(1);
  await page.locator('[data-view="camera1"]').click();
  assert.equal(await pixel(1),before);
  await page.locator('[data-view="perspective"]').click();
  await shot("epipoles");
  await page.getByRole("button",{name:"Epipoles at infinity"}).click();
  assert.equal(await epipole(1),"at infinity");
  assert.equal(await epipole(2),"at infinity");
  await lesson("Disparity and depth");
  await slider(7.0);
  assert.match(await page.locator("#live-strip").innerText(),/Estimated Z 7\.00 units/);
  assert.equal(await page.locator("#overlay-panel").isVisible(),true);
  await page.getByText("Baseline, focal length and error").click();
  await page.locator("#stereo-error").fill("2.5");
  assert.doesNotMatch(await page.locator("#live-strip").innerText(),/Estimated Z 7\.00 units/);
  await shot("disparity");

  await page.locator("#nav-lab").click();
  await page.getByRole("heading",{name:"Build your own camera rig"}).waitFor();
  assert.equal(await page.locator("#lab-controls").isVisible(),true);
  await page.locator("#c1-yaw-number").fill("14");
  assert.equal(await page.locator("#c1-yaw-range").inputValue(),"14");
  const original = await pixel(1);
  await page.locator("#object-0-number").fill("0.7");
  assert.notEqual(await pixel(1),original);
  await page.locator("#matrices-panel summary").first().click();
  await page.getByText("F = K₂⁻ᵀ E K₁⁻¹",{exact:true}).click();
  assert.match(await page.locator("#matrices pre").nth(11).innerText(),/e[+-]\d/);
  await page.locator("#nav-classroom").click();
  await page.getByRole("heading",{name:"Perspective projection",exact:true}).waitFor();
  await page.locator("#nav-lab").click();
  await page.getByRole("heading",{name:"Build your own camera rig"}).waitFor();
  assert.equal(await page.locator("#object-0-number").inputValue(),"0.7");
  assert.equal(await page.locator("#c1-yaw-number").inputValue(),"14");

  await page.locator("#reset").click();
  const canvas=page.locator("#world canvas");
  await canvas.scrollIntoViewIfNeeded();
  const objectLabel=page.locator("#world .world-labels span").filter({hasText:/^X$/});
  let moved=false;
  for (const [dx,dy] of [[-18,28],[-14,38],[-25,28],[-10,20],[-18,50],[-25,42]]) {
    const label=await objectLabel.boundingBox();
    if (!label) continue;
    const beforeX=await page.locator("#object-0-number").inputValue();
    await page.mouse.move(label.x+dx,label.y+dy);
    await page.mouse.down();
    await page.mouse.move(label.x+dx+36,label.y+dy-14,{steps:5});
    await page.mouse.up();
    moved=await page.locator("#object-0-number").inputValue()!==beforeX;
    if (moved) break;
  }
  assert.ok(moved,"dragging the rendered object changes its world coordinates");
  await page.locator("#reset").click();
  await canvas.scrollIntoViewIfNeeded();
  const center=page.locator("#world .world-labels span").filter({hasText:/^C₂$/});
  let movedCamera=false;
  for (const [dx,dy] of [[10,-16],[6,-25],[18,-22],[20,-32],[-4,-20],[8,-34]]) {
    const label=await center.boundingBox();
    if (!label) continue;
    const beforeC2=await page.locator("#c2-C1-number").inputValue();
    await page.mouse.move(label.x+dx,label.y+dy);
    await page.mouse.down();
    await page.mouse.move(label.x+dx+30,label.y+dy-16,{steps:5});
    await page.mouse.up();
    movedCamera=(await page.locator("#c2-C1-number").inputValue())!==beforeC2;
    if (movedCamera) break;
  }
  assert.ok(movedCamera,"dragging Camera 2 changes its center");
  await page.locator("#reset").click();
  await page.evaluate(()=>window.scrollTo({top:0,behavior:"instant"}));
  await shot("explore-lab");

  await page.setViewportSize({width:390,height:844});
  await page.goto(base+"/stereo_geometry_explorer.html");
  await page.getByRole("heading",{name:"Epipolar Geometry Explorer"}).waitFor();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
  await shot("mobile-landing");
  await go("/stereo_geometry_explorer.html#lesson-4");
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
  await shot("mobile-classroom");

  const offline=await browser.newPage({offline:true});
  await offline.goto(pathToFileURL(resolve("stereo_geometry_explorer.html")).href+"#lesson-1");
  await offline.locator("#world canvas").waitFor();
  assert.match(await offline.locator("#sensor-readout1").innerText(),/px/);
  assert.deepEqual(errors,[]);
  console.log("Browser checks passed: 5 lessons, 3D drags, epipoles, calculations, responsive layout, and offline use.");
} finally {
  await browser.close();
}
