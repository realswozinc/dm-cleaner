const { app, BrowserWindow, ipcMain, nativeImage, Tray, Menu, shell } = require('electron');
const path = require('path');
const fs   = require('fs');
const bot  = require('./bot');

const appIconYolu = path.join(__dirname, '..', 'images', 'uygulama.png');
let appIcon = nativeImage.createEmpty();
try {
  appIcon = nativeImage.createFromBuffer(fs.readFileSync(appIconYolu));
} catch (_) {}
const dataFile = path.join(app.getPath('userData'), 'ayarlar.json');

let win;
let tray;
let kureselIptal = false;
const aktifIslemler = new Map();

function ayarOku() {
  try { return JSON.parse(fs.readFileSync(dataFile, 'utf8')); }
  catch { return { tokenler: [], hedefler: '' }; }
}

function ayarYaz(data) {
  fs.writeFileSync(dataFile, JSON.stringify(data, null, 2), 'utf8');
}

function createWindow() {
  app.setAppUserModelId('DM Temizleyici');

  win = new BrowserWindow({
    width: 500,
    height: 740,
    resizable: false,
    frame: false,
    titleBarStyle: 'hidden',
    title: 'DM Temizleyici',
    icon: appIcon,
    webPreferences: { nodeIntegration: true, contextIsolation: false },
    autoHideMenuBar: true,
    opacity: 0,
  });

  win.loadFile(path.join(__dirname, 'renderer.html'));

  win.once('ready-to-show', () => {
    win.show();
    let op = 0;
    const fade = setInterval(() => {
      op = Math.min(op + 0.07, 1);
      win.setOpacity(op);
      if (op >= 1) clearInterval(fade);
    }, 16);
  });

  win.on('close', (e) => {
    e.preventDefault();
    win.hide();
  });
}

function createTray() {
  tray = new Tray(appIcon.isEmpty() ? nativeImage.createEmpty() : appIcon);
  tray.setToolTip('DM Temizleyici');

  const menu = Menu.buildFromTemplate([
    { label: 'Aç',   click: () => { win.show(); win.focus(); } },
    { type: 'separator' },
    { label: 'Çıkış', click: () => { app.exit(0); } },
  ]);

  tray.setContextMenu(menu);
  tray.on('double-click', () => { win.show(); win.focus(); });
}

app.whenReady().then(() => {
  createWindow();
  createTray();
});

app.on('window-all-closed', () => {});
app.on('before-quit', () => { aktifIslemler.forEach((islem) => islem.iptalEt()); });

ipcMain.on('minimize',  () => win.minimize());
ipcMain.on('kapat',     () => win.hide());
ipcMain.on('openLink',  (_, url) => shell.openExternal(url));

ipcMain.handle('ayarOku',  () => ayarOku());
ipcMain.handle('ayarYaz',  (_, data) => { ayarYaz(data); return true; });

ipcMain.handle('baslat', async (_, { tokenler, hedefler }) => {
  kureselIptal = false;
  const sonuclar = [];

  for (const token of tokenler) {
    if (kureselIptal) {
      sonuclar.push({ basarili: false, hata: 'iptal', silinen: 0 });
      continue;
    }

    const islem = bot.calistir(token, hedefler, (mesaj, tip) => {
      win.webContents.send('log', { token, mesaj, tip });
    }, (durum) => {
      win.webContents.send('durum', { token, ...durum });
    });

    aktifIslemler.set(token, islem);
    const s = await islem.promise;
    aktifIslemler.delete(token);
    sonuclar.push(s);

    if (s.hata === 'iptal') kureselIptal = true;
  }

  return sonuclar;
});

ipcMain.on('durdur', () => {
  kureselIptal = true;
  aktifIslemler.forEach((islem) => islem.iptalEt());
  aktifIslemler.clear();
  win.webContents.send('log', { mesaj: 'Durdurma isteği iletildi.', tip: 'uyari' });
});
