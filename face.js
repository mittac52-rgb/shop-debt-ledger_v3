// face.js — iPhone Face ID-Style Live Guided Face Capture & Matcher (vladmandic/face-api)

const FACE_API_CDN = "https://jsdelivr.net";
const MODEL_URL = "https://jsdelivr.net";
let faceApi = null;
let modelsLoaded = false;

async function ensureFaceModels() {
  if (modelsLoaded && faceApi) return true;
  try {
    if (!faceApi) faceApi = await import(FACE_API_CDN);
    await Promise.all([
      faceApi.nets.ssdMobilenetv1.loadFromUri(MODEL_URL),
      faceApi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
      faceApi.nets.faceRecognitionNet.loadFromUri(MODEL_URL)
    ]);
    modelsLoaded = true;
    return true;
  } catch (e) {
    console.error("Face model load error:", e);
    return false;
  }
}

window.extractFaceDescriptor = async function(dataUrl) {
  const ready = await ensureFaceModels();
  if (!ready) return null;

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = async () => {
      try {
        const det = await faceApi
          .detectSingleFace(img, new faceApi.SsdMobilenetv1Options({ minConfidence: 0.5 }))
          .withFaceLandmarks()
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

// iPhone Face ID-Style Guided 3-Angle Live Capture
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
    isTe ? "⏳ ఫేస్ స్కానర్ సిద్ధమవుతోంది..." : "⏳ Starting Face ID scanner..."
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
  const ready = await ensureFaceModels();
  if (!ready || !active) {
    statusTxt.textContent = "Failed to load AI models.";
    return;
  }

  try {
    camStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" } });
    vid.srcObject = camStream;
    await vid.play();
  } catch (e) {
    statusTxt.textContent = "Camera permission denied.";
    return;
  }

  statusTxt.textContent = steps[0];

  const loop = async () => {
    if (!active) return;
    if (vid.readyState === 4) {
      const det = await faceApi
        .detectSingleFace(vid, new faceApi.SsdMobilenetv1Options({ minConfidence: 0.55 }))
        .withFaceLandmarks()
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
        if (stepIdx === 0 && Math.abs(yaw) < 0.14) matchedPose = true;
        else if (stepIdx === 1 && yaw < -0.14) matchedPose = true;
        else if (stepIdx === 2 && yaw > 0.14) matchedPose = true;

        if (matchedPose) {
          capturedDescriptors.push(Array.from(det.descriptor));
          if (stepIdx === 0) {
            const c = document.createElement("canvas");
            c.width = 480; c.height = 480;
            c.getContext("2d").drawImage(vid, 0, 0, 480, 480);
            centerPhoto = c.toDataURL("image/jpeg", 0.85);
          }
          stepIdx++;
          const deg = Math.round((stepIdx / 3) * 360);
          ringWrap.style.background = `conic-gradient(var(--grn) ${deg}deg, var(--bdr) ${deg}deg)`;

          if (stepIdx >= 3) {
            statusTxt.textContent = isTe ? "✅ ఫేస్ ID పూర్తయింది!" : "✅ Face ID Complete!";
            await new Promise(r => setTimeout(r, 450));
            cleanup();
            closeModal();
            if (onComplete) onComplete({ photo: centerPhoto, descriptors: capturedDescriptors });
            return;
          } else {
            statusTxt.textContent = steps[stepIdx];
            await new Promise(r => setTimeout(r, 600));
          }
        }
      }
    }
    if (active) requestAnimationFrame(loop);
  };

  requestAnimationFrame(loop);
};

window.findMatchingMembers = async function(scannedDataUrl, threshold = 0.55) {
  const queryDesc = await window.extractFaceDescriptor(scannedDataUrl);
  if (!queryDesc) return { error: "no_face_detected", hits: [] };

  const labeledDescriptors = [];
  for (const m of state.members) {
    if (Array.isArray(m.descriptors) && m.descriptors.length > 0) {
      const floatArrays = m.descriptors.map(arr => new Float32Array(arr));
      labeledDescriptors.push(new faceApi.LabeledFaceDescriptors(m.id, floatArrays));
    }
  }

  if (!labeledDescriptors.length) return { error: "no_registered_faces", hits: [] };

  const queryFloat = new Float32Array(queryDesc);
  const scoredHits = [];

  for (const ld of labeledDescriptors) {
    let bestDist = 1.0;
    for (const refDesc of ld.descriptors) {
      const dist = faceApi.euclideanDistance(queryFloat, refDesc);
      if (dist < bestDist) bestDist = dist;
    }
    if (bestDist <= threshold) {
      const mem = state.members.find(x => x.id === ld.label);
      if (mem) scoredHits.push({ member: mem, distance: bestDist });
    }
  }

  scoredHits.sort((a, b) => a.distance - b.distance);
  return { error: null, hits: scoredHits.map(h => h.member) };
};
