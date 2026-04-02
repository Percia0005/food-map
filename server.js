const express = require("express");
const fs = require("fs");
const path = require("path");
const https = require("https");

const app = express();
app.use(express.json());
app.use(express.static("public"));

const DATA_FILE = path.join(__dirname, "data", "reels.json");

// ── Helpers ──────────────────────────────────────────────────────────────────

function loadReels() {
  try {
    if (fs.existsSync(DATA_FILE)) return JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
  } catch {}
  return [];
}

function saveReels(reels) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(reels, null, 2));
}

function httpsPost(hostname, path, data, apiKey) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify(data);
    const req = https.request({
      hostname, path, method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Content-Length": Buffer.byteLength(body),
        ...(apiKey ? {
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
          "anthropic-beta": "tools-2024-04-04"
        } : {})
      }
    }, res => {
      let d = "";
      res.on("data", c => d += c);
      res.on("end", () => {
        try { resolve(JSON.parse(d)); } catch { resolve(d); }
      });
    });
    req.on("error", reject);
    req.write(body);
    req.end();
  });
}

async function aiEnrich(restaurant, city) {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return {};

  try {
    const data = await httpsPost("api.anthropic.com", "/v1/messages", {
      model: "claude-sonnet-4-20250514",
      max_tokens: 800,
      tools: [{ type: "web_search_20250305", name: "web_search" }],
      messages: [{
        role: "user",
        content: `Search Google Maps for "${restaurant}" in ${city}. Return ONLY valid JSON no markdown:
{
  "cuisine": "Ramen",
  "gmRating": "4.5",
  "gmReviews": "2300",
  "mustTry": ["dish1","dish2","dish3"],
  "bestTime": "Weekday lunch",
  "vibe": "One sentence atmosphere.",
  "tip": "Useful reviewer tip.",
  "priceRange": "$$"
}`
      }]
    }, apiKey);

    const text = (data.content || []).filter(b => b.type === "text").map(b => b.text).join("");
    const clean = text.replace(/```json|```/g, "").trim();
    return JSON.parse(clean);
  } catch (e) {
    console.error("AI enrich error:", e.message);
    return {};
  }
}

function telegramSend(chatId, text) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return;
  const body = JSON.stringify({ chat_id: chatId, text, parse_mode: "HTML" });
  const req = https.request({
    hostname: "api.telegram.org",
    path: `/bot${token}/sendMessage`,
    method: "POST",
    headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) }
  }, res => { res.resume(); });
  req.on("error", () => {});
  req.write(body);
  req.end();
}

// ── REST API ─────────────────────────────────────────────────────────────────

app.get("/api/reels", (req, res) => {
  res.json(loadReels());
});

app.post("/api/reels", async (req, res) => {
  const { restaurant, city, link } = req.body;
  if (!restaurant || !city || !link) return res.status(400).json({ error: "Missing fields" });

  const reels = loadReels();
  const newReel = {
    id: Date.now().toString(),
    restaurant, city, link,
    savedAt: new Date().toISOString(),
    myRating: 0,
    source: "web"
  };
  reels.unshift(newReel);
  saveReels(reels);

  // Respond immediately
  res.json(newReel);

  // Enrich in background
  const ai = await aiEnrich(restaurant, city);
  if (Object.keys(ai).length > 0) {
    const updated = loadReels();
    const idx = updated.findIndex(r => r.id === newReel.id);
    if (idx !== -1) {
      updated[idx] = { ...updated[idx], ...ai };
      saveReels(updated);
    }
  }
});

app.patch("/api/reels/:id", (req, res) => {
  const reels = loadReels();
  const idx = reels.findIndex(r => r.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: "Not found" });
  reels[idx] = { ...reels[idx], ...req.body };
  saveReels(reels);
  res.json(reels[idx]);
});

app.delete("/api/reels/:id", (req, res) => {
  const reels = loadReels().filter(r => r.id !== req.params.id);
  saveReels(reels);
  res.json({ ok: true });
});

// ── Telegram Webhook ──────────────────────────────────────────────────────────

app.post("/telegram-webhook", async (req, res) => {
  res.sendStatus(200); // Always ack fast

  const msg = req.body?.message;
  if (!msg?.text) return;

  const chatId = msg.chat.id;
  const text = msg.text.trim();

  // Commands
  if (text === "/start") {
    return telegramSend(chatId,
      `🍽 <b>Food Map Bot</b>\n\nSend me a spot in this format:\n\n<code>Restaurant Name, City\nhttps://instagram.com/reel/...</code>\n\nI'll save it and fetch ratings automatically!`
    );
  }

  if (text === "/list") {
    const reels = loadReels().slice(0, 10);
    if (reels.length === 0) return telegramSend(chatId, "No spots saved yet!");
    const list = reels.map(r => `• <b>${r.restaurant}</b> — ${r.city}${r.gmRating ? ` ⭐${r.gmRating}` : ""}`).join("\n");
    return telegramSend(chatId, `<b>Your latest spots:</b>\n\n${list}`);
  }

  // Parse format: "Restaurant Name, City\nhttps://..."
  const lines = text.split("\n").map(l => l.trim()).filter(Boolean);
  const linkLine = lines.find(l => l.includes("instagram.com"));
  const infoLine = lines.find(l => !l.includes("instagram.com") && !l.startsWith("/"));

  if (!infoLine || !linkLine) {
    return telegramSend(chatId,
      `Send in this format:\n\n<code>Restaurant Name, City\nhttps://instagram.com/reel/...</code>\n\nOr type /list to see your spots.`
    );
  }

  const parts = infoLine.split(",").map(s => s.trim());
  const restaurant = parts[0];
  const city = parts.slice(1).join(",").trim() || "Unknown";

  if (!restaurant) {
    return telegramSend(chatId, "Couldn't parse the restaurant name. Try: <code>Ichiran Ramen, Tokyo\nhttps://instagram.com/reel/...</code>");
  }

  telegramSend(chatId, `✅ Saving <b>${restaurant}</b> in ${city}...\nFetching Google Maps details in background! 🤖`);

  const reels = loadReels();
  const newReel = {
    id: Date.now().toString(),
    restaurant, city,
    link: linkLine,
    savedAt: new Date().toISOString(),
    myRating: 0,
    source: "telegram"
  };
  reels.unshift(newReel);
  saveReels(reels);

  // Enrich in background
  const ai = await aiEnrich(restaurant, city);
  if (Object.keys(ai).length > 0) {
    const updated = loadReels();
    const idx = updated.findIndex(r => r.id === newReel.id);
    if (idx !== -1) {
      updated[idx] = { ...updated[idx], ...ai };
      saveReels(updated);
      const details = [
        ai.cuisine ? `🍴 ${ai.cuisine}` : null,
        ai.gmRating ? `⭐ ${ai.gmRating}/5 (${ai.gmReviews} reviews)` : null,
        ai.priceRange ? `💰 ${ai.priceRange}` : null,
        ai.mustTry?.length ? `🍽 Must try: ${ai.mustTry.join(", ")}` : null,
        ai.vibe ? `✨ ${ai.vibe}` : null,
        ai.tip ? `💬 Tip: ${ai.tip}` : null,
      ].filter(Boolean).join("\n");
      telegramSend(chatId, `<b>${restaurant}</b> details loaded!\n\n${details}`);
    }
  } else {
    telegramSend(chatId, `Saved! Couldn't fetch extra details for <b>${restaurant}</b> this time.`);
  }
});

// ── Start ─────────────────────────────────────────────────────────────────────

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`🍽 Food Map running on port ${PORT}`));
