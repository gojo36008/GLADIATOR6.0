import { useCallback, useEffect, useRef, useState } from "react";

declare global {
  interface Window {
    gladiator: {
      getConfig: () => Promise<Record<string, unknown>>;
      setConfig: (value: Record<string, unknown>) => Promise<Record<string, unknown>>;
      health: () => Promise<{ ok: boolean; data: Record<string, unknown> | null; error?: string }>;
      weather: (city: string) => Promise<{ ok: boolean; data: unknown | null; error?: string }>;
      headlines: (topic?: string) => Promise<{ ok: boolean; data: unknown[] | null; error?: string }>;
      dictionary: (word: string) => Promise<{ ok: boolean; data: unknown | null; error?: string }>;
      tts: (text: string) => Promise<{ ok: boolean; data: string | null; mimeType?: string; error?: string }>;
      conversation: (prompt: string, history: { role: string; text: string }[]) => Promise<{ ok: boolean; data: string | null; error?: string }>;
      action: (payload: { type: string; [key: string]: unknown }) => Promise<{ ok: boolean; data?: unknown; error?: string }>;
    };
  }
}

interface SpeechRecognitionAlternative {
  transcript: string;
}
interface SpeechRecognitionResult {
  isFinal: boolean;
  [index: number]: SpeechRecognitionAlternative;
}
interface SpeechRecognitionEvent extends Event {
  results: { [index: number]: SpeechRecognitionResult; length: number };
}
interface SpeechRecognitionErrorEvent extends Event {
  error: string;
}
interface SpeechRecognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}
declare global {
  interface Window {
    SpeechRecognition?: new () => SpeechRecognition;
    webkitSpeechRecognition?: new () => SpeechRecognition;
  }
}

type Notice = { kind: "success" | "warning" | "error"; text: string };

function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

