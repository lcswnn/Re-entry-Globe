// Bundles src/ into one self-contained index.html that opens without a server.
import { build } from "esbuild";
import { readFileSync, writeFileSync } from "node:fs";

const face = (path, format, range = "", family = "Panel") =>
  `@font-face{font-family:"${family}";font-display:block;${range}src:url(data:font/${format};base64,${readFileSync(path).toString("base64")}) format("${format === "ttf" ? "truetype" : format}")}`;

// Routed Gothic copies engraved control-panel lettering. Its "1" is a bare bar,
// so that one digit comes from Overpass to keep numbers readable.
const fonts = [
  face("fonts/routed-gothic.ttf", "ttf"),
  face("node_modules/@fontsource/overpass/files/overpass-latin-400-normal.woff2", "woff2", "unicode-range:U+31;"),
  // Poster-style capitals for titles and the biggest buttons only.
  face("fonts/josefin-sans-latin-700-normal.woff2", "woff2", "", "Poster"),
].join("\n");

const out = await build({
  entryPoints: ["src/main.js"],
  bundle: true,
  minify: true,
  write: false,
  format: "iife",
  target: "es2022",
  loader: { ".json": "json" },
});

const js = out.outputFiles[0].text.replaceAll("</script", "<\\/script");
const html = readFileSync("src/index.html", "utf8")
  .replace("/*FONTS*/", () => fonts)
  .replace("/*CSS*/", () => readFileSync("src/style.css", "utf8"))
  .replace("/*JS*/", () => js);
writeFileSync("index.html", html);
console.log(`index.html ${(html.length / 1024).toFixed(0)} KB`);
