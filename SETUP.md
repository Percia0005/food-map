# 🍽 Food Map — Complete Setup Guide

## What you're deploying
- A **web app** (your personal food map)
- A **Telegram bot** (send a reel → it auto-saves)
- Hosted **free** on Render.com

---

## Step 1 — Get your API keys (5 min)

### Anthropic API Key (for AI enrichment)
1. Go to https://console.anthropic.com
2. Click **API Keys** → **Create Key**
3. Copy it — save as `ANTHROPIC_API_KEY`

### Telegram Bot Token
1. Open Telegram → search **@BotFather**
2. Send: `/newbot`
3. Give it a name e.g. "My Food Map"
4. Give it a username e.g. "myfoodmap_bot"
5. Copy the token — save as `TELEGRAM_BOT_TOKEN`

---

## Step 2 — Deploy to Render (free hosting)

1. Go to https://render.com → Sign up free
2. Click **New** → **Web Service**
3. Connect your GitHub account
4. Upload this project to a new GitHub repo (or use the Render direct upload option)
5. Set these settings:
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Plan:** Free

6. Add Environment Variables:
   - `ANTHROPIC_API_KEY` = your key from Step 1
   - `TELEGRAM_BOT_TOKEN` = your bot token from Step 1

7. Click **Deploy** — wait ~2 min
8. Copy your app URL e.g. `https://food-map-xyz.onrender.com`

---

## Step 3 — Connect Telegram bot to your app

Run this URL in your browser (replace with your values):

```
https://api.telegram.org/bot<YOUR_BOT_TOKEN>/setWebhook?url=https://<YOUR_RENDER_URL>/telegram-webhook
```

Example:
```
https://api.telegram.org/bot123456:ABC-xyz/setWebhook?url=https://food-map-xyz.onrender.com/telegram-webhook
```

You should see: `{"ok":true,"result":true}`  ✅

---

## Step 4 — Use it!

### Web App
- Open `https://your-render-url.onrender.com` in your browser
- Bookmark it on your phone home screen
- Add reels via the + Add Reel tab

### Telegram Bot
Send your bot a message in this format:
```
Ichiran Ramen, Tokyo
https://www.instagram.com/reel/ABC123/
```

The bot will:
1. Confirm it saved ✅
2. Search Google Maps automatically 🤖
3. Send you back the rating, must-try dishes, vibe & tips
4. It appears in your web app instantly

### Bot Commands
- `/start` — show help
- `/list` — show your last 10 saved spots

---

## How the full flow works

```
You see a food reel on Instagram
        ↓
Tap Share → Copy Link
        ↓
Open Telegram → send your bot:
"Restaurant Name, City
https://instagram.com/reel/..."
        ↓
Bot saves it instantly ✅
        ↓
AI fetches Google Maps details 🤖
        ↓
Bot sends you: rating, dishes, vibe, tip
        ↓
Appears in your web app under the city
        ↓
When you travel → open app → filter by city → see all spots!
```

---

## Cost
| Service | Cost |
|---|---|
| Render (hosting) | Free |
| Telegram bot | Free |
| Anthropic API | ~$0.01 per spot saved |

The AI enrichment per spot costs about 1 cent. Saving 100 spots = ~$1.
