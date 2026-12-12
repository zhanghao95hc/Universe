import library from '@mediapipe/tasks-vision?url';

export async function startHandThread() {
  const base = new URL(import.meta.env.BASE_URL + 'vision', location.href).href;
  const worker = new Worker(base + '/detect.js');
  let waiting, closed = false;
  function send(payload, transfer, timeout) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Recognition timeout')), timeout);
      waiting = () => { clearTimeout(timer); reject(new Error('Recognition interrupted')); };
      worker.onerror = waiting;
      worker.onmessage = ({ data }) => {
        if (data.failed) return waiting();
        clearTimeout(timer);
        resolve(data);
      };
      worker.postMessage(payload, transfer);
    });
  }
  const close = () => {
    closed = true;
    waiting?.();
    worker.terminate();
  };
  try {
    await send({ library: new URL(library, location.href).href, base }, [], 12000);
    return {
      threaded: true, close,
      async detectForVideo(video, now) {
        const bitmap = await createImageBitmap(video);
        if (closed) { bitmap.close(); return; }
        return send({ bitmap, now }, [bitmap], 3000);
      },
    };
  } catch (error) {
    close();
    throw error;
  }
}
