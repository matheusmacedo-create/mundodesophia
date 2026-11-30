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
    return env.ASSETS.fetch(new Request(url, request));
  },
};
