const fs = require("fs");
const path = require("path");
const root = process.cwd();
const out = path.join(root, "www");
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
for (const file of ["index.html", "style.css", "app.js", "manifest.webmanifest", "icon.svg", "sw.js"]) {
  fs.copyFileSync(path.join(root, file), path.join(out, file));
}
console.log("Prepared Crypto Flow web assets in www/");