export default function App() {
  const [booting, setBooting] = useState(true);
  const [bootStep, setBootStep] = useState(0);
  const [draft, setDraft] = useState("");
  const [messages, setMessages] = useState([
    { role: "assistant", text: "Good morning, Sir. Gladiator 6.0 is ready. How may I assist you?" },
  ]);
  const [status, setStatus] = useState("STANDBY");
  const [notice, setNotice] = useState<Notice | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [city, setCity] = useState("London");
  const [ttsEndpoint, setTtsEndpoint] = useState("http://127.0.0.1:8080/v1/tts");
  const [llmEndpoint, setLlmEndpoint] = useState("");
  const [messageService, setMessageService] = useState("WhatsApp");
  const [recipient, setRecipient] = useState("");
  const [messageDraft, setMessageDraft] = useState("");
  const [spokenSeconds, setSpokenSeconds] = useState(() => {
    const stored = JSON.parse(localStorage.getItem("gladiator6-usage") || "{}") as { date?: string; seconds?: number };
    return stored.date === todayKey() ? stored.seconds ?? 0 : 0;
  });
  const recognitionRef = useRef<SpeechRecognition | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    window.gladiator.getConfig().then((config) => {
      setCity(String(config.city ?? "London"));
      setTtsEndpoint(String(config.ttsEndpoint ?? "http://127.0.0.1:8080/v1/tts"));
      setLlmEndpoint(String(config.llmEndpoint ?? ""));
    });
  }, []);

  useEffect(() => {
    if (!booting) return;
    const bootTimer = window.setInterval(() => {
      setBootStep((step) => {
        if (step >= 3) {
          window.clearInterval(bootTimer);
          window.setTimeout(() => setBooting(false), 350);
          return 3;
        }
        return step + 1;
      });
    }, 500);
    return () => window.clearInterval(bootTimer);
  }, [booting]);

  useEffect(() => {
    localStorage.setItem("gladiator6-usage", JSON.stringify({ date: todayKey(), seconds: spokenSeconds }));
  }, [spokenSeconds]);

  const remainingSeconds = Math.max(0, 300 - spokenSeconds);

  useEffect(() => {
    const interval = window.setInterval(() => {
      if (status === "LISTENING" || status === "SPEAKING") {
        setSpokenSeconds((value) => Math.min(300, value + 1));
      }
    }, 1000);
    return () => window.clearInterval(interval);
  }, [status]);

  const speak = useCallback(async (text: string) => {
    if (spokenSeconds >= 300) {
      setNotice({ kind: "warning", text: "Sir, today's five-minute conversation limit has been reached." });
      return;
    }
    setStatus("SPEAKING");
    const result = await window.gladiator.tts(text);
    if (!result.ok || !result.data) {
      setStatus("READY");
      setNotice({ kind: "warning", text: `Sir, Fish Audio could not respond. ${result.error ?? "Check the local voice service."}` });
      return;
    }
    const audio = new Audio(`data:${result.mimeType ?? "audio/wav"};base64,${result.data}`);
    audioRef.current = audio;
    audio.onended = () => setStatus("READY");
    audio.onerror = () => {
      setStatus("READY");
      setNotice({ kind: "error", text: "Sir, the Fish Audio response could not be played." });
    };
    await audio.play().catch(() => {
      setStatus("READY");
      setNotice({ kind: "warning", text: "Sir, speaker playback was blocked. Click the screen once, then try again." });
    });
  }, [spokenSeconds]);

  const addAssistantReply = useCallback((text: string) => {
    setMessages((items) => [...items, { role: "assistant", text }]);
    void speak(text);
  }, [speak]);

  const runCommand = useCallback(async (raw: string) => {
    const command = raw.trim();
    if (!command) return;
    setMessages((items) => [...items, { role: "user", text: command }]);
    setDraft("");
    setStatus("PROCESSING");

    const lower = command.toLowerCase();
    if (lower === "hello" || lower === "hi" || lower.includes("gladiator")) {
      addAssistantReply("Yes, Sir. I am listening.");
    } else if (lower.includes("weather")) {
      const result = await window.gladiator.weather(city);
      if (!result.ok) {
        addAssistantReply(`Sir, I could not update the weather. ${result.error ?? ""}`);
      } else {
        const weather = result.data as { location: string; temperature: number; wind: number; code: number };
        addAssistantReply(`Sir, the latest reading for ${weather.location} is ${weather.temperature} degrees Celsius, with wind at ${weather.wind} kilometres per hour.`);
      }
    } else if (lower.includes("headline") || lower.includes("news")) {
      const topic = lower.replace(/.*(?:headline|news)(?: about)?\s*/i, "").trim();
      const result = await window.gladiator.headlines(topic || "world news");
      if (!result.ok) {
        addAssistantReply(`Sir, I could not retrieve the headlines. ${result.error ?? ""}`);
      } else {
        const headlines = (result.data as { title: string }[]).slice(0, 5);
        addAssistantReply(headlines.length
          ? `Sir, the latest headlines are: ${headlines.map((item, index) => `${index + 1}. ${item.title}`).join(" ")}`
          : "Sir, I could not find any headlines at this time.");
      }
    } else if (/^(?:what does|define|meaning of)\b/i.test(command)) {
      const word = command.replace(/^(?:what does|define|meaning of)\s*/i, "").replace(/[?.\s]+$/g, "");
      const result = await window.gladiator.dictionary(word);
      if (!result.ok) {
        addAssistantReply(`Sir, I could not find a dictionary entry for ${word}.`);
      } else {
        const entry = result.data as { word: string; phonetic?: string; meanings: { partOfSpeech: string; definitions: { definition: string }[] }[] };
        const definition = entry.meanings?.[0]?.definitions?.[0]?.definition;
        addAssistantReply(definition ? `Sir, ${entry.word} means ${definition}.` : `Sir, I found the word ${entry.word}, but no concise definition was available.`);
      }
    } else if (lower.includes("check laptop") || lower.includes("system health") || lower.includes("health check")) {
      const result = await window.gladiator.health();
      if (!result.ok) {
        addAssistantReply(`Sir, the health check failed. ${result.error ?? ""}`);
      } else {
        const data = result.data as Record<string, unknown>;
        addAssistantReply(`Sir, the Windows health check is complete. ${Object.entries(data).map(([key, value]) => `${key}: ${String(value)}`).join(". ")}.`);
      }
    } else if (lower.includes("open ") || lower.includes("search ")) {
      const isSearch = lower.includes("search ");
      const result = await window.gladiator.action({
        type: isSearch ? "search" : "open",
        query: command.replace(/^(?:please\s+)?(?:search|open)\s*/i, "").replace(/[?.]+$/g, ""),
      });
      addAssistantReply(result.ok
        ? "Yes, Sir. I opened the requested destination."
        : `Sir, I could not complete that request. ${result.error ?? ""}`);
    } else if (lower.includes("send") || lower.includes("message") || lower.includes("reply")) {
      setSettingsOpen(true);
      addAssistantReply("Yes, Sir. I opened the approved messaging composer. No message is sent until you confirm and send it.");
    } else {
      if (!llmEndpoint.trim()) {
        addAssistantReply("Sir, I am ready. Configure a local conversation endpoint in settings for free-form conversation.");
      } else {
        const result = await window.gladiator.conversation(command, messages);
        if (!result.ok) {
          addAssistantReply(`Sir, I could not reach your local conversation model. ${result.error ?? ""}`);
        } else {
          const answer = result.data?.trim();
          addAssistantReply(answer ? answer : "Sir, my local conversation model did not return a response.");
        }
      }
    }
  }, [addAssistantReply, city, llmEndpoint, messages]);

  const startListening = () => {
    if (spokenSeconds >= 300) {
      setNotice({ kind: "warning", text: "Sir, today's five-minute conversation limit has been reached." });
      return;
    }
    const Recognition = window.SpeechRecognition ?? window.webkitSpeechRecognition;
    if (!Recognition) {
      setNotice({ kind: "error", text: "Sir, voice recognition is unavailable in this build. Text commands remain available." });
      return;
    }
    if (!window.confirm("Sir, allow Gladiator to use your microphone for this voice command?")) return;
    const recognition = new Recognition();
    recognition.lang = navigator.language || "en-US";
    recognition.interimResults = false;
    recognition.continuous = false;
    recognition.onresult = (event) => {
      let transcript = "";
      for (let index = 0; index < event.results.length; index += 1) {
        transcript += event.results[index][0].transcript;
      }
      void runCommand(transcript.trim());
    };
    recognition.onerror = (event) => {
      setStatus("READY");
      setNotice({ kind: "error", text: `Sir, the microphone returned: ${event.error}.` });
    };
    recognition.onend = () => {
      recognitionRef.current = null;
      if (status === "LISTENING") setStatus("READY");
    };
    recognitionRef.current = recognition;
    setStatus("LISTENING");
    setNotice(null);
    recognition.start();
  };

  const saveSettings = async () => {
    const config = await window.gladiator.setConfig({ city, ttsEndpoint, llmEndpoint });
    setNotice({ kind: "success", text: "Sir, your Gladiator settings are saved." });
    setCity(String(config.city ?? city));
  };

  const openMessenger = async () => {
    if (!messageDraft.trim()) {
      setNotice({ kind: "warning", text: "Sir, enter a message before opening the approved messenger." });
      return;
    }
    if (!window.confirm(`Sir, open ${messageService} with this draft? Nothing will be sent automatically.`)) return;
    const result = await window.gladiator.action({
      type: "message",
      service: messageService,
      recipient,
      text: messageDraft,
    });
    setNotice(result.ok
      ? { kind: "success", text: `Sir, ${messageService} opened with a draft. Review and send it yourself.` }
      : { kind: "error", text: result.error ?? "Sir, the messaging action failed." });
  };

  const openFirewall = async () => {
    if (!window.confirm("Sir, open Windows Security Firewall settings for your review? No firewall rule will be changed automatically.")) return;
    await window.gladiator.action({ type: "firewall" });
  };

  return (
    <main className="shell">
      {booting && (
        <div className="boot-screen" role="dialog" aria-label="Gladiator 6.0 startup">
          <div className="boot-mark" aria-hidden="true">G<span>6</span></div>
          <span className="eyebrow">GLADIATOR 6.0 · STARTING</span>
          <h1>Welcome back, <span>Sir.</span></h1>
          <div className="boot-prompt">
            <span>Fish Audio reference active</span>
            <small>“We asked over twenty different people, and they all said it was his.”</small>
          </div>
          <div className="boot-status">
            {["Voice profile", "Permission firewall", "System services", "Ready"].map((step, index) => (
              <span key={step} className={index <= bootStep ? "done" : ""}><i />{step}</span>
            ))}
          </div>
        </div>
      )}
      <header className="topbar">
        <button className="brand" onClick={() => setSettingsOpen(false)} aria-label="Gladiator home">
          <span className="brand-mark">G6</span>
          <span>GLADIATOR <b>6.0</b></span>
        </button>
        <div className="top-actions">
          <span className="secure"><i /> PERMISSION CONTROL</span>
          <button className="icon-button" onClick={() => setSettingsOpen((open) => !open)} aria-label="Open settings">⚙</button>
        </div>
      </header>

      {settingsOpen ? (
        <section className="settings">
          <div className="settings-head">
            <div><span className="eyebrow">SYSTEM CONTROL</span><h1>Sir&apos;s settings</h1></div>
            <button className="close-button" onClick={() => setSettingsOpen(false)}>CLOSE</button>
          </div>
          <div className="settings-grid">
            <section className="panel">
              <h2>Voice service</h2>
              <label>Local Fish Audio endpoint</label>
              <input value={ttsEndpoint} onChange={(event) => setTtsEndpoint(event.target.value)} />
              <p className="hint">Default: <code>http://127.0.0.1:8080/v1/tts</code>. No API key is required or stored.</p>
              <details className="voice-prompt">
                <summary>View supplied Fish Audio prompt</summary>
                <pre>{JSON.stringify({
                  text: "The quarterly report is due on Thursday, so please finish it by noon.",
                  references: [{
                    audio_path: "https://huggingface.co/datasets/zhaochenyang20/seed-tts-eval-mini/resolve/main/en/prompt-wavs/common_voice_en_10119832.wav",
                    text: "We asked over twenty different people, and they all said it was his.",
                  }],
                  previous_takes: ["The quarterly report is due on Wednesday, so please finish it by noon."],
                }, null, 2)}</pre>
              </details>
              <label>Optional local conversation endpoint</label>
              <input value={llmEndpoint} onChange={(event) => setLlmEndpoint(event.target.value)} placeholder="http://127.0.0.1:11434/v1" />
            </section>
            <section className="panel">
              <h2>Daily context</h2>
              <label>Home city for weather</label>
              <input value={city} onChange={(event) => setCity(event.target.value)} />
              <label>Daily spoken limit</label>
              <div className="limit-track"><span style={{ width: `${spokenSeconds / 3}%` }} /></div>
              <p className="hint">{Math.floor(remainingSeconds / 60)} minutes {remainingSeconds % 60} seconds remaining today.</p>
              <button className="primary" onClick={saveSettings}>SAVE SETTINGS</button>
            </section>
            <section className="panel wide">
              <h2>Approved message composer</h2>
              <div className="message-grid">
                <div><label>Service</label><select value={messageService} onChange={(event) => setMessageService(event.target.value)}>
                  <option>WhatsApp</option><option>Microsoft Teams</option><option>Telegram</option><option>Email</option>
                </select></div>
                <div><label>Recipient / address</label><input value={recipient} onChange={(event) => setRecipient(event.target.value)} placeholder="Optional" /></div>
                <div className="message-compose"><label>Draft</label><textarea value={messageDraft} onChange={(event) => setMessageDraft(event.target.value)} rows={4} /></div>
              </div>
              <button className="primary" onClick={openMessenger}>OPEN DRAFT — DO NOT AUTO-SEND</button>
            </section>
            <section className="panel wide">
              <h2>Windows safety</h2>
              <div className="safety-actions">
                <button onClick={() => void runCommand("Check laptop system health")}>CHECK LAPTOP HEALTH</button>
                <button onClick={openFirewall}>OPEN WINDOWS FIREWALL SETTINGS</button>
                <button onClick={() => void window.gladiator.action({ type: "checkUpdate" })}>CHECK GLADIATOR UPDATE</button>
              </div>
              <p className="hint">Health checks are read-only. Firewall rules, file changes, and message sending require a separate confirmation.</p>
            </section>
          </div>
        </section>
      ) : (
        <section className="workspace">
          <aside className="conversation">
            <div className="eyebrow"><i /> GLADIATOR NETWORK</div>
            <h1>At your<br /><span>service, Sir.</span></h1>
            <div className="status-row"><span className="status">{status}</span><span>{spokenSeconds / 60 | 0}:{String(spokenSeconds % 60).padStart(2, "0")} / 5:00</span></div>
            <div className="messages" aria-live="polite">
              {messages.map((message, index) => (
                <article key={index} className={message.role}>
                  <span>{message.role === "assistant" ? "G6" : "SIR"}</span>
                  <p>{message.text}</p>
                </article>
              ))}
            </div>
            <div className="composer">
              <textarea
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    void runCommand(draft);
                  }
                }}
                placeholder="Speak or type your order, Sir..."
                rows={3}
              />
              <div className="composer-actions">
                <button className="mic" onClick={startListening}>{status === "LISTENING" ? "● LISTENING" : "● VOICE"}</button>
                <button className="send" onClick={() => void runCommand(draft)} disabled={!draft.trim()}>SEND ORDER ↗</button>
              </div>
            </div>
            {notice && <div className={`notice ${notice.kind}`}>{notice.text}</div>}
          </aside>

          <section className="dashboard">
            <div className="dashboard-head">
              <div><span className="eyebrow">LIVE OPERATIONS</span><h2>COMMAND CENTRE</h2></div>
              <button className="refresh" onClick={() => void runCommand("Check laptop system health")}>↻ CHECK SYSTEM</button>
            </div>
            <div className="card-grid">
              <button className="card" onClick={() => void runCommand("Update the weather")}>
                <span>WEATHER</span><strong>{city}</strong><small>Fetch current conditions</small>
              </button>
              <button className="card" onClick={() => void runCommand("Show world headlines")}>
                <span>WORLD NEWS</span><strong>Latest</strong><small>Google News RSS</small>
              </button>
              <button className="card" onClick={() => setSettingsOpen(true)}>
                <span>MESSAGING</span><strong>Composer</strong><small>Draft without auto-send</small>
              </button>
              <button className="card" onClick={openFirewall}>
                <span>SECURITY</span><strong>Firewall</strong><small>Open Windows Security review</small>
              </button>
              <button className="card" onClick={() => setSettingsOpen(true)}>
                <span>DICTIONARY</span><strong>Vocabulary</strong><small>Say “define” or “what does”</small>
              </button>
              <button className="card" onClick={() => void window.gladiator.action({ type: "checkUpdate" })}>
                <span>UPDATES</span><strong>GitHub</strong><small>Check Gladiator releases</small>
              </button>
            </div>
            <div className="situation">
              <span className="eyebrow">VOICE PROFILE</span>
              <div className="voice-name">GLADIATOR REFERENCE 01</div>
              <p>Fish Audio reference voice supplied in the production prompt.</p>
              <button onClick={() => void speak("At your service, Sir. I am ready.")}>PREVIEW VOICE</button>
            </div>
          </section>
        </section>
      )}
      <footer><span>GLADIATOR 6.0</span><span>WINDOWS CONTROL · PRIVACY BY CONFIRMATION</span><span>LOCAL SESSION</span></footer>
    </main>
  );
}
