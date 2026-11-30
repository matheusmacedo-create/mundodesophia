// Cada subdomínio serve uma pasta de public/.
// Em qualquer outro endereço (prévias) as pastas ficam acessíveis pelo caminho: /bio/, /exclusivo/.
// O painel (/admin), os arquivos enviados por ele (/m/...) e o ofertas.js salvo nele ficam em dinamico.js.
import { dinamico } from "./dinamico.js";

const SITES = {
  bio: "/bio",
  meuexclusivo: "/exclusivo",
};

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const prefix = SITES[url.hostname.split(".")[0]];
    if (prefix && url.pathname !== prefix && !url.pathname.startsWith(prefix + "/")) {
      url.pathname = prefix + url.pathname;
    }
    let path;
    try { path = decodeURIComponent(url.pathname); } catch (e) { return new Response("Bad Request", { status: 400 }); }
    const d = await dinamico(request, env, ctx, path);
    if (d) return d;
    return env.ASSETS.fetch(new Request(url, request));
  },
};
