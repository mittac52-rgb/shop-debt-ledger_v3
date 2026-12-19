// face.js — High-Accuracy Face Recognition for Android & iPhone (vladmandic/face-api)

const FACE_API_CDN = "https://jsdelivr.net";
const MODEL_URL = "https://jsdelivr.net";
let faceApi = null;
let modelsLoaded = false;

async function ensureFaceModels() {
  if (modelsLoaded && faceApi) return true;
  try {
    if (!faceApi) {
      faceApi = await import(FACE_API_CDN);
    }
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
        const detection = await faceApi
          .detectSingleFace(img, new faceApi.SsdMobilenetv1Options({ minConfidence: 0.5 }))
          .withFaceLandmarks()
          .withFaceDescriptor();

        if (!detection) return resolve(null);
        resolve(Array.from(detection.descriptor));
      } catch (err) {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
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
