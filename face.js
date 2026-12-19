// face.js — Ultra-Fast Face ID & HD Portrait Capture (Android & iPhone)

const CDN_BASE = "https://" + "cdn.jsdelivr.net/npm/@vladmandic/face-api";
const FACE_SCRIPT_URL = CDN_BASE + "/dist/face-api.js";
const MODEL_URL = CDN_BASE + "/model/";
let modelsLoaded = false;
let loadingPromise = null;

function loadFaceScript() {
  return new Promise((resolve, reject) => {
    if (window.faceapi) return resolve(window.faceapi);
    const existing = document.querySelector('script[data-faceapi="1"]');
    if (existing) {
      existing.addEventListener("load", () => resolve(window.faceapi));
      existing.addEventListener("error", () => reject(new Error("Script load error")));
      return;
    }
    const s = document.createElement("script");
    s.src = FACE_SCRIPT_URL;
    s.async = true;
    s.setAttribute("data-faceapi", "1");
    s.onload = () => window.faceapi ? resolve(window.faceapi) : reject(new Error("faceapi missing"));
    s.onerror = () => reject(new Error("Failed to load face-api script"));
    document.head.appendChild(s);
  });
}

async function ensureFaceModels() {
  if (modelsLoaded && window.faceapi) return true;
  if (loadingPromise) return loadingPromise;

  loadingPromise = (async () => {
    try {
      const api = await loadFaceScript();
      await Promise.all([
        api.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
        api.nets.faceLandmark68TinyNet.loadFromUri(MODEL_URL),
        api.nets.faceRecognitionNet.loadFromUri(MODEL_URL)
      ]);
      modelsLoaded = true;
      return true;
    } catch (e) {
      console.error("Face model load error:", e);
      loadingPromise = null;
      return false;
    }
  })();

  return loadingPromise;
}

setTimeout(() => { ensureFaceModels(); }, 1000);

function getDetectorOptions() {
  return new window.faceapi.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.45 });
}

