// voice.js — Telugu Voice Assistant & Bilingual Auto-Translator for Shop Debt Ledger

const GEMINI_KEY_STORAGE = "sdl_gemini_key";
let mediaRecorder = null;
let audioChunks = [];
let isRecording = false;

window.getGeminiKey = function() {
  try {
    return localStorage.getItem(GEMINI_KEY_STORAGE) || "";
  } catch (e) {
    return "";
  }
};

window.setGeminiKey = function(key) {
  try {
    if (key && key.trim()) localStorage.setItem(GEMINI_KEY_STORAGE, key.trim());
    else localStorage.removeItem(GEMINI_KEY_STORAGE);
  } catch (e) {}
};

window.disp = function(obj, field = "name") {
  if (!obj) return "";
  const isTe = state.settings.lang === "te";
  if (isTe) return obj[field + "_te"] || obj[field] || obj[field + "_en"] || "";
  return obj[field + "_en"] || obj[field] || obj[field + "_te"] || "";
};

window.bilingualize = async function(text) {
  if (!text || !text.trim()) return { en: "", te: "" };
  const key = window.getGeminiKey();
  if (!key) return { en: text.trim(), te: text.trim() };

  try {
    const prompt = `Transliterate/translate this Indian shop ledger text (name, village, or grocery items) into BOTH English and Telugu script. Keep numbers unchanged.
Text: "${text.trim()}"
Return ONLY raw JSON: {"en": "...", "te": "..."}`;

    const res = await fetch(
      `https://googleapis.com{key}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] })
      }
    );
    const data = await res.json();
    const raw = data.candidates[0].content.parts[0].text.replace(/```json|```/g, "").trim();
    const parsed = JSON.parse(raw);
    return { en: parsed.en || text.trim(), te: parsed.te || text.trim() };
  } catch (e) {
    return { en: text.trim(), te: text.trim() };
  }
};

window.translateAllExistingData = async function() {
  const key = window.getGeminiKey();
  if (!key) return skyBanner("Please save your Gemini API Key in Settings first.");
  skyBanner(state.settings.lang === "te" ? "⏳ పాత పేర్లను తెలుగు/ఇంగ్లీషులోకి మారుస్తోంది..." : "⏳ Translating existing names to Telugu & English...");

  for (const f of state.families) {
    if (!f.name_te || !f.name_en) { const b = await window.bilingualize(f.name); f.name_en = b.en; f.name_te = b.te; }
    if (!f.village_te || !f.village_en) { const b = await window.bilingualize(f.village); f.village_en = b.en; f.village_te = b.te; }
  }
  for (const m of state.members) {
    if (!m.name_te || !m.name_en) { const b = await window.bilingualize(m.name); m.name_en = b.en; m.name_te = b.te; }
  }
  for (const r of state.rates) {
    if (!r.name_te || !r.name_en) { const b = await window.bilingualize(r.name); r.name_en = b.en; r.name_te = b.te; }
  }
  for (const o of state.oos) {
    if (!o.name_te || !o.name_en) { const b = await window.bilingualize(o.name); o.name_en = b.en; o.name_te = b.te; }
  }
  for (const tx of state.txs) {
    if (tx.note && (!tx.note_te || !tx.note_en)) { const b = await window.bilingualize(tx.note); tx.note_en = b.en; tx.note_te = b.te; }
  }

  await saveDrive();
  render();
  skyBanner(state.settings.lang === "te" ? "✅ అన్ని పాత పేర్లు రెండు భాషల్లోకి మార్చబడ్డాయి!" : "✅ All existing names & notes translated!");
};

function initFloatingAssistant() {
  if (document.getElementById("globalVoiceBtn")) return;
  const btn = document.createElement("button");
  btn.id = "globalVoiceBtn";
  btn.innerHTML = "🎙️";
  btn.title = "Telugu Voice Assistant";
  btn.style.cssText = "position:fixed;bottom:74px;right:16px;z-index:42;width:56px;height:56px;border-radius:50%;border:none;background:#ef4444;color:#fff;font-size:1.5rem;box-shadow:0 4px 14px rgba(0,0,0,.4);cursor:pointer;";
  btn.onclick = toggleGlobalVoice;
  document.body.appendChild(btn);
}

async function toggleGlobalVoice() {
  const key = window.getGeminiKey();
  if (!key) {
    return skyBanner(state.settings.lang === "te"
      ? "సెట్టింగ్స్‌లో Gemini API Key నమోదు చేయండి."
      : "Add your free Gemini API Key in Settings to enable Telugu voice.");
  }

  const btn = document.getElementById("globalVoiceBtn");
  if (isRecording && mediaRecorder) {
    mediaRecorder.stop();
    isRecording = false;
    btn.classList.remove("listening");
    btn.innerHTML = "⏳";
    return;
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const mimeType = MediaRecorder.isTypeSupported("audio/webm") ? "audio/webm" : "audio/mp4";
    mediaRecorder = new MediaRecorder(stream, { mimeType });
    audioChunks = [];

    mediaRecorder.ondataavailable = e => { if (e.data.size > 0) audioChunks.push(e.data); };
    mediaRecorder.onstop = async () => {
      stream.getTracks().forEach(t => t.stop());
      const blob = new Blob(audioChunks, { type: mimeType });
      await processVoiceAudio(blob, mimeType);
      btn.innerHTML = "🎙️";
    };

    mediaRecorder.start();
    isRecording = true;
    btn.classList.add("listening");
    btn.innerHTML = "⏹️";
    skyBanner(state.settings.lang === "te" ? "🎙️ మాట్లాడండి... పూర్తయ్యాక మళ్ళీ నొక్కండి" : "🎙️ Speak in Telugu... Tap stop when done");
  } catch (e) {
    skyBanner("Microphone permission denied: " + e.message);
  }
}

async function processVoiceAudio(blob, mimeType) {
  const reader = new FileReader();
  reader.readAsDataURL(blob);
  reader.onloadend = async () => {
    try {
      const base64Audio = reader.result.split(",")[1];
      const memberCatalog = state.members.map(m => {
        const f = state.families.find(x => x.id === m.famId) || {};
        return `ID:${m.id} | EN:${m.name_en || m.name} | TE:${m.name_te || m.name} | Village:${f.village_te || f.village || ""}`;
      }).join("\n");

      const prompt = `You are a Telugu voice assistant for a shop debt ledger app used by an elderly Telugu-speaking shopkeeper.
Listen to the Telugu audio command. Match the spoken person to this member list if applicable:
${memberCatalog}

Understand intents like:
- Checking someone's debt / balance / history ("రాజు బాకీ ఎంత", "వెంకట్ వివరాలు చూపించు", "రవి ఎంత కట్టాడు") -> action: "view_member"
- Adding payment ("రాజు 500 కట్టాడు") -> action: "add_payment"
- Adding debt/items ("రాజు బియ్యం 200 అప్పు") -> action: "add_debt"
- Opening screens ("బాకీలు చూపించు", "ధరలు", "స్టాక్ లేదు", "చరిత్ర", "హోమ్") -> action: "navigate"

Return ONLY a raw JSON object:
{
  "action": "view_member" | "add_payment" | "add_debt" | "navigate" | "unknown",
  "memberId": "matched ID or null",
  "screen": "home" | "debt" | "everyone" | "rates" | "oos" | "history" | null,
  "amount": number or 0,
  "items_te": "extracted items/note in Telugu if any",
  "items_en": "extracted items/note in English if any",
  "reply_te": "Clear, respectful spoken answer in Telugu"
}`;

      const res = await fetch(
        `https://googleapis.com{window.getGeminiKey()}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{
              parts: [
                { text: prompt },
                { inline_data: { mime_type: mimeType, data: base64Audio } }
              ]
            }]
          })
        }
      );

      const data = await res.json();
      const raw = data.candidates[0].content.parts[0].text.replace(/```json|```/g, "").trim();
      const cmd = JSON.parse(raw);
      await executeVoiceCmd(cmd);
    } catch (err) {
      speakTeluguReply("క్షమించండి, మళ్ళీ స్పష్టంగా చెప్పండి.");
    }
  };
}

