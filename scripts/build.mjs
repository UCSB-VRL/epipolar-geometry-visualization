import {readFile,writeFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {build} from "esbuild";

const root = fileURLToPath(new URL("../",import.meta.url));
const template = await readFile(new URL("../explorer.template.html",import.meta.url),"utf8");
const style = await readFile(new URL("../css/explorer.css",import.meta.url),"utf8");
const logo = await readFile(new URL("../assets/vrl-logo.png",import.meta.url),"base64");
const result = await build({
  absWorkingDir:root,
  entryPoints:["js/app.js"],
  bundle:true,
  minify:true,
  format:"iife",
  target:["es2022"],
  legalComments:"inline",
  write:false,
});
const code = result.outputFiles[0].text.replace(/[ 	]+$/gm,"").replace(/<\/script/gi,"<\\/script");
const html = template.replace('src="assets/vrl-logo.png"',()=>`src="data:image/png;base64,${logo}"`)
                     .replace("<!-- STYLE -->",()=>"<style>\n"+style+"\n</style>")
                     .replace("<!-- SCRIPT -->",()=>"<script>\n"+code+"\n</script>");
await writeFile(new URL("../stereo_geometry_explorer.html",import.meta.url),html);
console.log("Built stereo_geometry_explorer.html (self-contained)");
