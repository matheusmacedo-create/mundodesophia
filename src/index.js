// Cada subdomínio serve uma pasta de public/.
// Em qualquer outro endereço (workers.dev, prévias) as pastas ficam acessíveis pelo caminho: /bio/, /laranjinha/.
const SITES = {
  bio: "/bio",
  meularanjinha: "/laranjinha",
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const prefix = SITES[url.hostname.split(".")[0]];
    if (prefix && url.pathname !== prefix && !url.pathname.startsWith(prefix + "/")) {
      url.pathname = prefix + url.pathname;
    }
    return env.ASSETS.fetch(new Request(url, request));
  },
};
