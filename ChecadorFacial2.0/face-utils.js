// face-utils.js
// Funciones auxiliares para trabajar con face-api.js

const FACE_MODELS_URL = 'https://justadudewhohacks.github.io/face-api.js/models';

let faceModelsLoaded = false;

/**
 * Carga los modelos necesarios de face-api.js
 */
async function loadModels() {
  if (faceModelsLoaded) return;
  await Promise.all([
    faceapi.nets.tinyFaceDetector.loadFromUri(FACE_MODELS_URL),
    faceapi.nets.faceLandmark68Net.loadFromUri(FACE_MODELS_URL),
    faceapi.nets.faceRecognitionNet.loadFromUri(FACE_MODELS_URL),
    faceapi.nets.faceExpressionNet.loadFromUri(FACE_MODELS_URL)
  ]);
  faceModelsLoaded = true;
}

/**
 * Detecta un rostro, sus landmarks, emociones y descriptor
 * @param {HTMLVideoElement|HTMLCanvasElement} input
 * @returns {Promise<{detection, descriptor: Float32Array, emotion: string} | null>}
 */
async function detectFaceAndEmotion(input) {
  const options = new faceapi.TinyFaceDetectorOptions();
  const result = await faceapi
    .detectSingleFace(input, options)
    .withFaceLandmarks()
    .withFaceExpressions()
    .withFaceDescriptor();

  if (!result) return null;

  const expressions = result.expressions || {};
  let dominantEmotion = 'neutral';
  let maxVal = 0;
  for (const [emotion, value] of Object.entries(expressions)) {
    if (value > maxVal) {
      maxVal = value;
      dominantEmotion = emotion;
    }
  }

  return {
    detection: result.detection,
    descriptor: result.descriptor,
    emotion: dominantEmotion
  };
}

/**
 * Obtiene solo el descriptor facial
 * @param {HTMLVideoElement|HTMLCanvasElement} input
 * @returns {Promise<Float32Array | null>}
 */
async function getFaceDescriptor(input) {
  const options = new faceapi.TinyFaceDetectorOptions();
  const result = await faceapi
    .detectSingleFace(input, options)
    .withFaceLandmarks()
    .withFaceDescriptor();

  if (!result) return null;
  return result.descriptor;
}

/**
 * Recorta el rostro detectado y devuelve una imagen Base64
 * @param {HTMLVideoElement|HTMLCanvasElement} input
 * @returns {Promise<string | null>} dataURL
 */
async function cropFace(input) {
  const options = new faceapi.TinyFaceDetectorOptions();
  const detection = await faceapi.detectSingleFace(input, options);

  if (!detection) return null;

  const box = detection.box;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');

  canvas.width = box.width;
  canvas.height = box.height;

  // Dibujar desde el input (video o canvas)
  if (input instanceof HTMLVideoElement) {
    ctx.drawImage(
      input,
      box.x,
      box.y,
      box.width,
      box.height,
      0,
      0,
      box.width,
      box.height
    );
  } else {
    ctx.drawImage(
      input,
      box.x,
      box.y,
      box.width,
      box.height,
      0,
      0,
      box.width,
      box.height
    );
  }

  return canvas.toDataURL('image/png');
}
