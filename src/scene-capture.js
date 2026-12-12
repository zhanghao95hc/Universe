import { Color, Vector2 } from 'three';

// Take a separate frame at the output resolution. Avoid CSS snapshots and
// screen capture, so neither the camera preview nor the controls can leak.
export function captureScene(renderer, scene, camera, draw, width, height) {
  const gl = renderer.getContext();
  const max = gl.getParameter(gl.MAX_RENDERBUFFER_SIZE);
  if (gl.isContextLost() || width > max || height > max) throw Error('输出尺寸超出显卡限制');
  const size = renderer.getSize(new Vector2());
  const ratio = renderer.getPixelRatio(), aspect = camera.aspect;
  const background = scene.background;
  const result = document.createElement('canvas');
  result.width = width;
  result.height = height;
  const context = result.getContext('2d', { alpha:false });
  const scale = height/720;
  try {
    renderer.setDrawingBufferSize(width/scale,720,scale);
    if (gl.drawingBufferWidth !== width || gl.drawingBufferHeight !== height)
      throw Error('当前设备无法导出此尺寸');
    camera.aspect = width/height;
    camera.updateProjectionMatrix();
    if (!background) scene.background = new Color('#091824');
    draw(camera.aspect);
    context.drawImage(renderer.domElement,0,0);
    return result;
  } finally {
    scene.background = background;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    renderer.setDrawingBufferSize(size.x,size.y,ratio);
  }
}
