# Kal Kar Denge 😅

**Your voice agent against procrastination.** Built for the Sarvam Year-End Hackathon. Track: *Resolution: Stop Procrastinating*.

You say what's on your mind, the way you'd say it to a friend:

> "Kal tak bijli ka bill bharna hai, mummy ko call karna hai aur Friday tak project report submit karni hai"

Kal Kar Denge then:

1. **Transcribes** your voice note in Hinglish or any of 10 Indian languages, using **Sarvam Saaras**.
2. **Plans** with **Sarvam 105B**. It pulls out every task, splits each one into tiny steps (the first step always takes under 2 minutes), works out deadlines like *kal*, *parso* and *shaam ko*, and picks the best time to remind you.
3. **Nudges you by voice** in your language, using **Sarvam Bulbul**. The nudges sound like a caring but sarcastic elder sibling.
4. **Tracks how often you procrastinate.** Hit "😅 Kal kar denge" to snooze a task until tomorrow, and the app counts it.

## Sarvam AI products used

| Product | What it does in the app |
|---|---|
| **Saaras** (`saaras:v4`) | Speech-to-text for the voice brain-dump, with language auto-detection |
| **Sarvam 105B** (`sarvam-105b`) | The agent's brain: pulls out tasks, breaks them into steps and schedules them, using structured JSON output |
| **Bulbul** (`bulbul:v3`) | Voice replies and reminders in the language you picked |

## Languages

Hinglish (Roman script), Hindi, English, Gujarati, Marathi, Bengali, Tamil, Telugu, Kannada, Malayalam, Punjabi and Odia. Each one works the whole way through: voice in, plan and steps, voice out.

## Run it locally

You need **Node.js 20+** and a **Sarvam API key**. Get one from the [Sarvam dashboard](https://dashboard.sarvam.ai).

```bash
git clone https://github.com/maitreemistry/kal-kar-denge.git
cd kal-kar-denge
npm install
cp .env.example .env.local     # on Windows: copy .env.example .env.local
# open .env.local and paste your key:  SARVAM_API_KEY=sk_...
npm run dev
```

Open <http://localhost:3000>, allow microphone access, tap 🎙️ and start talking. Allow notifications too, so reminders still reach you when the tab is in the background.

## Deploy to Vercel

1. Import the repo on [vercel.com/new](https://vercel.com/new).
2. Add the environment variable `SARVAM_API_KEY`.
3. Deploy.

## How it works

```
🎙️ Browser mic (MediaRecorder, max 30s)
   │  audio/webm
   ▼
/api/transcribe ──► Sarvam Saaras (speech-to-text)
   │  transcript
   ▼
/api/plan ──────► Sarvam 105B (JSON schema output: tasks, steps, due_at, remind_at, nudge)
   │  tasks
   ▼
Browser (tasks saved in localStorage, reminder scheduler, notifications)
   │  nudge text
   ▼
/api/speak ─────► Sarvam Bulbul (text-to-speech) ──► 🔊
```

- **The API key stays on the server.** The browser only talks to this app's own `/api/*` routes, never to Sarvam directly.
- **The public demo has safeguards.** Each visitor is rate-limited, input length is capped, and voice clips are cached so a repeated line costs nothing.
- **No login is needed.** Tasks are stored in your browser, so anyone can try the app right away.

## Tech

Next.js 16 (App Router), React 19, Tailwind CSS 4, TypeScript.

## Roadmap

- [ ] Sarvam Translate / Mayura: show any task in another language, and transliterate Hinglish for more natural speech
- [ ] Sarvam Prism: score each task's urgency and importance with a probability and sort tasks into an Eisenhower matrix
- [ ] Document AI: photograph a bill, notice or handwritten to-do list and turn it into tasks
- [ ] Dictate: a long "morning rant" mode for brain-dumps longer than 30 seconds
- [ ] Token Factory: nudges that get more savage the more you snooze
