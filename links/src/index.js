// Links curtos de cada rede no domínio principal, direto para o bot da Sophya no Telegram.
// mundodesophya.com/instagram, /tiktok e /fb abrem o bot com a tag da rede no ?start=, para o bot
// saber de onde veio cada pessoa. Para outra rede, acrescente uma linha em REDES.
const BOT = "https://telegram.me/mundodesophya_bot";
const REDES = {
  instagram: "instagram", insta: "instagram", ig: "instagram",
  tiktok: "tiktok", tt: "tiktok",
  fb: "fb", facebook: "fb",
};

export default {
  fetch(request) {
    const url = new URL(request.url);
    const parte = decodeURIComponent(url.pathname.split("/")[1] || "").toLowerCase();
    const tag = REDES[parte];
    const headers = { "cache-control": "no-store", "referrer-policy": "no-referrer" };
    if (tag) return new Response(null, { status: 302, headers: { ...headers, location: `${BOT}?start=${tag}` } });
    // Qualquer outro endereço vai para a bio.
    return new Response(null, { status: 302, headers: { ...headers, location: "https://bio.mundodesophya.com/" } });
  },
};
