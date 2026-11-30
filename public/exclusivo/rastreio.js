/* =====================================================================
   RASTREIO — usado pela página exclusiva e pela bio.
   Publicado em https://meuexclusivo.mundodesophya.com/rastreio.js

   • Identifica o aparelho com FingerprintJS (fp.min.js, v5, licença MIT).
     O mesmo aparelho recebe o mesmo visitor_id na bio e no exclusivo,
     mesmo sem cookies. A versão gratuita acerta ~40–60% dos casos; o id
     também fica salvo no navegador para não mudar entre visitas.
   • Guarda a origem da visita: utm_*, fbclid, gclid, ttclid (primeiro e
     último toque) e cria o cookie _fbc que o Meta Pixel usa.
   • Repassa utm_* e fbclid nos links para outros subdomínios
     de mundodesophya.com, para a origem não se perder entre páginas.
   • Envia tudo para window.dataLayer (Google Tag Manager, se instalado).
   • Não instala o Meta Pixel: ele fica na página exclusiva (só depois
     do 18+) e na bio, que leem o visitor_id daqui (Rastreio.dados())
     para mandar como external_id.

   Uso na página: Rastreio.evento("nome", { ... }) e Rastreio.dados().
   ===================================================================== */
(function () {
  "use strict";
  if (window.Rastreio) return;

  var DOMINIO = "mundodesophya.com";
  var CAMPOS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "fbclid", "gclid", "ttclid"];
  var me = document.currentScript;
  var base = me && me.src ? me.src : location.href;
  var dl = (window.dataLayer = window.dataLayer || []);

  var store = {
    get: function (k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  };

  // Origem da visita
  var atual = {};
  var q = new URLSearchParams(location.search);
  CAMPOS.forEach(function (k) { var v = q.get(k); if (v) atual[k] = v.slice(0, 200); });
  var temOrigem = Object.keys(atual).length > 0;
  if (temOrigem) {
    atual.pagina = location.hostname + location.pathname;
    atual.quando = new Date().toISOString();
    if (!store.get("ms_primeiro")) store.set("ms_primeiro", atual);
    store.set("ms_ultimo", atual);
  }
  var ultimo = store.get("ms_ultimo") || {};
  var primeiro = store.get("ms_primeiro") || {};

  if (atual.fbclid && document.cookie.indexOf("_fbc=") < 0) {
    var host = location.hostname.slice(-DOMINIO.length) === DOMINIO ? ";domain=." + DOMINIO : "";
    document.cookie = "_fbc=fb.1." + Date.now() + "." + atual.fbclid + ";path=/;max-age=7776000;SameSite=Lax" + host;
  }

  // Identificação do aparelho
  var salvo = store.get("ms_visitante");
  var visitante = { visitor_id: salvo && salvo.id ? salvo.id : null, confianca: salvo ? salvo.confianca : null };

  function carregarLib() {
    return new Promise(function (ok, erro) {
      if (window.FingerprintJS) return ok(window.FingerprintJS);
      var s = document.createElement("script");
      s.src = new URL("fp.min.js", base).href;
      s.async = true;
      s.onload = function () { window.FingerprintJS ? ok(window.FingerprintJS) : erro(new Error("FingerprintJS")); };
      s.onerror = erro;
      document.head.appendChild(s);
    });
  }

  var pronto = carregarLib()
    .then(function (FP) { return FP.load({ monitoring: false }); })
    .then(function (agente) { return agente.get(); })
    .then(function (r) {
      var conf = r.confidence ? Math.round(r.confidence.score * 100) / 100 : null;
      // O id salvo no navegador vale mais que um novo cálculo: só troca se ainda não houver um.
      if (!visitante.visitor_id) visitante.visitor_id = r.visitorId;
      visitante.fingerprint = r.visitorId;
      visitante.confianca = conf;
      store.set("ms_visitante", { id: visitante.visitor_id, confianca: conf });
    })
    .catch(function () {
      if (!visitante.visitor_id) {
        visitante.visitor_id = "r" + Math.random().toString(36).slice(2) + Date.now().toString(36);
        store.set("ms_visitante", { id: visitante.visitor_id, confianca: null });
      }
    })
    .then(function () { evento("visitante"); return dados(); });

  function dados() {
    var d = { visitor_id: visitante.visitor_id, fingerprint: visitante.fingerprint || null, confianca: visitante.confianca };
    CAMPOS.forEach(function (k) { if (ultimo[k]) d[k] = ultimo[k]; });
    if (primeiro.utm_source || primeiro.fbclid) d.primeira_origem = primeiro.utm_source || "facebook";
    return d;
  }

  function evento(nome, extra) {
    var e = Object.assign({ event: nome }, dados(), extra || {});
    try { dl.push(e); } catch (err) {}
    return e;
  }

  // Leva a origem para links de outros subdomínios (ex.: bio → meuexclusivo).
  function repassar(a) {
    try {
      var u = new URL(a.href, location.href);
      if (u.hostname === location.hostname || u.hostname.slice(-DOMINIO.length) !== DOMINIO) return;
      var mudou = false;
      CAMPOS.forEach(function (k) { if (ultimo[k] && !u.searchParams.has(k)) { u.searchParams.set(k, ultimo[k]); mudou = true; } });
      if (mudou) a.href = u.href;
    } catch (e) {}
  }

  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest("a[href]");
    if (!a) return;
    repassar(a);
    var u;
    try { u = new URL(a.href, location.href); } catch (err) { return; }
    if (u.hostname === location.hostname) return;
    var link = u.hostname + u.pathname;
    evento("clique_link", { link: link, link_texto: (a.textContent || "").trim().replace(/\s+/g, " ").slice(0, 80) });
  }, true);

  window.Rastreio = { pronto: pronto, dados: dados, evento: evento };
})();
