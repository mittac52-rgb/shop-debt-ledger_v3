// voice.js — Adaptive Telugu Voice & Bilingual Auto-Translator (Android & iPhone)

let activeRec = null;
let activeBtn = null;

window.disp = function(obj, field = "name") {
  if (!obj) return "";
  const isTe = state.settings.lang === "te";
  if (isTe) return obj[field + "_te"] || obj[field] || obj[field + "_en"] || "";
  return obj[field + "_en"] || obj[field] || obj[field + "_te"] || "";
};

window.bilingualize = async function(text) {
  const clean = (text || "").trim();
  if (!clean) return { en: "", te: "" };

  const hasTelugu = /[\u0C00-\u0C7F]/.test(clean);
  const sl = hasTelugu ? "te" : "en";
  const tl = hasTelugu ? "en" : "te";

  try {
    const url = `https://googleapis.com{sl}&tl=${tl}&dt=t&q=${encodeURIComponent(clean)}`;
    const res = await fetch(url);
    const data = await res.json();
    const translated = (data[0] || []).map(part => part[0]).join("").trim() || clean;
    return hasTelugu ? { en: translated, te: clean } : { en: clean, te: translated };
  } catch (e) {
    return { en: clean, te: clean };
  }
};

window.normalizeTeluguNumbers = function(text) {
  let out = " " + text + " ";
  const replacements = [
    [/తొమ్మిది వందల|తొమ్మిది వందలు/g, "900"],
    [/ఎనిమిది వందల|ఎనిమిది వందలు/g, "800"],
    [/ఏడు వందల|ఏడు వందలు/g, "700"],
    [/ఆరు వందల|ఆరు వందలు/g, "600"],
    [/ఐదు వందల|ఐదు వందలు/g, "500"],
    [/నాలుగు వందల|నాలుగు వందలు/g, "400"],
    [/మూడు వందల|మూడు వందలు/g, "300"],
    [/రెండు వందల|రెండు వందలు/g, "200"],
    [/వెయ్యి|ఒక వెయ్యి/g, "1000"],
    [/వంద|నూరు/g, "100"],
    [/తొంభై/g, "90"], [/ఎనభై/g, "80"], [/డెబ్భై/g, "70"], [/అరవై/g, "60"],
    [/యాభై/g, "50"], [/నలభై/g, "40"], [/ముప్పై/g, "30"], [/ఇరవై/g, "20"],
    [/పదిహేను/g, "15"], [/పది/g, "10"], [/ఐదు/g, "5"]
  ];
  for (const [regex, num] of replacements) {
    out = out.replace(regex, " " + num + " ");
  }
  return out.replace(/\s+/g, " ").trim();
};

function similarityScore(a, b) {
  a = (a || "").toLowerCase().trim();
  b = (b || "").toLowerCase().trim();
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.includes(b) || b.includes(a)) return 0.88;

  const matrix = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 0; j <= b.length; j++) matrix[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      matrix[i][j] = Math.min(
        matrix[i - 1][j] + 1,
        matrix[i][j - 1] + 1,
        matrix[i - 1][j - 1] + cost
      );
    }
  }
  return 1 - matrix[a.length][b.length] / Math.max(a.length, b.length);
}

window.findBestMemberMatch = async function(spoken) {
  const b = await window.bilingualize(spoken);
  const candidates = [spoken, b.en, b.te].filter(Boolean);
  let bestMem = null;
  let bestScore = 0;

  for (const m of state.members) {
    const names = [m.name, m.name_en, m.name_te, ...(m.voiceAliases || [])].filter(Boolean);
    for (const c of candidates) {
      for (const n of names) {
        const sc = similarityScore(c, n);
        if (sc > bestScore) {
          bestScore = sc;
          bestMem = m;
        }
      }
    }
  }
  return bestScore >= 0.65 ? bestMem : null;
};
window.translateAllExistingData = async function() {
  skyBanner(state.settings.lang === "te" ? "⏳ పాత పేర్లను తెలుగు/ఇంగ్లీషులోకి మారుస్తోంది..." : "⏳ Translating existing names to Telugu & English...");

  for (const f of state.families) {
    if (!f.name_te || !f.name_en || f.name_te === f.name_en) { const b = await window.bilingualize(f.name); f.name_en = b.en; f.name_te = b.te; }
    if (!f.village_te || !f.village_en || f.village_te === f.village_en) { const b = await window.bilingualize(f.village); f.village_en = b.en; f.village_te = b.te; }
  }
  for (const m of state.members) {
    if (!m.name_te || !m.name_en || m.name_te === m.name_en) { const b = await window.bilingualize(m.name); m.name_en = b.en; m.name_te = b.te; }
  }
  for (const r of state.rates) {
    if (!r.name_te || !r.name_en || r.name_te === r.name_en) { const b = await window.bilingualize(r.name); r.name_en = b.en; r.name_te = b.te; }
  }
  for (const o of state.oos) {
    if (!o.name_te || !o.name_en || o.name_te === o.name_en) { const b = await window.bilingualize(o.name); o.name_en = b.en; o.name_te = b.te; }
  }
  for (const tx of state.txs) {
    if (tx.note && (!tx.note_te || !tx.note_en || tx.note_te === tx.note_en)) { const b = await window.bilingualize(tx.note); tx.note_en = b.en; tx.note_te = b.te; }
  }

  await saveDrive();
  render();
  skyBanner(state.settings.lang === "te" ? "✅ అన్ని పాత పేర్లు రెండు భాషల్లోకి మార్చబడ్డాయి!" : "✅ All existing names & notes translated!");
};

