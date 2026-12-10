import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import puppeteer from "puppeteer-core";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.join(__dirname, "out");
const PORT = 4177;
const CHROME =
  process.env.CHROME_PATH ||
  ["/usr/bin/google-chrome-stable", "/usr/bin/google-chrome", "/usr/local/bin/google-chrome"].find((p) =>
    fs.existsSync(p)
  );

if (!CHROME) {
  console.error("Chrome not found. Set CHROME_PATH.");
  process.exit(1);
}

fs.mkdirSync(OUT_DIR, { recursive: true });

function contentType(filePath) {
  if (filePath.endsWith(".html")) return "text/html; charset=utf-8";
  if (filePath.endsWith(".css")) return "text/css; charset=utf-8";
  if (filePath.endsWith(".js")) return "text/javascript; charset=utf-8";
  if (filePath.endsWith(".svg")) return "image/svg+xml";
  if (filePath.endsWith(".png")) return "image/png";
  return "application/octet-stream";
}

const server = createServer((req, res) => {
  const urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
  const safe = urlPath === "/" ? "/index.html" : urlPath;
  const filePath = path.normalize(path.join(__dirname, safe));
  if (!filePath.startsWith(__dirname)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }
    res.writeHead(200, { "Content-Type": contentType(filePath) });
    res.end(data);
  });
});

await new Promise((resolve) => server.listen(PORT, "127.0.0.1", resolve));

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: "new",
  args: ["--no-sandbox", "--disable-setuid-sandbox", "--font-render-hinting=none"],
  defaultViewport: { width: 1200, height: 2200, deviceScaleFactor: 1 },
});

try {
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${PORT}/index.html`, {
    waitUntil: "networkidle0",
    timeout: 60000,
  });
  await page.evaluateHandle("document.fonts.ready");
  await new Promise((r) => setTimeout(r, 400));

  // Avoid scaled preview affecting clip geometry
  await page.addStyleTag({
    content: `
      body { padding: 0 !important; background: #000 !important; }
      .toolbar { display: none !important; }
      .stage { transform: none !important; margin: 0 !important; gap: 0 !important; }
      .frame { box-shadow: none !important; }
    `,
  });

  const shots = [
    { id: "#screen-1", file: "screen-1-mosbirzha-2030.png" },
    { id: "#screen-2", file: "screen-2-top-stocks-2030.png" },
  ];

  for (const shot of shots) {
    const el = await page.$(shot.id);
    if (!el) throw new Error(`Missing ${shot.id}`);
    const outPath = path.join(OUT_DIR, shot.file);
    await el.screenshot({
      path: outPath,
      type: "png",
      omitBackground: false,
    });
    const { width, height } = await el.boundingBox();
    console.log(`Saved ${outPath} (${Math.round(width)}×${Math.round(height)})`);
  }
} finally {
  await browser.close();
  server.close();
}

console.log("Done.");
