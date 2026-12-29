import {readFileSync,readdirSync,writeFileSync} from "node:fs";
import {buildSync} from "esbuild";

const logo="data:image/png;base64,"+readFileSync("public/brand/aberdeen-logo.png").toString("base64");
const bundle=buildSync({entryPoints:["prototypes/w23a/demo.tsx"],jsx:"automatic",platform:"browser",
  bundle:true,write:false,minify:true,define:{BRAND_LOGO:JSON.stringify(logo)}}).outputFiles[0].text;
const directory=".next/static/chunks/";
let css=readdirSync(directory).filter(file=>file.endsWith(".css")).map(file=>readFileSync(directory+file,"utf8")).join("\n");
css=css.replace(/@font-face\{[^}]+\}/g,face=>{
  if(!face.includes("family:Poppins;") || !face.includes("U+??")) return "";
  return face.replace(/url\(([^)]+)\)/g,(_,file)=>"url(data:font/woff2;base64,"+readFileSync(directory+file).toString("base64")+")");
});
const style=css+"\n"+readFileSync("prototypes/w23a/desk.css","utf8");
writeFileSync(process.argv[2],`<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline';script-src 'unsafe-inline';font-src data:;img-src data:">
<title>Pursuit Accelerator | Northline Retail</title><style>`+style+`</style></head><body><div id="root"></div><script>`+
 bundle.replace(/<\/script/gi,"<\\/script")+"</script></body></html>");
