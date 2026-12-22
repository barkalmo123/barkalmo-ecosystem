import test from "node:test";
import assert from "node:assert/strict";
import { createFaceCameraController } from "../src/auth/face-camera.js";

function fixture({ secureContext = true, failPlay = false } = {}) {
  const tracks = [{ stopped: false, stop() { this.stopped = true; } }];
  const stream = { getTracks: () => tracks };
  const calls = [];
  const videoElement = {
    srcObject: null, videoWidth: 640, videoHeight: 480,
    async play() { if (failPlay) throw new Error("play failed"); }
  };
  const mediaDevices = { async getUserMedia(constraints) { calls.push(constraints); return stream; } };
  return { controller: createFaceCameraController({ videoElement, mediaDevices, secureContext }), videoElement, tracks, calls };
}

test("camera controller requests front-facing video without audio and stops every track", async () => {
  const f = fixture();
  const dimensions = await f.controller.start();
  assert.deepEqual(dimensions, { width: 640, height: 480 });
  assert.equal(f.calls.length, 1);
  assert.equal(f.calls[0].audio, false);
  assert.equal(f.videoElement.playsInline, true);
  assert.equal(f.controller.isActive(), true);
  f.controller.stop();
  assert.equal(f.tracks[0].stopped, true);
  assert.equal(f.videoElement.srcObject, null);
  assert.equal(f.controller.isActive(), false);
});

test("camera controller refuses insecure origins before requesting permission", async () => {
  const f = fixture({ secureContext: false });
  await assert.rejects(f.controller.start(), error => error.code === "CAMERA_SECURE_CONTEXT_REQUIRED");
  assert.equal(f.calls.length, 0);
});

test("camera controller stops tracks if video playback fails", async () => {
  const f = fixture({ failPlay: true });
  await assert.rejects(f.controller.start(), /play failed/);
  assert.equal(f.tracks[0].stopped, true);
  assert.equal(f.videoElement.srcObject, null);
  assert.equal(f.controller.isActive(), false);
});

test("camera controller rejects browsers without getUserMedia", async () => {
  const controller = createFaceCameraController({ videoElement: {}, mediaDevices: null, secureContext: true });
  await assert.rejects(controller.start(), error => error.code === "CAMERA_UNAVAILABLE");
});
