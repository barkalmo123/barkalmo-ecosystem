const DEFAULT_CONSTRAINTS = Object.freeze({ audio: false, video: { facingMode: "user", width: { ideal: 640, max: 1280 }, height: { ideal: 480, max: 720 } } });

export function createFaceCameraController({ videoElement, mediaDevices, secureContext = globalThis.isSecureContext } = {}) {
  if (!videoElement) throw new TypeError("A video element is required.");
  const devices = mediaDevices || globalThis.navigator?.mediaDevices;
  let stream = null;

  async function start() {
    if (secureContext !== true) {
      const error = new Error("Camera access requires HTTPS or a trusted localhost origin.");
      error.code = "CAMERA_SECURE_CONTEXT_REQUIRED";
      throw error;
    }
    if (!devices || typeof devices.getUserMedia !== "function") {
      const error = new Error("This browser does not provide camera access.");
      error.code = "CAMERA_UNAVAILABLE";
      throw error;
    }
    stop();
    stream = await devices.getUserMedia(DEFAULT_CONSTRAINTS);
    videoElement.srcObject = stream;
    videoElement.playsInline = true;
    try {
      await videoElement.play();
    } catch (error) {
      stop();
      throw error;
    }
    return Object.freeze({ width: videoElement.videoWidth || 0, height: videoElement.videoHeight || 0 });
  }

  function stop() {
    if (stream) {
      for (const track of stream.getTracks()) track.stop();
      stream = null;
    }
    if (videoElement.srcObject) videoElement.srcObject = null;
  }

  return Object.freeze({ start, stop, isActive: () => Boolean(stream) });
}
