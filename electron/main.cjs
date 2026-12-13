const { app, BrowserWindow, ipcMain, shell, dialog } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const { execFile } = require("node:child_process");

const isDev = !app.isPackaged;
let mainWindow;

function configPath() {
  return path.join(app.getPath("userData"), "gladiator6.json");
}

function getConfig() {
  const defaults = {
    city: "London",
    ttsEndpoint: "http://127.0.0.1:8080/v1/tts",
    llmEndpoint: "",
  };
  try {
    return { ...defaults, ...JSON.parse(fs.readFileSync(configPath(), "utf8")) };
  } catch {
    return defaults;
  }
}

function setConfig(value) {
  fs.mkdirSync(path.dirname(configPath()), { recursive: true });
  fs.writeFileSync(configPath(), JSON.stringify({ ...getConfig(), ...value }, null, 2));
  return getConfig();
}

function runPowerShell(script) {
  return new Promise((resolve, reject) => {
    execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script], { windowsHide: true, timeout: 15000 }, (error, stdout, stderr) => {
      if (error) reject(new Error(stderr.trim() || error.message));
      else resolve(stdout.trim());
    });
  });
}

async function fetchJson(url, options) {
  const response = await fetch(url, options);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

function escapeXml(value) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 980,
    minHeight: 680,
    backgroundColor: "#071014",
    title: "Gladiator 6.0",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  if (isDev) mainWindow.loadURL("http://127.0.0.1:5173");
  else mainWindow.loadFile(path.join(__dirname, "..", "dist", "index.html"));
}

app.whenReady().then(() => {
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

ipcMain.handle("config:get", () => getConfig());
ipcMain.handle("config:set", (_event, value) => setConfig(value));

ipcMain.handle("system:health", async () => {
  try {
    if (process.platform !== "win32") {
      return { ok: true, data: { Platform: `${process.platform} ${process.arch}`, Host: os.hostname(), Memory: `${Math.round(os.totalmem() / 1024 / 1024)} MB` } };
    }
    const script = `
$os = Get-CimInstance Win32_OperatingSystem
$cpu = Get-CimInstance Win32_Processor | Select-Object -First 1
$disk = Get-CimInstance Win32_LogicalDisk -Filter "DriveType=3" | Select-Object -First 1
$firewall = Get-NetFirewallProfile | Where-Object Enabled -eq True | Measure-Object
$lastBoot = $os.LastBootUpTime
[PSCustomObject]@{
 Windows = $os.Caption
 CPU = $cpu.Name
 MemoryAvailableGB = [math]::Round($os.FreePhysicalMemory / 1MB, 1)
 DiskFreeGB = [math]::Round($disk.FreeSpace / 1GB, 1)
 FirewallProfilesEnabled = $firewall.Count
 UptimeHours = [math]::Round(((Get-Date) - $lastBoot).TotalHours, 1)
} | ConvertTo-Json -Compress
`;
    const parsed = JSON.parse(await runPowerShell(script));
    return { ok: true, data: parsed };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Health check failed" };
  }
});

ipcMain.handle("data:weather", async (_event, city) => {
  try {
    const query = encodeURIComponent(city || "London");
    const geo = await fetchJson(`https://geocoding-api.open-meteo.com/v1/search?name=${query}&count=1&language=en&format=json`);
    if (!geo.results?.length) throw new Error("City not found");
    const place = geo.results[0];
    const forecast = await fetchJson(`https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,wind_speed_10m,weather_code`);
    return {
      ok: true,
      data: {
        location: `${place.name}${place.country ? `, ${place.country}` : ""}`,
        temperature: forecast.current.temperature_2m,
        wind: forecast.current.wind_speed_10m,
        code: forecast.current.weather_code,
      },
    };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Weather service unavailable" };
  }
});

ipcMain.handle("data:headlines", async (_event, topic) => {
  try {
    const query = encodeURIComponent(topic || "world news");
    const response = await fetch(`https://news.google.com/rss/search?q=${query}&hl=en-US&gl=US&ceid=US:en`);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const xml = await response.text();
    const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, 8).map((match) => {
      const title = match[1].match(/<title>([\s\S]*?)<\/title>/)?.[1]?.replace(/<!\[CDATA\[|\]\]>/g, "").trim() || "Untitled";
      const link = match[1].match(/<link>([\s\S]*?)<\/link>/)?.[1]?.trim() || "";
      return { title: title.replace(/&amp;/g, "&"), link };
    });
    return { ok: true, data: items };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "News service unavailable" };
  }
});

