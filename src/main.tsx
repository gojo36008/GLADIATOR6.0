import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./style.css";

if (!window.gladiator) {
  const fallbackConfig = () => {
    try {
      return JSON.parse(localStorage.getItem("gladiator6-config") || "{}");
    } catch {
      return {};
    }
  };
  window.gladiator = {
    getConfig: async () => ({ city: "London", ttsEndpoint: "http://127.0.0.1:8080/v1/tts", llmEndpoint: "", ...fallbackConfig() }),
    setConfig: async (value) => {
      const next = { city: "London", ttsEndpoint: "http://127.0.0.1:8080/v1/tts", llmEndpoint: "", ...fallbackConfig(), ...value };
      localStorage.setItem("gladiator6-config", JSON.stringify(next));
      return next;
    },
    health: async () => ({ ok: true, data: { Mode: "Browser preview", Platform: navigator.platform, Note: "Windows health checks are available in the Electron app" } }),
    weather: async (city) => {
      try {
        const geoResponse = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=en&format=json`);
        const geo = await geoResponse.json();
        if (!geo.results?.length) return { ok: false, data: null, error: "City not found" };
        const place = geo.results[0];
        const weatherResponse = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,wind_speed_10m,weather_code`);
        const weather = await weatherResponse.json();
        return { ok: true, data: { location: `${place.name}, ${place.country}`, temperature: weather.current.temperature_2m, wind: weather.current.wind_speed_10m, code: weather.current.weather_code } };
      } catch (error) {
        return { ok: false, data: null, error: error instanceof Error ? error.message : "Weather unavailable" };
      }
    },
    headlines: async (topic) => {
      try {
        const response = await fetch(`https://news.google.com/rss/search?q=${encodeURIComponent(topic || "world news")}&hl=en-US&gl=US&ceid=US:en`);
        const xml = await response.text();
        const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, 8).map((match) => {
          const title = match[1].match(/<title>([\s\S]*?)<\/title>/)?.[1]?.replace(/<!\[CDATA\[|\]\]>/g, "").trim() || "Untitled";
          return { title: title.replace(/&amp;/g, "&") };
        });
        return { ok: true, data: items };
      } catch (error) {
        return { ok: false, data: [], error: error instanceof Error ? error.message : "News unavailable" };
      }
    },
    dictionary: async (word) => {
      try {
        const response = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`);
        if (!response.ok) return { ok: false, data: null, error: "Word not found" };
        const entries = await response.json();
        return { ok: true, data: entries[0] };
      } catch (error) {
        return { ok: false, data: null, error: error instanceof Error ? error.message : "Dictionary unavailable" };
      }
    },
    tts: async () => ({ ok: false, data: null, error: "Fish Audio is available in the Windows Electron app." }),
    conversation: async () => ({ ok: false, data: null, error: "Local conversation is available in the Windows Electron app." }),
    action: async (payload) => {
      if (payload.type === "search" || payload.type === "open") {
        window.open(`https://www.google.com/search?q=${encodeURIComponent(String(payload.query || ""))}`, "_blank", "noopener");
        return { ok: true };
      }
      if (payload.type === "checkUpdate") {
        window.open("https://github.com/gojo36008/GLADIATOR6.0/releases", "_blank", "noopener");
        return { ok: true };
      }
      return { ok: false, error: "Desktop actions require the Windows Electron app." };
    },
  };
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
