// Cada subdomínio serve uma pasta de public/.
// Em qualquer outro endereço (prévias) as pastas ficam acessíveis pelo caminho: /bio/, /exclusivo/.
const SITES = {
  bio: "/bio",
  meuexclusivo: "/exclusivo",
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const prefix = SITES[url.hostname.split(".")[0]];
    if (prefix && url.pathname !== prefix && !url.pathname.startsWith(prefix + "/")) {
      url.pathname = prefix + url.pathname;
    }
    return comPais(await env.ASSETS.fetch(new Request(url, request)), request);
  },
};

// Marca o país da conexão em <html data-pais="US">: a Meu Exclusivo usa isso para mostrar o
// pagamento internacional a quem está fora do Brasil (veja "internacional" em ofertas.js).
function comPais(res, request) {
  const pais = request.cf && request.cf.country;
  if (!pais || res.status !== 200 || !res.body || !(res.headers.get("content-type") || "").includes("text/html")) return res;
  const html = new HTMLRewriter().on("html", { element(el) { el.setAttribute("data-pais", pais); } }).transform(res);
  const out = new Response(html.body, html);
  // A página muda conforme o país: nada de cópia compartilhada.
  out.headers.set("cache-control", "private, max-age=0, must-revalidate");
  out.headers.delete("etag");
  return out;
}
