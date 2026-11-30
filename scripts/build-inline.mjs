// Gera um Worker que serve uma pasta de public/ com os arquivos embutidos no próprio script.
// Usado para publicar a partir das sessões do Claude na nuvem, onde o upload de assets
// do wrangler é recusado (veja PUBLICAR.md). Fora delas, prefira `npx wrangler deploy`.
//
// Uso: node scripts/build-inline.mjs <pasta> <saída.js> [SITES em JSON] [página para caminhos sem arquivo]
//   Worker:  node scripts/build-inline.mjs public dist/worker.mjs '{"bio":"/bio","meuexclusivo":"/exclusivo"}'
//   Bio:     node scripts/build-inline.mjs public/bio dist/bio/_worker.js '{}' /index.html
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, extname, join, relative } from "node:path";

const [, , dir, out, sitesArg = "{}", fallback = ""] = process.argv;
if (!dir || !out) {
  console.error("Uso: node scripts/build-inline.mjs <pasta> <saída.js> [SITES em JSON] [fallback]");
  process.exit(1);
}

const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp",
  ".gif": "image/gif", ".mp4": "video/mp4", ".ico": "image/x-icon", ".json": "application/json",
};
const TEXT = new Set([".html", ".js", ".css", ".svg", ".json"]);

const files = {};
(function walk(path) {
  for (const name of readdirSync(path)) {
    const full = join(path, name);
    if (statSync(full).isDirectory()) { walk(full); continue; }
    if (name === ".gitkeep") continue;
    const ext = extname(name).toLowerCase();
    const key = "/" + relative(dir, full).split("\\").join("/");
    const buf = readFileSync(full);
    files[key] = TEXT.has(ext)
      ? { t: TYPES[ext], s: buf.toString("utf8") }
      : { t: TYPES[ext] || "application/octet-stream", b: buf.toString("base64") };
  }
})(dir);

const worker = `// Gerado por scripts/build-inline.mjs a partir de ${dir}/. Não edite: gere de novo.
const FILES = ${JSON.stringify(files)};
const SITES = ${JSON.stringify(JSON.parse(sitesArg))};
const FALLBACK = ${JSON.stringify(fallback || null)};
const HAS_EXTENSION = /\\.[a-z0-9]+$/i;
const bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

function find(path) {
  if (FILES[path]) return { path };
  if (path.endsWith("/") && FILES[path + "index.html"]) return { path: path + "index.html" };
  if (!path.endsWith("/") && FILES[path + "/index.html"]) return { redirect: path + "/" };
  if (FALLBACK && !HAS_EXTENSION.test(path)) return { path: FALLBACK };
  return null;
}

export default {
  async fetch(request) {
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method Not Allowed", { status: 405, headers: { allow: "GET, HEAD" } });
    }
    const url = new URL(request.url);
    const prefix = SITES[url.hostname.split(".")[0]];
    let path = decodeURIComponent(url.pathname);
    if (prefix && path !== prefix && !path.startsWith(prefix + "/")) path = prefix + path;
    const hit = find(path);
    if (!hit) return new Response("Not Found", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
    if (hit.redirect) {
      const to = new URL(url);
      to.pathname = prefix && hit.redirect.startsWith(prefix + "/") ? hit.redirect.slice(prefix.length) : hit.redirect;
      return Response.redirect(to.toString(), 307);
    }
    const file = FILES[hit.path];
    const html = file.t.startsWith("text/html");
    const headers = {
      "content-type": file.t,
      "x-content-type-options": "nosniff",
      "referrer-policy": "strict-origin-when-cross-origin",
      // O HTML leva o país da visita (abaixo): nada de cópia compartilhada.
      "cache-control": file.t.startsWith("image/") ? "public, max-age=3600" : html ? "private, max-age=0, must-revalidate" : "public, max-age=0, must-revalidate",
    };
    const body = request.method === "HEAD" ? null : file.s != null ? file.s : bytes(file.b);
    const res = new Response(body, { headers });
    // Marca o país da conexão em <html data-pais="US">: a Meu Exclusivo usa isso para mostrar o
    // pagamento internacional a quem está fora do Brasil (veja "internacional" em ofertas.js).
    const pais = request.cf && request.cf.country;
    if (!html || !body || !pais) return res;
    return new HTMLRewriter().on("html", { element(el) { el.setAttribute("data-pais", pais); } }).transform(res);
  },
};
`;

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, worker);
console.log(`${out}: ${Object.keys(files).length} arquivos, ${(worker.length / 1024).toFixed(1)} KiB`);