window.listenSpeech = async function(btn, onTextReady) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return skyBanner("Speech recognition not supported on this browser.");

  // 1. Stop any active spoken reply so the speaker releases the audio hardware
  if ("speechSynthesis" in window) {
    try { window.speechSynthesis.cancel(); } catch (e) {}
  }

  // 2. Cleanly close any existing recognition session
  if (activeRec) {
    const old = activeRec;
    activeRec = null;
    old.onresult = old.onerror = old.onend = old.onspeechstart = old.onaudiostart = null;
    if (activeBtn) activeBtn.classList.remove("listening");
    const wasSame = activeBtn === btn;
    activeBtn = null;
    try { old.abort(); } catch (e) {}
    if (typeof hideSkyBanner === "function") hideSkyBanner();
    if (wasSame) return;
  }

  if (btn) btn.classList.add("listening");
  skyBanner(state.settings.lang === "te" ? "🎙️ మైక్ సిద్ధమవుతోంది..." : "🎙️ Opening mic...");

  // 3. Force Android/iOS hardware audio route back to Microphone before SpeechRecognition starts
  try {
    const micTest = await navigator.mediaDevices.getUserMedia({ audio: true });
    micTest.getTracks().forEach(track => track.stop());
  } catch (e) {
    if (btn) btn.classList.remove("listening");
    return skyBanner("Microphone permission denied.");
  }

  const startWithLang = (langCode, isFallback) => {
    const rec = new SR();
    activeRec = rec;
    activeBtn = btn;

    rec.lang = langCode;
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;

    let heardSomething = false;
    let handled = false;
    let retriedFallback = false;

    const releaseMic = () => {
      clearTimeout(silenceTimer);
      rec.onresult = rec.onerror = rec.onend = rec.onspeechstart = rec.onaudiostart = null;
      if (btn) btn.classList.remove("listening");
      if (activeRec === rec) {
        activeRec = null;
        activeBtn = null;
      }
      try { rec.stop(); } catch (e) {}
    };

    const silenceTimer = setTimeout(() => {
      if (!heardSomething && !handled && activeRec === rec) {
        releaseMic();
        skyBanner(state.settings.lang === "te" ? "⏱️ శబ్దం వినిపించలేదు — మైక్ ఆఫ్ చేయబడింది." : "⏱️ No speech detected — mic turned off.");
      }
    }, 6500);

    if (btn) btn.classList.add("listening");
    skyBanner(state.settings.lang === "te" ? "🎙️ మాట్లాడండి..." : "🎙️ Listening...");

    rec.onspeechstart = () => {
      heardSomething = true;
      clearTimeout(silenceTimer);
    };

    rec.onresult = async (e) => {
      heardSomething = true;
      clearTimeout(silenceTimer);
      let interim = "";
      let finalStr = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) finalStr += e.results[i][0].transcript;
        else interim += e.results[i][0].transcript;
      }

      const preview = (finalStr || interim).trim();
      if (preview) skyBanner("🎙️ " + preview);

      if (finalStr.trim() && !handled) {
        handled = true;
        releaseMic();
        if (typeof hideSkyBanner === "function") hideSkyBanner();

        const normalized = window.normalizeTeluguNumbers(finalStr.trim());
        const b = await window.bilingualize(normalized);
        const targetText = state.settings.lang === "te" ? (b.te || normalized) : (b.en || normalized);
        await onTextReady(targetText, normalized);
      }
    };

    rec.onerror = (err) => {
      clearTimeout(silenceTimer);
      if (!isFallback && langCode === "te-IN" && (err.error === "service-not-allowed" || err.error === "language-not-supported")) {
        retriedFallback = true;
        rec.onend = null;
        activeRec = null;
        startWithLang("en-IN", true);
        return;
      }
      const errType = err.error;
      releaseMic();
      if (errType !== "aborted" && errType !== "no-speech") {
        skyBanner("Mic error: " + errType);
      } else if (errType === "no-speech") {
        skyBanner(state.settings.lang === "te" ? "⏱️ శబ్దం వినిపించలేదు — మైక్ ఆఫ్ చేయబడింది." : "⏱️ No speech detected — mic turned off.");
      }
    };

    rec.onend = () => {
      clearTimeout(silenceTimer);
      if (retriedFallback) return;
      releaseMic();
    };

    try {
      rec.start();
    } catch (e) {
      releaseMic();
      skyBanner("Mic busy, tap again.");
    }
  };

  const initialLang = state.settings.lang === "te" ? "te-IN" : "en-IN";
  startWithLang(initialLang, false);
};
window.listenSpeech = async function(btn, onTextReady) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return skyBanner("Speech recognition not supported on this browser.");

  // 1. Stop any active spoken reply so the speaker releases the audio hardware
  if ("speechSynthesis" in window) {
    try { window.speechSynthesis.cancel(); } catch (e) {}
  }

  // 2. Cleanly close any existing recognition session
  if (activeRec) {
    const old = activeRec;
    activeRec = null;
    old.onresult = old.onerror = old.onend = old.onspeechstart = old.onaudiostart = null;
    if (activeBtn) activeBtn.classList.remove("listening");
    const wasSame = activeBtn === btn;
    activeBtn = null;
    try { old.abort(); } catch (e) {}
    if (typeof hideSkyBanner === "function") hideSkyBanner();
    if (wasSame) return;
  }

  if (btn) btn.classList.add("listening");
  skyBanner(state.settings.lang === "te" ? "🎙️ మైక్ సిద్ధమవుతోంది..." : "🎙️ Opening mic...");

  // 3. Force Android/iOS hardware audio route back to Microphone before SpeechRecognition starts
  try {
    const micTest = await navigator.mediaDevices.getUserMedia({ audio: true });
    micTest.getTracks().forEach(track => track.stop());
  } catch (e) {
    if (btn) btn.classList.remove("listening");
    return skyBanner("Microphone permission denied.");
  }

  const startWithLang = (langCode, isFallback) => {
    const rec = new SR();
    activeRec = rec;
    activeBtn = btn;

    rec.lang = langCode;
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;

    let heardSomething = false;
    let handled = false;
    let retriedFallback = false;

    const releaseMic = () => {
      clearTimeout(silenceTimer);
      rec.onresult = rec.onerror = rec.onend = rec.onspeechstart = rec.onaudiostart = null;
      if (btn) btn.classList.remove("listening");
      if (activeRec === rec) {
        activeRec = null;
        activeBtn = null;
      }
      try { rec.stop(); } catch (e) {}
    };

    const silenceTimer = setTimeout(() => {
      if (!heardSomething && !handled && activeRec === rec) {
        releaseMic();
        skyBanner(state.settings.lang === "te" ? "⏱️ శబ్దం వినిపించలేదు — మైక్ ఆఫ్ చేయబడింది." : "⏱️ No speech detected — mic turned off.");
      }
    }, 6500);

    if (btn) btn.classList.add("listening");
    skyBanner(state.settings.lang === "te" ? "🎙️ మాట్లాడండి..." : "🎙️ Listening...");

    rec.onspeechstart = () => {
      heardSomething = true;
      clearTimeout(silenceTimer);
    };

    rec.onresult = async (e) => {
      heardSomething = true;
      clearTimeout(silenceTimer);
      let interim = "";
      let finalStr = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) finalStr += e.results[i][0].transcript;
        else interim += e.results[i][0].transcript;
      }

      const preview = (finalStr || interim).trim();
      if (preview) skyBanner("🎙️ " + preview);

      if (finalStr.trim() && !handled) {
        handled = true;
        releaseMic();
        if (typeof hideSkyBanner === "function") hideSkyBanner();

        const normalized = window.normalizeTeluguNumbers(finalStr.trim());
        const b = await window.bilingualize(normalized);
        const targetText = state.settings.lang === "te" ? (b.te || normalized) : (b.en || normalized);
        await onTextReady(targetText, normalized);
      }
    };

    rec.onerror = (err) => {
      clearTimeout(silenceTimer);
      if (!isFallback && langCode === "te-IN" && (err.error === "service-not-allowed" || err.error === "language-not-supported")) {
        retriedFallback = true;
        rec.onend = null;
        activeRec = null;
        startWithLang("en-IN", true);
        return;
      }
      const errType = err.error;
      releaseMic();
      if (errType !== "aborted" && errType !== "no-speech") {
        skyBanner("Mic error: " + errType);
      } else if (errType === "no-speech") {
        skyBanner(state.settings.lang === "te" ? "⏱️ శబ్దం వినిపించలేదు — మైక్ ఆఫ్ చేయబడింది." : "⏱️ No speech detected — mic turned off.");
      }
    };

    rec.onend = () => {
      clearTimeout(silenceTimer);
      if (retriedFallback) return;
      releaseMic();
    };

    try {
      rec.start();
    } catch (e) {
      releaseMic();
      skyBanner("Mic busy, tap again.");
    }
  };

  const initialLang = state.settings.lang === "te" ? "te-IN" : "en-IN";
  startWithLang(initialLang, false);
};



