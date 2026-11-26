const { app, BrowserWindow, shell, dialog } = require('electron');
const { autoUpdater } = require('electron-updater');

const COMMUNITY_URL = 'https://barkalmo-community.onrender.com';
const TRUSTED_ORIGINS = new Set([
  'https://barkalmo-community.onrender.com',
  'https://community.barkalmo.co.ke',
  'https://barkalmo.co.ke'
]);
let win;
let updateCheckInProgress = false;

function isTrustedAppUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && TRUSTED_ORIGINS.has(url.origin);
  } catch {
    return false;
  }
}

function openExternalSafely(value) {
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' || url.protocol === 'http:') {
      shell.openExternal(url.toString()).catch(error => {
        console.error('[external-link]', error.message);
      });
    }
  } catch {
    // Ignore malformed or unsupported external URLs.
  }
}

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 850,
    minWidth: 900,
    minHeight: 620,
    title: 'Barkalmo Community',
    backgroundColor: '#f5f7fb',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: false
    }
  });

  win.once('ready-to-show', () => win.show());

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isTrustedAppUrl(url) && !url.includes('openInBrowser=1')) {
      return { action: 'allow' };
    }
    openExternalSafely(url);
    return { action: 'deny' };
  });

  win.webContents.on('will-navigate', (event, url) => {
    if (!isTrustedAppUrl(url)) {
      event.preventDefault();
      openExternalSafely(url);
    }
  });

  win.loadURL(COMMUNITY_URL);
  win.on('closed', () => {
    win = null;
  });
}

function setupUpdater() {
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('update-available', () => {
    if (win) {
      win.webContents.executeJavaScript(
        "window.dispatchEvent(new CustomEvent('barkalmo:app-update', {detail:{status:'downloading'}}))"
      ).catch(() => {});
    }
  });

  autoUpdater.on('update-downloaded', async () => {
    if (!win) {
      autoUpdater.quitAndInstall();
      return;
    }
    const choice = await dialog.showMessageBox(win, {
      type: 'info',
      buttons: ['Restart and install', 'Later'],
      defaultId: 0,
      title: 'Barkalmo Community update',
      message: 'A new version is ready. Restart to install the update.'
    });
    if (choice.response === 0) autoUpdater.quitAndInstall();
  });

  autoUpdater.on('error', error => {
    console.error('[desktop-updater]', error.message);
  });

  app.whenReady().then(async () => {
    if (!app.isPackaged || updateCheckInProgress) return;
    updateCheckInProgress = true;
    try {
      await autoUpdater.checkForUpdates();
    } catch (error) {
      console.error('[desktop-update-check]', error.message);
    } finally {
      updateCheckInProgress = false;
    }
  });
}

app.whenReady().then(() => {
  createWindow();
  setupUpdater();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
