const canvas = document.getElementById('model');
const context = canvas.getContext('2d');
const input = document.getElementById('product-url');
const poster = document.getElementById('poster');
const empty = document.getElementById('empty');
const details = document.getElementById('details');
const download = document.getElementById('download');
const rotate = document.getElementById('rotate');
let yaw = -0.58;
let drag = null;

function project([x, y, rawZ], width, height) {
  const depth = rawZ + 0.052;
  const rotatedX = x * Math.cos(yaw) + depth * Math.sin(yaw);
  const rotatedZ = depth * Math.cos(yaw) - x * Math.sin(yaw);
  const tilt = 0.30;
  const projectedY = y * Math.cos(tilt) - rotatedZ * Math.sin(tilt);
  const z = rotatedZ * Math.cos(tilt) + y * Math.sin(tilt);
  const scale = Math.min(width / 0.22, height / 0.155);
  const perspective = 1 / (1 - z * 1.5);
  return [width / 2 + rotatedX * scale * perspective, height * 0.47 - projectedY * scale * perspective, z];
}

function paint() {
  if (canvas.hidden || !context) return;
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (!width || !height) return;
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
  }
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.clearRect(0, 0, width, height);
  context.save();
  context.fillStyle = 'rgba(98, 73, 55, 0.12)';
  context.filter = 'blur(11px)';
  context.beginPath();
  context.ellipse(width * 0.50, height * 0.74, width * 0.29, height * 0.032, 0, 0, Math.PI * 2);
  context.fill();
  context.restore();

  const faces = FitsySampleMesh.faces.map(({ color, points }) => {
    const projected = points.map(point => project(point, width, height));
    const depth = projected.reduce((sum, point) => sum + point[2], 0) / 3;
    return { color, projected, depth };
  }).sort((a, b) => a.depth - b.depth);

  for (const face of faces) {
    const [a, b, c] = face.projected;
    const edge1 = b.map((value, index) => value - a[index]);
    const edge2 = c.map((value, index) => value - a[index]);
    const signedArea = edge1[0] * edge2[1] - edge1[1] * edge2[0];
    const material = FitsySampleMesh.materials[face.color];
    const shade = signedArea < 0 ? 1.16 : 0.86;
    const rgb = material.rgb.map(value => Math.min(255, Math.round(value * shade * 255)));
    context.fillStyle = 'rgba(' + [...rgb, material.alpha].join(',') + ')';
    context.beginPath();
    context.moveTo(a[0], a[1]);
    context.lineTo(b[0], b[1]);
    context.lineTo(c[0], c[1]);
    context.closePath();
    context.fill();
  }
}

function turn(change) {
  yaw += change;
  paint();
}

function show() {
  const result = FitsyPartnerPreview.resolve(input.value);
  const product = result.product;
  const modelReady = Boolean(product?.media === 'model3d' && context);
  document.getElementById('status').textContent = result.error ?? (modelReady ? 'Đã mở mẫu 3D.' : 'Đã mở ảnh sản phẩm mẫu.');
  canvas.hidden = !modelReady;
  rotate.hidden = !modelReady;
  poster.hidden = !product || modelReady;
  empty.hidden = Boolean(product);
  details.hidden = !product;
  download.hidden = !product?.model;
  if (!product) {
    document.getElementById('preview-title').textContent = 'Xem trước sản phẩm';
    document.getElementById('caption').textContent = 'Dữ liệu mẫu dùng để thử luồng liên kết.';
    return;
  }
  poster.src = product.poster;
  if (product.model) download.href = product.model;
  document.getElementById('sku').textContent = product.sku;
  document.getElementById('variant').textContent = product.color;
  document.getElementById('width').textContent = product.widthMm + ' mm';
  document.getElementById('source').textContent = product.provenance;
  document.getElementById('preview-title').textContent = product.name;
  document.getElementById('caption').textContent = modelReady
    ? 'Xem mẫu xoay 360°. Dùng nút mũi tên hoặc kéo để đổi góc. Bảng số đo dùng cho mẫu thử.'
    : 'Ảnh minh họa của mẫu. Số đo thật cần đối chiếu thông tin nhà bán.';
  yaw = -0.58;
  paint();
}

document.getElementById('product-form').addEventListener('submit', event => {
  event.preventDefault();
  show();
});
document.getElementById('sample').addEventListener('click', () => {
  input.value = FitsyPartnerPreview.sampleUrl;
  show();
});
document.getElementById('rotate-left').addEventListener('click', () => turn(-0.26));
document.getElementById('rotate-right').addEventListener('click', () => turn(0.26));
canvas.addEventListener('keydown', event => {
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
  event.preventDefault();
  turn(event.key === 'ArrowLeft' ? -0.18 : 0.18);
});
canvas.addEventListener('pointerdown', event => {
  if (drag) return;
  drag = { id: event.pointerId, x: event.clientX };
  canvas.setPointerCapture(event.pointerId);
});
canvas.addEventListener('pointermove', event => {
  if (drag?.id !== event.pointerId) return;
  turn((event.clientX - drag.x) * 0.012);
  drag.x = event.clientX;
});
canvas.addEventListener('lostpointercapture', () => { drag = null; });
new ResizeObserver(paint).observe(canvas);
