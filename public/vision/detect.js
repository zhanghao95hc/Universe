// Classic worker: the local MediaPipe WASM loader uses importScripts.
let detector;
self.onmessage = async ({ data }) => {
  try {
    if (data.library) {
      const { FilesetResolver, HandLandmarker } = await import(data.library);
      const vision = await FilesetResolver.forVisionTasks(data.base);
      detector = await HandLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath: data.base + '/hand_landmarker.task', delegate: 'CPU' },
        runningMode: 'VIDEO', numHands: 1, minHandDetectionConfidence: .6, minTrackingConfidence: .55,
      });
      self.postMessage({ ready: true });
      return;
    }
    const { landmarks, worldLandmarks } = detector.detectForVideo(data.bitmap, data.now);
    self.postMessage({ landmarks, worldLandmarks });
  } catch {
    self.postMessage({ failed: true });
  } finally {
    data.bitmap?.close();
  }
};