async function executeVoiceCmd(cmd) {
  if (cmd.action === "navigate" && cmd.screen) {
    navigate(cmd.screen);
    speakTeluguReply(cmd.reply_te);
    return;
  }

  if (!cmd.memberId) {
    speakTeluguReply(cmd.reply_te || "ఆ పేరు జాబితాలో దొరకలేదు. మళ్ళీ చెప్పండి.");
    return;
  }

  const mem = state.members.find(m => m.id === cmd.memberId);
  if (!mem) return;

  if (cmd.action === "view_member") {
    navigate("mem", mem.id);
    const totalDebt = state.txs.filter(x => x.memId === mem.id && x.type === "debt").reduce((s, x) => s + +x.amt, 0);
    const totalPaid = state.txs.filter(x => x.memId === mem.id && x.type === "pay").reduce((s, x) => s + +x.amt, 0);
    const rem = totalDebt - totalPaid;
    const mName = mem.name_te || mem.name;
    const summary = `${mName} మొత్తం అప్పు ${totalDebt} రూపాయలు. కట్టింది ${totalPaid} రూపాయలు. ఇంకా ${rem} రూపాయలు బాకీ ఉంది.`;
    speakTeluguReply(summary);
  } else if (cmd.action === "add_payment" && cmd.amount > 0) {
    if (!requireDrive()) return;
    state.txs.push({
      id: "t_" + Date.now(), memId: mem.id, type: "pay", amt: cmd.amount,
      note: cmd.items_te || "నగదు చెల్లింపు", note_te: cmd.items_te || "నగదు చెల్లింపు", note_en: cmd.items_en || "Cash payment",
      photo: "", driveId: "", ts: new Date().toISOString()
    });
    await saveDrive();
    navigate("mem", mem.id);
    speakTeluguReply(cmd.reply_te);
  } else if (cmd.action === "add_debt" && cmd.amount > 0) {
    if (!requireDrive()) return;
    state.txs.push({
      id: "t_" + Date.now(), memId: mem.id, type: "debt", amt: cmd.amount,
      note: cmd.items_te || "", note_te: cmd.items_te || "", note_en: cmd.items_en || "",
      photo: "", driveId: "", ts: new Date().toISOString()
    });
    await saveDrive();
    navigate("mem", mem.id);
    speakTeluguReply(cmd.reply_te);
  }
}

function speakTeluguReply(text) {
  if (!text) return;
  skyBanner("🔊 " + text);
  if ("speechSynthesis" in window) {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "te-IN";
    u.rate = 0.9;
    window.speechSynthesis.speak(u);
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initFloatingAssistant);
} else {
  initFloatingAssistant();
}
