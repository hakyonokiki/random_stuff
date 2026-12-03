import { AmbientLight, Box3, Color, DirectionalLight, Group, PerspectiveCamera, Scene,
  Sphere, Vector3, WebGLRenderer } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import workerSource from './worker.generated.txt';

const viewport = document.getElementById('viewport');
const filename = document.getElementById('filename');
const status = document.getElementById('status');
const reset = document.getElementById('reset');
let renderer, controls, scene, camera, model, activeWorker, job = 0;
const loader = new GLTFLoader();
const workerUrl = URL.createObjectURL(new Blob([workerSource], {type:'application/javascript'}));

function inform(message, kind = '') {
  status.textContent = message;
  status.dataset.kind = kind;
}

function dispose(object) {
  object?.traverse(node => {
    node.geometry?.dispose();
    if (node.material) {
      for (const material of [].concat(node.material)) {
        for (const texture of Object.values(material)) if (texture?.isTexture) texture.dispose();
        material.dispose();
      }
    }
  });
}
function frame() {
  const size = viewport.getBoundingClientRect();
  const aspect = Math.max(0.1, size.width / Math.max(1, size.height));
  if (!renderer) return;
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
  renderer.setSize(size.width, size.height, false);
  draw();
}
function draw() { renderer.render(scene, camera); }

function resetView() {
  if (!model) return;
  const halfY = camera.fov * Math.PI / 360;
  const halfX = Math.atan(Math.tan(halfY) * camera.aspect);
  const distance = 1.12 / Math.sin(Math.min(halfX, halfY));
  controls.target.set(0, 0, 0);
  camera.position.copy(new Vector3(0.66, 1.25, 1.02).normalize().multiplyScalar(distance));
  controls.minDistance = 0.39;
  controls.maxDistance = Math.max(12, distance * 3);
  controls.update();
  draw();
}
function init() {
  if (renderer) return;
  renderer = new WebGLRenderer({antialias: true, powerPreference: 'low-power'});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  viewport.appendChild(renderer.domElement);
  renderer.domElement.addEventListener('webglcontextrestored', draw);
  scene = new Scene();
  scene.background = new Color('#0f141d');
  camera = new PerspectiveCamera(38, 1, 0.01, 100);
  camera.position.set(1, 2, 3);
  scene.add(new AmbientLight(0xcfdcff, 1.4));
  const key = new DirectionalLight(0xffeed9, 2.45);
  key.position.set(3, 5, 3);
  const fill = new DirectionalLight(0xbde2ff, 1.7);
  fill.position.set(-3, 2, -4);
  scene.add(key, fill);
  controls = new OrbitControls(camera, renderer.domElement);
  controls.enablePan = false;
  controls.addEventListener('change', draw);
  new ResizeObserver(frame).observe(viewport);
  reset.addEventListener('click', resetView);
  frame();
}

function preview(source, name) {
  const id = ++job;
  activeWorker?.terminate();
  activeWorker = null;
  filename.textContent = name;
  if (model) {
    scene.remove(model);
    dispose(model);
    model = null;
    reset.disabled = true;
    draw();
  }
  if (!source.trim()) { inform('Файл пуст.', 'error'); return; }
  inform('Построение модели…');
  try { init(); } catch (_) {
    inform('Для 3D нужен WebGL 2. Попробуй обновить Android System WebView.', 'error');
    return;
  }
  const worker = new Worker(workerUrl);
  activeWorker = worker;
  function clean() {
    clearTimeout(timer);
    worker.terminate();
    if (activeWorker === worker) activeWorker = null;
  }
  const timer = setTimeout(() => {
    clean();
    if (id === job) inform('Построение заняло слишком много времени.', 'error');
  }, 18000);
  worker.onerror = () => {
    clean();
    if (id === job) inform('Не удалось запустить движок Forma.', 'error');
  };
  worker.onmessage = async ({data}) => {
    clean();
    if (id !== job) return;
    if (data.error) { inform(data.error, 'error'); return; }
    try {
      const gltf = await loader.parseAsync(data.model, '');
      const asset = gltf.scene;
      if (id !== job) { dispose(asset); return; }
      const bounds = new Box3().setFromObject(asset);
      const sphere = bounds.getBoundingSphere(new Sphere());
      if (bounds.isEmpty() || !Number.isFinite(sphere.radius) || sphere.radius <= 0) {
        dispose(asset);
        throw new Error('В файле нет геометрии для просмотра.');
      }
      model = new Group();
      asset.position.sub(sphere.center);
      model.add(asset);
      model.scale.setScalar(1 / sphere.radius);
      scene.add(model);
      reset.disabled = false;
      resetView();
      inform(data.warning ? 'Геометрия не замкнута. Показано превью.' : 'Модель открыта.',
        data.warning ? 'warning' : 'success');
    } catch (error) {
      if (id === job) inform('Не удалось показать модель: ' + error.message, 'error');
    }
  };
  worker.postMessage({source});
}

window.openForma = (encoded, name) => {
  try {
    const bytes = Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
    preview(new TextDecoder('utf-8', {fatal:true}).decode(bytes), name);
  } catch (_) {
    job++;
    activeWorker?.terminate();
    filename.textContent = name;
    if (model) {
      scene.remove(model);
      dispose(model);
      model = null;
      reset.disabled = true;
      draw();
    }
    inform('Это не текстовый файл Forma в UTF-8.', 'error');
  }
};

fetch('demo.forma').then(response => {
  if (!response.ok) throw new Error();
  return response.text();
}).then(source => {
  if (!job) preview(source, 'Встроенный пример');
}).catch(() => { if (!job) inform('Открой файл .forma'); });
