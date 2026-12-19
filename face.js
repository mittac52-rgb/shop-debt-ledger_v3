// face.js — Ultra-Fast Face ID & Matcher for Mobile (Instant Camera + Preloaded TinyFaceDetector)

const FACE_SCRIPT_URL = "https://jsdelivr.net";
const MODEL_URL = "https://jsdelivr.net";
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

setTimeout(() => { ensureFaceModels(); }, 1200);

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
    ? ["1/3: కెమెరా వైపు నేరుగా చూడండి", "2/3: తలను కొంచెం ఎడమవైపు తిప్పండి", "3/3: తలను కొంచెం కుడివైపు తిప్పండి"]
    : ["1/3: Look straight at the camera", "2/3: Turn head slightly LEFT", "3/3: Turn head slightly RIGHT"];

  let active = true;
  let camStream = null;
  let capturedDescriptors = [];
  let centerPhoto = "";
  let stepIdx = 0;

  const statusTxt = el("div", { style:"font-weight:700;font-size:1rem;margin:10px 0;color:var(--acc);text-align:center;" },
    isTe ? "⏳ కెమెరా & ఫేస్ AI లోడ్ అవుతోంది..." : "⏳ Opening camera & Face AI..."
  );

  const ringWrap = el("div", {
    style:"width:230px;height:230px;margin:0 auto;border-radius:50%;padding:6px;background:conic-gradient(var(--grn) 0deg, var(--bdr) 0deg);transition:background .2s;"
  });
  const vid = el("video", {
    autoplay:"true", playsinline:"true", muted:"true",
    style:"width:100%;height:100%;object-fit:cover;border-radius:50%;transform:scaleX(-1);background:#000;"
  });
  ringWrap.appendChild(vid);

  const cleanup = () => {
    active = false;
    if (camStream) { camStream.getTracks().forEach(t => t.stop()); camStream = null; }
  };

  showModal([
    el("h3", { style:"margin:0 0 12px;text-align:center;" }, isTe ? "🧬 ఫేస్ ID నమోదు" : "🧬 Face ID Setup"),
    ringWrap,
    statusTxt,
    el("button", { class:"btn btn-out", onclick:() => { cleanup(); closeModal(); } }, t("cancel"))
  ]);

  // Start camera AND download models in parallel so the video feed shows immediately
  const camPromise = navigator.mediaDevices.getUserMedia({
    video: { facingMode: "user", width: { ideal: 320 }, height: { ideal: 320 } }
  });
  const modelPromise = ensureFaceModels();

  try {
    camStream = await camPromise;
    if (!active) { cleanup(); return; }
    vid.srcObject = camStream;
    await vid.play();
  } catch (e) {
    statusTxt.textContent = "Camera permission denied or unavailable.";
    return;
  }

  const ready = await modelPromise;
  if (!ready || !active) {
    statusTxt.textContent = "Failed to load Face AI. Check internet & try again.";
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
        else if (stepIdx === 1 && yaw < -0.13) matchedPose = true;
        else if (stepIdx === 2 && yaw > 0.13) matchedPose = true;

        if (matchedPose) {
          capturedDescriptors.push(Array.from(det.descriptor));
          if (stepIdx === 0) {
            const c = document.createElement("canvas");
            c.width = 360; c.height = 360;
            c.getContext("2d").drawImage(vid, 0, 0, 360, 360);
            centerPhoto = c.toDataURL("image/jpeg", 0.85);
          }
          stepIdx++;
          const deg = Math.round((stepIdx / 3) * 360);
          ringWrap.style.background = `conic-gradient(var(--grn) ${deg}deg, var(--bdr) ${deg}deg)`;

          if (stepIdx >= 3) {
            statusTxt.textContent = isTe ? "✅ ఫేస్ ID పూర్తయింది!" : "✅ Face ID Complete!";
            await new Promise(r => setTimeout(r, 350));
            cleanup();
            closeModal();
            if (onComplete) onComplete({ photo: centerPhoto, descriptors: capturedDescriptors });
            return;
          } else {
            statusTxt.textContent = steps[stepIdx];
            await new Promise(r => setTimeout(r, 400));
          }
        }
      }
    }
    if (active) requestAnimationFrame(loop);
  };

  requestAnimationFrame(loop);
};

window.findMatchingMembers = async function(scannedDataUrl, threshold = 0.55) {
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
    return { error: null, hits: scoredHits.map(h => h.member) };
  } catch (e) {
    return { error: "scan_error", hits: [] };
  }
};