ipcMain.handle("data:dictionary", async (_event, word) => {
  try {
    const result = await fetchJson(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`);
    return { ok: true, data: result[0] };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Dictionary unavailable" };
  }
});

ipcMain.handle("voice:tts", async (_event, text) => {
  try {
    const config = getConfig();
    const referenceUrl = "https://huggingface.co/datasets/zhaochenyang20/seed-tts-eval-mini/resolve/main/en/prompt-wavs/common_voice_en_10119832.wav";
    const response = await fetch(config.ttsEndpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text,
        reference_audio_url: referenceUrl,
        reference_text: "We asked over twenty different people, and they all said it was his.",
        previous_takes: ["The quarterly report is due on Wednesday, so please finish it by noon."],
      }),
    });
    if (!response.ok) throw new Error(`Local Fish service returned HTTP ${response.status}`);
    const bytes = Buffer.from(await response.arrayBuffer());
    const mimeType = response.headers.get("content-type")?.split(";")[0] || "audio/wav";
    return { ok: true, data: bytes.toString("base64"), mimeType };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Fish Audio is unavailable" };
  }
});

ipcMain.handle("conversation:send", async (_event, prompt, history) => {
  try {
    const config = getConfig();
    if (!config.llmEndpoint) throw new Error("Configure a local conversation endpoint in Gladiator settings.");
    const response = await fetch(`${String(config.llmEndpoint).replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "gladiator",
        messages: [
          { role: "system", content: "You are Gladiator 6.0, a respectful Windows voice assistant. Always address the user as Sir. Be concise. Never claim to send messages or change system security unless the app confirmed a separate action." },
          ...history.slice(-8).map((item) => ({ role: item.role === "assistant" ? "assistant" : "user", content: item.text })),
          { role: "user", content: prompt },
        ],
        stream: false,
      }),
    });
    if (!response.ok) throw new Error(`Local model returned HTTP ${response.status}`);
    const result = await response.json();
    return { ok: true, data: result.choices?.[0]?.message?.content?.trim() || null };
  } catch (error) {
    return { ok: false, data: null, error: error instanceof Error ? error.message : "Local conversation unavailable" };
  }
});

ipcMain.handle("action:execute", async (_event, payload) => {
  try {
    const confirmDangerous = async (message) => {
      if (!mainWindow) return false;
      const answer = await dialog.showMessageBox(mainWindow, {
        type: "question",
        buttons: ["Cancel", "Continue"],
        defaultId: 1,
        cancelId: 0,
        title: "Gladiator confirmation",
        message,
      });
      return answer.response === 1;
    };

    if (payload.type === "search") {
      await shell.openExternal(`https://www.google.com/search?q=${encodeURIComponent(String(payload.query || ""))}`);
      return { ok: true };
    }
    if (payload.type === "open") {
      const query = String(payload.query || "");
      if (/^(?:https?:\/\/)/i.test(query)) await shell.openExternal(query);
      else await shell.openExternal(`https://www.google.com/search?q=${encodeURIComponent(query)}`);
      return { ok: true };
    }
    if (payload.type === "message") {
      const approved = await confirmDangerous(`Open ${payload.service} with a draft? Gladiator will not send it automatically.`);
      if (!approved) return { ok: false, error: "Cancelled by Sir" };
      const text = encodeURIComponent(String(payload.text || ""));
      const recipient = String(payload.recipient || "").replace(/\s+/g, "");
      let url = "";
      if (payload.service === "WhatsApp") url = `https://wa.me/${recipient ? recipient.replace(/^\+/, "") : ""}?text=${text}`;
      if (payload.service === "Microsoft Teams") url = `https://teams.microsoft.com/l/chat/0/0?users=${encodeURIComponent(recipient)}&message=${text}`;
      if (payload.service === "Telegram") url = recipient ? `https://t.me/${recipient.replace(/^@/, "")}?text=${text}` : `https://telegram.org`;
      if (payload.service === "Email") url = `mailto:${recipient ? encodeURIComponent(recipient) : ""}?subject=Gladiator%206.0%20Draft&body=${text}`;
      await shell.openExternal(url);
      return { ok: true };
    }
    if (payload.type === "firewall") {
      if (process.platform === "win32") await shell.openExternal("windowsdefender://RansomwareProtection/");
      return { ok: true };
    }
    if (payload.type === "checkUpdate") {
      await shell.openExternal("https://github.com/gojo36008/GLADIATOR6.0/releases");
      return { ok: true };
    }
    return { ok: false, error: "Unknown action" };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Action failed" };
  }
});