function initFloatingAssistant() {
  if (document.getElementById("globalVoiceBtn")) return;
  const btn = document.createElement("button");
  btn.id = "globalVoiceBtn";
  btn.innerHTML = "🎙️";
  btn.title = "Voice Assistant";
  btn.style.cssText = "position:fixed;bottom:20px;right:16px;z-index:42;width:56px;height:56px;border-radius:50%;border:none;background:#ef4444;color:#fff;font-size:1.5rem;box-shadow:0 4px 14px rgba(0,0,0,.4);cursor:pointer;";
  btn.onclick = () => {
    window.listenSpeech(btn, async (spoken) => {
      await handleGlobalTeluguCommand(spoken);
    });
  };
  document.body.appendChild(btn);
}

async function handleGlobalTeluguCommand(spoken) {
  const q = spoken.toLowerCase();

  if (q.includes("హోమ్") || q.includes("home")) { navigate("home"); return speakTeluguReply("హోమ్ పేజీ తెరిచాను."); }
  if (q.includes("బాకీలు") || q.includes("debt")) { navigate("debt"); return speakTeluguReply("బాకీల జాబితా తెరిచాను."); }
  if (q.includes("ధరలు") || q.includes("rates")) { navigate("rates"); return speakTeluguReply("ధరల జాబితా తెరిచాను."); }
  if (q.includes("స్టాక్") || q.includes("stock")) { navigate("oos"); return speakTeluguReply("స్టాక్ లేని వస్తువులు తెరిచాను."); }
  if (q.includes("చరిత్ర") || q.includes("history")) { navigate("history"); return speakTeluguReply("చరిత్ర తెరిచాను."); }

  const matched = await window.findBestMemberMatch(spoken);

  if (!matched) {
    if (state.members.length > 0) {
      const sel = el("select", { style:"margin:8px 0;" }, state.members.map(m => el("option", { value:m.id }, dText(m, "name"))));
      showModal([
        el("h3", { style:"margin-top:0;" }, state.settings.lang === "te" ? `🎙️ "${spoken}" ఎవరు?` : `🎙️ Who is "${spoken}"?`),
        el("div", { class:"dash-sub" }, state.settings.lang === "te" ? "ఈ పేరును సభ్యుడికి జత చేస్తే తర్వాత సులభంగా గుర్తుపడుతుంది:" : "Link this spoken word to a member so it remembers next time:"),
        sel,
        el("div", { class:"grid2" }, [
          el("button", { class:"btn btn-out", onclick:closeModal }, t("cancel")),
          el("button", { class:"btn btn-grn", onclick:async () => {
            const target = state.members.find(x => x.id === sel.value);
            if (target) {
              target.voiceAliases = Array.from(new Set([...(target.voiceAliases || []), spoken]));
              await saveDrive();
              closeModal();
              navigate("mem", target.id);
              speakTeluguReply(`${target.name_te || target.name} పేరుకు జత చేశాను.`);
            }
          } }, t("save"))
        ])
      ]);
    }
    return speakTeluguReply(`"${spoken}" పేరు జాబితాలో దొరకలేదు.`);
  }

  navigate("mem", matched.id);
  const totalDebt = state.txs.filter(x => x.memId === matched.id && x.type === "debt").reduce((s, x) => s + +x.amt, 0);
  const totalPaid = state.txs.filter(x => x.memId === matched.id && x.type === "pay").reduce((s, x) => s + +x.amt, 0);
  const rem = totalDebt - totalPaid;
  const mName = matched.name_te || matched.name;
  speakTeluguReply(`${mName} మొత్తం అప్పు ${totalDebt} రూపాయలు. కట్టింది ${totalPaid} రూపాయలు. ఇంకా ${rem} రూపాయలు బాకీ ఉంది.`);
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
