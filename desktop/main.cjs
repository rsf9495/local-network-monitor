const { app, BrowserWindow, dialog } = require("electron");
const { pathToFileURL } = require("node:url");
const path = require("node:path");

let server;
let dashboardUrl;

app.setAppUserModelId("ir.rsdev.localnetworkmonitor");

async function startDashboardServer() {
  const serverModuleUrl = pathToFileURL(
    path.join(__dirname, "../src/server.js"),
  ).href;
  const { createServer } = await import(serverModuleUrl);
  server = createServer();

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.removeListener("error", reject);
      dashboardUrl = `http://127.0.0.1:${server.address().port}/`;
      resolve();
    });
  });
}

async function createWindow() {
  const window = new BrowserWindow({
    width: 1240,
    height: 860,
    minWidth: 720,
    minHeight: 560,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: "#090d18",
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  window.once("ready-to-show", () => window.show());
  await window.loadURL(dashboardUrl);
}

app.whenReady().then(async () => {
  try {
    await startDashboardServer();
    await createWindow();
  } catch (error) {
    dialog.showErrorBox(
      "RSDev Local Network Monitor",
      `برنامه نتوانست راه‌اندازی شود:\n${error.message}`,
    );
    app.quit();
  }
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0 && dashboardUrl) {
    createWindow();
  }
});

app.on("before-quit", () => {
  if (server?.listening) server.close();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
