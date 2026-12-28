// Proves the SQLite driver loads inside real Electron (main process), without a window.
const { app } = require("electron");

app.whenReady().then(() => {
  const Database = require("better-sqlite3");
  const db = new Database(":memory:");
  const { v } = db.prepare("SELECT sqlite_version() AS v").get();
  db.close();
  console.log(JSON.stringify({ electron: process.versions.electron, node: process.versions.node, abi: process.versions.modules, sqlite: v }));
  app.quit();
}).catch((error) => {
  console.error(error);
  app.exit(1);
});
