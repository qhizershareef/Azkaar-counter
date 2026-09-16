// Small dependency-free production test/preview server. Serves only dist/ under the Pages subpath.
import http from "node:http";
import { readFile } from "node:fs/promises";
import { resolve, extname, sep } from "node:path";
import { pathToFileURL } from "node:url";
const root = resolve("dist");
const base = "/Azkaar-counter/";
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
};
const port = Number(process.env.PORT || 4173);
export const createPreviewServer = () =>
  http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, "http://localhost");
      if (url.pathname === "/" || url.pathname === "/Azkaar-counter") {
        res.writeHead(302, { Location: base });
        res.end();
        return;
      }
      if (!url.pathname.startsWith(base)) throw new Error("not found");
      const relative =
        decodeURIComponent(url.pathname.slice(base.length)) || "index.html";
      const file = resolve(root, relative);
      if (!file.startsWith(root + sep)) throw new Error("not found");
      const body = await readFile(file);
      res.writeHead(200, {
        "Content-Type": types[extname(file)] || "application/octet-stream",
        "Cache-Control": "no-cache",
      });
      res.end(body);
    } catch {
      res.writeHead(404, { "Content-Type": "text/plain" });
      res.end("Not found");
    }
  });
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  createPreviewServer().listen(port, "127.0.0.1", () =>
    console.log(`Adhkaar production preview: http://127.0.0.1:${port}${base}`),
  );
}
