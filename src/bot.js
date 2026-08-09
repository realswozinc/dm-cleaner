const { Client, RichPresence } = require('discord.js-selfbot-v13');

const RPC_APP_ID = '1494745451910397992';
const RPC_IMAGE_KEY = '';
const RPC_BUTTONS = [
  { label: 'Discord Sunucumuz', url: 'https://discord.gg/json' },
  { label: 'Copyright By © Swozinc', url: 'https://youtube.com/@swozinc' },
];

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function hedefParse(input) {
  if (!input) return [];
  return String(input).split(/[\s,]+/g).map((s) => s.trim()).filter(Boolean);
}

function userEsles(input, user) {
  const hedef = String(input).trim().toLowerCase();
  const isim = (user.username || '').toLowerCase();
  const etiket = (user.discriminator && user.discriminator !== '0')
    ? `${isim}#${user.discriminator}`.toLowerCase()
    : isim;
  const tag = (user.tag || '').toLowerCase();
  return hedef === isim || hedef === etiket || hedef === tag ||
         hedef === `@${isim}` || hedef === `@${etiket}`;
}

function hedefCozen(client, hedefler) {
  const dk = client.channels.cache.filter((c) => c.type === 'DM' && c.recipient);
  const kullanicilar = [...dk.values()].map((c) => c.recipient);
  const sonuc = [];

  for (const h of hedefler) {
    const girdi = String(h).trim();
    if (/^\d{15,21}$/.test(girdi)) {
      sonuc.push({ girdi, id: girdi, kaynak: 'id' });
      continue;
    }
    const u = kullanicilar.find((u2) => userEsles(girdi, u2));
    if (u) sonuc.push({ girdi, id: u.id, kaynak: 'isim' });
    else sonuc.push({ girdi, id: null, kaynak: 'yok' });
  }

  return sonuc;
}

function calistir(token, hedefler, logCallback, durumCallback) {
  const client = new Client({ checkUpdate: false });
  let iptal = false;
  let silinen = 0;
  let cozuldu = false;
  let rpcTimer = null;

  function rpcGuncelle(ekstra) {
    if (!client.user) return;
    try {
      const rp = new RichPresence(client)
        .setName('Dm temizleniyor')
        .setDetails('DM temizleme işlemi sürüyor')
        .setState(ekstra || `Silinen: ${silinen}`);
      if (RPC_APP_ID) rp.setApplicationId(RPC_APP_ID);
      if (RPC_IMAGE_KEY) rp.setAssetsLargeImage(RPC_IMAGE_KEY);
      RPC_BUTTONS.slice(0, 2).forEach((b) => rp.addButton(b.label, b.url));
      client.user.setActivity(rp).catch(() => {});
    } catch (_) {}
  }

  function rpcDurdur() {
    if (!client.user) return;
    try { client.user.setActivity(null).catch(() => {}); } catch (_) {}
  }

  function iptalEt() {
    iptal = true;
  }

  const promise = new Promise((resolve) => {
    const timeout = setTimeout(() => {
      if (cozuldu) return;
      cozuldu = true;
      logCallback('Bağlantı zaman aşımına uğradı (30s).', 'hata');
      if (rpcTimer) { clearInterval(rpcTimer); rpcTimer = null; }
      rpcDurdur();
      try { client.destroy(); } catch (_) {}
      resolve({ basarili: false, hata: 'timeout', silinen });
    }, 30000);

    function bitti(sonuc) {
      if (cozuldu) return;
      cozuldu = true;
      clearTimeout(timeout);
      if (rpcTimer) { clearInterval(rpcTimer); rpcTimer = null; }
      rpcDurdur();
      try { client.destroy(); } catch (_) {}
      resolve({ ...sonuc, silinen });
    }

    client.on('ready', async () => {
      logCallback(`${client.user.tag} olarak giriş yapıldı!`, 'basari');
      rpcGuncelle('Başlangıç');
      rpcTimer = setInterval(() => rpcGuncelle(), 5000);

      const cozulen = hedefCozen(client, hedefler);
      const bulunamayan = cozulen.filter((c) => !c.id);
      if (bulunamayan.length) {
        logCallback(`Bulunamayan: ${bulunamayan.map((c) => c.girdi).join(', ')}`, 'hata');
      }

      try {
        for (const { girdi, id } of cozulen) {
          if (iptal) break;
          if (!id) continue;

          let u;
          let dm;
          try {
            u = await client.users.fetch(id);
            dm = await u.createDM();
          } catch {
            logCallback(`Kullanıcı bulunamadı: ${girdi}`, 'hata');
            continue;
          }

          const hedefAdi = u.tag || u.username || girdi;
          logCallback(`Hedef: ${hedefAdi} (${id})`, 'bilgi');
          rpcGuncelle(`Temizleniyor: ${hedefAdi}`);

          let lastId;
          let hedefSilinen = 0;
          let hataSayac = 0;

          while (!iptal) {
            let msgs;
            try {
              msgs = await dm.messages.fetch({
                limit: 100,
                ...(lastId ? { before: lastId } : {}),
              });
            } catch (e) {
              if (hataSayac++ >= 3) break;
              await delay(1500);
              continue;
            }

            if (!msgs || msgs.size === 0) break;
            hataSayac = 0;

            const sahip = msgs.filter((m) => m.author.id === client.user.id);

            if (sahip.size === 0) {
              lastId = msgs.last().id;
              continue;
            }

            for (const m of sahip.values()) {
              if (iptal) break;
              try {
                await m.delete();
                silinen += 1;
                hedefSilinen += 1;
                if (typeof durumCallback === 'function') {
                  durumCallback({ hedef: id, hedefAdi, silinen, hedefSilinen });
                }
              } catch (_) {}
              await delay(750);
            }

            lastId = msgs.last().id;
            await delay(1200);
          }

          logCallback(`Hedef ${hedefAdi}: ${hedefSilinen} mesaj silindi.`, 'bilgi');
          rpcGuncelle();
        }

        if (iptal) {
          logCallback('İşlem kullanıcı tarafından durduruldu.', 'uyari');
          bitti({ basarili: false, hata: 'iptal' });
        } else {
          logCallback('Temizlik tamamlandı.', 'basari');
          bitti({ basarili: true });
        }
      } catch (err) {
        logCallback(`Beklenmeyen hata: ${err.message}`, 'hata');
        bitti({ basarili: false, hata: err.message });
      }
    });

    client.on('error', (err) => {
      logCallback(`Bağlantı hatası: ${err.message}`, 'hata');
      bitti({ basarili: false, hata: err.message });
    });

    client.login(token).catch((err) => {
      logCallback(`Giriş başarısız: ${err.message}`, 'hata');
      bitti({ basarili: false, hata: err.message });
    });
  });

  return { promise, iptalEt };
}

module.exports = { calistir, hedefParse };
