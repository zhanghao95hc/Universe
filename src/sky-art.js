import * as T from 'three';
import { skyPose } from './sky-data.js';
import { illustrations } from './sky-figures.js';

// Reserve a transparent rim for rotated wing tips and pen glows. Compensate
// the scale below so the reference stars stay fixed in tangent-plane space.
const field = 138;

// The figures are drawn on a tangent plane. Projecting stars onto the same
// plane, rather than the screen, keeps stars and drawing together on a pan.
export function artFrame(pattern) {
  const { q } = skyPose(pattern, false, 1.4);
  const inv = q.clone().invert();
  const points = pattern.members.map(({ direction }) => {
    const p = direction.clone().applyQuaternion(inv);
    return p.divideScalar(-p.z);
  });
  const bounds = new T.Box3().setFromPoints(points);
  const center = bounds.getCenter(new T.Vector3());
  const size = bounds.getSize(new T.Vector3());
  const span = Math.max(size.x, size.y) / 0.8;
  center.z = -1;
  return { q, offset: center.applyQuaternion(q), span };
}

export function drawIllustration(canvas, id) {
  const layers = illustrations[id];
  const g = canvas.getContext('2d');
  const unit = canvas.width / field;
  const margin = (field - 100) / 2;
  g.setTransform(unit, 0, 0, unit, unit * margin, unit * margin);
  g.clearRect(-margin, -margin, field, field);
  g.lineCap = g.lineJoin = 'round';
  let seed = [...id].reduce((n, c) => n * 131 + c.charCodeAt(0), 1);
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const color = (a, b, c) => {
    const grad = g.createLinearGradient(10, 5, 83, 91);
    grad.addColorStop(0, a);
    grad.addColorStop(0.5, b);
    grad.addColorStop(1, c);
    return grad;
  };
  const fill = color('#ffe4a34d', '#7379e858', '#26aee139');
  const ink = color('#ffe2ae', '#b5b9ff', '#67cef9');
  for (const { body, detail, gild, transform } of layers) {
    g.save();
    if (transform) g.transform(...transform);
    const shape = new Path2D(body);
    g.fillStyle = fill;
    g.fill(shape);
    g.save();
    g.clip(shape);
    const enamel=g.createRadialGradient(32,24,1,44,36,68);
    enamel.addColorStop(0,'#ffe7af38');
    enamel.addColorStop(.35,'#8a9bff08');
    enamel.addColorStop(.75,'#466bff24');
    enamel.addColorStop(1,'#49fff219');
    g.fillStyle=enamel;
    g.fillRect(-20,-20,140,140);
    g.strokeStyle = '#b098ff31';
    g.lineWidth = 0.072;
    g.beginPath();
    for (let x = -110; x < 108; x += 0.86) {
      g.moveTo(x, 100);
      g.lineTo(x + 101, 0);
    }
    g.stroke();
    // Sparse flecks sit only inside the silhouette, distinct from catalog points.
    g.fillStyle = '#afdbff96';
    g.beginPath();
    for (let i = 0; i < 3200; i++) {
      const x = random() * 100;
      const y = random() * 100;
      const s = 0.035 + random() ** 4 * 0.17;
      g.rect(x, y, s, s);
    }
    g.fill();
    g.restore();
    const trace = (path, width, tint) => {
      g.strokeStyle = tint;
      g.lineWidth = width;
      g.stroke(path);
    };
    trace(shape, 1.4, '#756dff29');
    trace(shape, 0.68, '#64b7ff4d');
    trace(shape, 0.28, ink);
    g.save();
    g.clip(shape);
    g.translate(.52,.68);
    trace(shape,.105,'#fff2bd9c');
    g.restore();
    if (detail) trace(new Path2D(detail), 0.19, ink);
    if (gild) {
      const filigree = new Path2D(gild);
      trace(filigree, 0.9, '#ffb65d2d');
      trace(filigree, 0.3, '#ffe6a9');
    }
    g.restore();
  }
}

export function createSkyArt() {
  const geometry = new T.PlaneGeometry(1, 1);
  const material = new T.ShaderMaterial({
    uniforms: { image: { value: null }, opacity: { value: 0 } },
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: T.AdditiveBlending,
    vertexShader: `
      varying vec2 tex;
      void main() {
        tex = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      varying vec2 tex;
      uniform sampler2D image;
      uniform float opacity;
      void main() {
        vec4 ink = texture2D(image, tex);
        gl_FragColor = vec4(ink.rgb, ink.a * opacity);
      }`,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.name = '星绘 · 艺术示意';
  mesh.renderOrder = -1;
  mesh.visible = false;
  let texture, frame, current;
  function draw(pattern, camera, fade) {
    mesh.visible = !!pattern && fade > 0;
    if (!mesh.visible) return;
    if (!texture) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1536;
      texture = new T.CanvasTexture(canvas);
      material.uniforms.image.value = texture;
    }
    if (current !== pattern) {
      frame = artFrame(pattern);
      drawIllustration(texture.image, pattern.id);
      texture.needsUpdate = true;
      mesh.quaternion.copy(frame.q);
      mesh.scale.setScalar((frame.span * field) / 100);
      current = pattern;
    }
    mesh.position.copy(camera.position).add(frame.offset);
    // Fade the engraving at extreme zoom so it never masks a faint host.
    const ratio = frame.span / (2 * Math.tan(T.MathUtils.degToRad(camera.fov / 2)));
    material.uniforms.opacity.value = fade * 0.65 * (1 - T.MathUtils.smoothstep(ratio, 2.2, 5));
    mesh.visible = material.uniforms.opacity.value > 0;
  }
  return {
    mesh,
    draw,
    dispose() {
      texture?.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}
