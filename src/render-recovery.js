// Install after constructing the renderer so that Three has reinitialized its
// drawing state before the view invalidates a paused or stationary frame.
export function watchContext(canvas, suspend, resume) {
  const message = document.createElement('div');
  message.className = 'render-recovery';
  message.setAttribute('role', 'status');
  message.textContent = '图形连接中断，正在等待恢复。也可以按 Esc 退出。';
  function lost(event) {
    event.preventDefault();
    canvas.parentElement.append(message);
    suspend();
  }
  function restored() {
    message.remove();
    resume();
  }
  canvas.addEventListener('webglcontextlost', lost);
  canvas.addEventListener('webglcontextrestored', restored);
  return {
    get interrupted() { return message.isConnected; },
    dispose() {
      canvas.removeEventListener('webglcontextlost', lost);
      canvas.removeEventListener('webglcontextrestored', restored);
      message.remove();
    },
  };
}
