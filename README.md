# StellarWave Voice Concierge

This folder contains a polished end-to-end voice concierge for the StellarWave ecommerce support team. Run the browser widget on its own for rapid demos, or pair it with the local Node.js API for LLM-powered responses that call into mock CRM, order, and ticketing tools.

## Channel & tools
- **Channel:** Embedded web voice widget on checkout and order tracking pages.
- **Connected tools:**
  - `lookup_customer(email)` - reads CRM profiles from `data/customers.json`
  - `get_order_status(order_id)` - returns shipping details from `data/orders.json`
  - `create_support_ticket(...)` - appends follow-up records to `data/tickets.json`

## Quick start
1. Install dependencies and start the optional API:
   ```bash
   npm init -y
   npm install express cors dotenv openai
   copy .env.example .env
   # add your OpenAI key to .env
   node server.js
   ```
2. Open `index.html` in Chrome (File -> Open File) and click **Start Listening** to validate microphone and speakers.
3. Toggle **Use Local API** in the UI once the Node server is running. Aurora will call the OpenAI model and automatically use the CRM, order, and ticket tools when helpful.

## What feels professional now
- Concierge command center: polished voice controls, quick actions, and a live status pill keep the experience demo ready.
- Assistant Strategy workspace: the system prompt and guided responses persist locally so you can iterate without touching code.
- Operations snapshot: shipping, returns, membership, and escalation guardrails stay visible for agents and stakeholders.
- Harmonised fallback: the browser widget and Node API share the same rule-based safety net, so answers stay consistent even without the LLM.

## Customisation tips
- Use the **Assistant Strategy** panel to adjust the system prompt or guided responses. The JSON schema matches the Node fallback so edits behave the same online and offline.
- Tailor the mock CRM/order data in `data/` to reflect your catalogue and common support intents.
- Trigger the refreshed quick actions to model real shopper scenarios (shipping updates, returns, membership, escalations) in seconds.
- Export transcripts after each run-through for QA or training notes with the **Export Transcript** button.

## Deployment
You can ship the experience as a static widget, a hosted Node API, or both:

1. **Front-end (static hosting)**
   - Build: the UI is a single `index.html`, so no bundling is required.
   - Hosts: Netlify, Vercel, GitHub Pages, or Azure Static Web Apps all work—just drag-and-drop or point the repo at the provider.
   - HTTPS + microphone: ensure the domain uses HTTPS so browsers allow microphone access.
   - Environment: none required; all config persists in the user's browser.

2. **Node API (optional)**
   - Hosts: Render, Railway, Fly.io, or an Azure/AWS container instance.
   - Environment variables: set `OPENAI_API_KEY` and (optionally) `OPENAI_MODEL`. Keep `data/` files with the deploy if you want the mock CRM/order data available.
   - Start command: `node server.js` (the service listens on `process.env.PORT`).
   - CORS: already enabled for the widget; expose the server URL over HTTPS so the browser can reach it.

3. **Local demos**
   - Keep running `node server.js` during workshops, and toggle **Route through local API** inside the widget.
   - Ship the front-end from any laptop or internal web server; config changes remain in the browser so each rep can tune their own experience.

## Troubleshooting
- Chrome is required for `webkitSpeechRecognition`; other browsers may only support the text composer.
- If the LLM API key is missing, the UI posts a status banner and the fallback knowledge base remains active.
- Support tickets accumulate in `data/tickets.json`; clear the file between demos if you want a fresh slate.

  ## deployed link
  https://aurora-voice-concierge.netlify.app/

