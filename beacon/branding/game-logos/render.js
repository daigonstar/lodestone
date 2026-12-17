// Renders every *.svg in this folder to a 2x transparent PNG in the folder given as argument, plus /tmp/logos-preview.png.
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
(async () => {
  const out = process.argv[2];
  const files = fs.readdirSync(__dirname).filter((f) => f.endsWith(".svg")).sort();
  const b = await chromium.launch();
  const pg = await b.newPage({ viewport: { width: 720, height: 260 }, deviceScaleFactor: 2 });
  const all = {};
  for (const f of files) {
    const svg = fs.readFileSync(path.join(__dirname, f), "utf8");
    all[f] = svg;
    await pg.setContent(`<html><body style="margin:0;background:transparent">${svg}</body></html>`);
    await pg.screenshot({ path: path.join(out, f.replace(".svg", ".png")), omitBackground: true });
  }
  const cells = files.map((f) => `<img style="margin:6px;border:1px solid #2a2f55;border-radius:10px;background:#0e1124;width:720px" src="data:image/png;base64,${fs.readFileSync(path.join(out, f.replace(".svg", ".png"))).toString("base64")}">`).join("");
  const pg2 = await b.newPage({ viewport: { width: 1500, height: 820 } });
  await pg2.setContent(`<html><body style="margin:10px;background:#07091a">${cells}</body></html>`);
  await pg2.screenshot({ path: "/tmp/logos-preview.png" });
  await b.close();
})();
