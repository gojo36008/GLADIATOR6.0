# Gladiator 6.0

Gladiator 6.0 is a permission-controlled Windows Electron voice assistant with voice, text, live information, and safe desktop actions.

## Run for development

Requires Node.js 20 or later.

```bash
npm install
npm run dev
```

In a second terminal on Windows:

```bash
npm run electron
```

Build a Windows installer:

```bash
npm run dist
```

## Voice

The supplied Fish Audio reference profile is used for every reply:

- Reference audio: `https://huggingface.co/datasets/zhaochenyang20/seed-tts-eval-mini/resolve/main/en/prompt-wavs/common_voice_en_10119832.wav`
- Reference text: `We asked over twenty different people, and they all said it was his.`
- Previous take: `The quarterly report is due on Wednesday, so please finish it by noon.`

Run a local Fish Audio-compatible HTTP TTS server at `http://127.0.0.1:8080/v1/tts`, or change the endpoint in Settings. The app does not store an API key. It sends text and the supplied reference fields to the local endpoint.

## Features

- Voice and text commands; every assistant response uses Fish Audio TTS when the local service is available.
- Calls the user **Sir**.
- Daily five-minute spoken-conversation limit.
- Open-Meteo daily weather for a configurable city.
- World headlines through Google News RSS.
- English dictionary definitions through the Dictionary API.
- Read-only Windows health checks and Windows Security review.
- Microsoft Teams, WhatsApp, Telegram, and Email draft actions.
- Google web search and website opening.
- Optional OpenAI-compatible local conversation endpoint.
- Explicit confirmation dialogs for messaging and sensitive actions.

## Security boundaries

Gladiator 6.0 never silently sends messages, modifies firewall rules, deletes files, installs software, or changes Windows settings. Messages open in the selected app as drafts for the user to review. Health checks are read-only. Auto-updates refer the user to signed releases rather than executing an unverified self-update. System access should be granted only after the user understands the action.