window.extractFaceDescriptor = async function(dataUrl) {
  const ready = await ensureFaceModels();
  if (!ready) return null;

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = async () => {
      try {
        const c = document.createElement("canvas");
        c.width = 320;
        c.height = 320;
        c.getContext("2d").drawImage(img, 0, 0, 320, 320);

        const det = await window.faceapi
          .detectSingleFace(c, getDetectorOptions())
          .withFaceLandmarks(true)
          .withFaceDescriptor();
        resolve(det ? Array.from(det.descriptor) : null);
      } catch (err) {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
};
window.openFaceIdEnroll = async function(onComplete) {
  const isTe = state.settings.lang === "te";
  const steps = isTe
    ? ["1/3: కెమెరా వైపు నేరుగా చూడమని చెప్పండి", "2/3: తలను కొంచెం ఎడమవైపు తిప్పమని చెప్పండి", "3/3: తలను కొంచెం కుడివైపు తిప్పమని చెప్పండి"]
    : ["1/3: Look straight at camera (or tap Capture)", "2/3: Turn head slightly LEFT", "3/3: Turn head slightly RIGHT"];

  let active = true;
  let camStream = null;
  let capturedDescriptors = [];
  let centerPhoto = "";
  let stepIdx = 0;
  let enrollFacing = "environment";

  const statusTxt = el("div", { style:"font-weight:700;font-size:.95rem;margin:10px 0;color:var(--acc);text-align:center;" },
    isTe ? "⏳ కెమెరా తెరుస్తోంది..." : "⏳ Opening back camera..."
  );

  const ringWrap = el("div", {
    style:"width:230px;height:230px;margin:0 auto;border-radius:50%;padding:6px;background:conic-gradient(var(--grn) 0deg, var(--bdr) 0deg);transition:background .2s;"
  });
  const vid = el("video", {
    autoplay:"true", playsinline:"true", muted:"true",
    style:"width:100%;height:100%;object-fit:cover;border-radius:50%;background:#000;"
  });
  ringWrap.appendChild(vid);

  const cleanup = () => {
    active = false;
    if (camStream) { camStream.getTracks().forEach(t => t.stop()); camStream = null; }
  };

  const startEnrollCam = async () => {
    if (camStream) { camStream.getTracks().forEach(t => t.stop()); camStream = null; }
    vid.style.transform = enrollFacing === "user" ? "scaleX(-1)" : "none";
    camStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: enrollFacing, width: { ideal: 1080 }, height: { ideal: 1080 } }
    });
    if (!active) { cleanup(); return; }
    vid.srcObject = camStream;
    await vid.play();
  };

  const flipBtn = el("button", {
    class:"btn btn-out", type:"button",
    onclick:async () => {
      enrollFacing = enrollFacing === "environment" ? "user" : "environment";
      try { await startEnrollCam(); } catch (e) {}
    }
  }, "🔄 " + t("flip"));

  const snapNowBtn = el("button", {
    class:"btn btn-grn", type:"button",
    onclick:async () => {
      if (vid.readyState < 2) return;
      snapNowBtn.disabled = true;
      statusTxt.textContent = isTe ? "📸 ఫోటో సేవ్ అవుతోంది..." : "📸 Capturing HD photo...";
      const c = document.createElement("canvas");
      c.width = 800; c.height = 800;
      c.getContext("2d").drawImage(vid, 0, 0, 800, 800);
      const instantPhoto = c.toDataURL("image/jpeg", 0.92);
      cleanup();
      closeModal();

      const desc = await window.extractFaceDescriptor(instantPhoto);
      const finalDescs = desc ? [desc, ...capturedDescriptors] : capturedDescriptors;
      if (onComplete) onComplete({ photo: instantPhoto, descriptors: finalDescs });
    }
  }, "📸 " + t("snap"));

  showModal([
    el("h3", { style:"margin:0 0 12px;text-align:center;" }, isTe ? "🧬 ఫేస్ ID / ఫోటో" : "🧬 Face ID / Photo"),
    ringWrap,
    statusTxt,
    el("div", { class:"grid2", style:"margin-top:8px;" }, [flipBtn, snapNowBtn]),
    el("button", { class:"btn btn-out", style:"margin-top:8px;", onclick:() => { cleanup(); closeModal(); } }, t("cancel"))
  ]);

  try {
    await startEnrollCam();
  } catch (e) {
    statusTxt.textContent = "Camera blocked. Please allow camera permission.";
    return;
  }

  statusTxt.textContent = isTe ? "⏳ ఫేస్ AI సిద్ధమవుతోంది..." : "⏳ Loading Face AI...";
  const ready = await ensureFaceModels();
  if (!ready || !active) {
    statusTxt.textContent = "Tap Capture to take photo directly.";
    return;
  }

  statusTxt.textContent = steps[0];

  const loop = async () => {
    if (!active) return;
    if (vid.readyState >= 2) {
      const det = await window.faceapi
        .detectSingleFace(vid, getDetectorOptions())
        .withFaceLandmarks(true)
        .withFaceDescriptor();

      if (det) {
        const pts = det.landmarks.positions;
        const noseX = pts[30].x;
        const leftEyeX = pts[36].x;
        const rightEyeX = pts[45].x;
        const eyeMid = (leftEyeX + rightEyeX) / 2;
        const eyeDist = Math.abs(rightEyeX - leftEyeX) || 1;
        const yaw = (noseX - eyeMid) / eyeDist;

        let matchedPose = false;
        if (stepIdx === 0 && Math.abs(yaw) < 0.15) matchedPose = true;
        else if (stepIdx === 1 && Math.abs(yaw) >= 0.13 && yaw < 0) matchedPose = true;
        else if (stepIdx === 2 && Math.abs(yaw) >= 0.13 && yaw > 0) matchedPose = true;

        if (matchedPose) {
          capturedDescriptors.push(Array.from(det.descriptor));
          if (stepIdx === 0) {
            const c = document.createElement("canvas");
            c.width = 800; c.height = 800;
            c.getContext("2d").drawImage(vid, 0, 0, 800, 800);
            centerPhoto = c.toDataURL("image/jpeg", 0.92);
          }
          stepIdx++;
          const deg = Math.round((stepIdx / 3) * 360);
          ringWrap.style.background = `conic-gradient(var(--grn) ${deg}deg, var(--bdr) ${deg}deg)`;

          if (stepIdx >= 3) {
            statusTxt.textContent = isTe ? "✅ ఫేస్ ID పూర్తయింది!" : "✅ Face ID Complete!";
            await new Promise(r => setTimeout(r, 300));
            cleanup();
            closeModal();
            if (onComplete) onComplete({ photo: centerPhoto, descriptors: capturedDescriptors });
            return;
          } else {
            statusTxt.textContent = steps[stepIdx];
            await new Promise(r => setTimeout(r, 350));
          }
        }
      }
    }
    if (active) requestAnimationFrame(loop);
  };

  requestAnimationFrame(loop);
};

window.findMatchingMembers = async function(scannedDataUrl, threshold = 0.46) {
  try {
    const queryDesc = await window.extractFaceDescriptor(scannedDataUrl);
    if (!queryDesc) return { error: "no_face_detected", hits: [] };

    const labeledDescriptors = [];
    for (const m of state.members) {
      if (Array.isArray(m.descriptors) && m.descriptors.length > 0) {
        const floatArrays = m.descriptors.map(arr => new Float32Array(arr));
        labeledDescriptors.push(new window.faceapi.LabeledFaceDescriptors(m.id, floatArrays));
      }
    }

    if (!labeledDescriptors.length) return { error: "no_registered_faces", hits: [] };

    const queryFloat = new Float32Array(queryDesc);
    const scoredHits = [];

    for (const ld of labeledDescriptors) {
      let bestDist = 1.0;
      for (const refDesc of ld.descriptors) {
        const dist = window.faceapi.euclideanDistance(queryFloat, refDesc);
        if (dist < bestDist) bestDist = dist;
      }
      if (bestDist <= threshold) {
        const mem = state.members.find(x => x.id === ld.label);
        if (mem) scoredHits.push({ member: mem, distance: bestDist });
      }
    }

    scoredHits.sort((a, b) => a.distance - b.distance);
    // Return only the single closest matched person
    return { error: null, hits: scoredHits.length ? [scoredHits[0].member] : [] };
  } catch (e) {
    return { error: "scan_error", hits: [] };
  }
};
