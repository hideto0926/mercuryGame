// ヒーロー：Three.js の MarchingCubes で、くっついては分かれる水銀の塊を描く。
// ・ポインタ（スマホは指）の方へ塊が寄っていく
// ・クリック / タップで飛び散り、少しすると戻って一つにまとまる
// ・スクロールで塊がほどけ、粒になって沈む
import * as THREE from 'three';
import { MarchingCubes } from 'three/addons/objects/MarchingCubes.js';

const canvas = document.getElementById('hero-gl');
const hero = document.querySelector('.hero');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
} catch (e) {
  document.documentElement.classList.add('no-webgl');
  throw e;
}
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
camera.position.set(0, 0, 10);

// --- 映り込み用の環境（暗い部屋に細長い照明。水銀は映り込みがすべて） ---
function makeEnv() {
  const env = new THREE.Scene();
  const room = new THREE.Mesh(
    new THREE.SphereGeometry(20, 48, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: {},
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec3 vP;
        void main(){
          float y = vP.y;
          vec3 floorC = vec3(0.015,0.02,0.025);
          vec3 horizon = vec3(0.32,0.38,0.42);
          vec3 sky = vec3(0.06,0.09,0.11);
          vec3 c = y < 0. ? mix(horizon*0.5, floorC, smoothstep(0.,0.5,-y)) : mix(horizon, sky, smoothstep(0.,0.6,y));
          gl_FragColor = vec4(c,1.);
        }`
    })
  );
  env.add(room);
  const strip = (w, h, x, y, z, col, s) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(s), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); env.add(m);
  };
  strip(14, 1.2, 0, 9, 6, '#ffffff', 6);      // 上の細長い照明
  strip(1.0, 10, -10, 2, 3, '#ffffff', 3.5);  // 左の縦照明
  strip(1.0, 10, 10, -1, -4, '#8fc3d8', 4);   // 右奥：スチールブルー
  strip(8, 3, 0, -2, -12, '#2e5a70', 2.5);    // 背面のにじみ
  strip(3, 3, 7, 6, 8, '#ffffff', 2);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const tex = pmrem.fromScene(env, 0.02).texture;
  pmrem.dispose();
  return tex;
}
scene.environment = makeEnv();

const material = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.04, vertexColors: true });
const RES = innerWidth < 700 ? 40 : 52;
const blob = new MarchingCubes(RES, material, false, true, 90000);
blob.isolation = 80;
scene.add(blob);

// --- 粒 ---
const SILVER = new THREE.Color(1, 1, 1);
const balls = [];
function addBall(x, y, z, s, vx = 0, vy = 0, vz = 0, life = Infinity) {
  balls.push({ p: new THREE.Vector3(x, y, z), v: new THREE.Vector3(vx, vy, vz), s, s0: s, life, home: new THREE.Vector3(x, y, z), phase: Math.random() * 6.28 });
}
const CORE = 9;
for (let i = 0; i < CORE; i++) {
  const a = (i / CORE) * Math.PI * 2;
  addBall(0.5 + Math.cos(a) * 0.12, 0.5 + Math.sin(a) * 0.1, 0.5 + Math.sin(a * 2) * 0.06, 0.2 + Math.random() * 0.16);
}

// --- 入力 ---
const pointer = new THREE.Vector2(0, 0), pointerT = new THREE.Vector2(0, 0);
let pointerActive = false;
addEventListener('pointermove', (e) => {
  pointerT.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  pointerActive = true;
}, { passive: true });

function splash(nx, ny) {
  const cx = 0.5 + nx * 0.18, cy = 0.5 + ny * 0.18;
  for (let i = 0; i < 10; i++) {
    const a = Math.random() * Math.PI * 2, sp = 0.012 + Math.random() * 0.018;
    addBall(cx, cy, 0.5, 0.05 + Math.random() * 0.07, Math.cos(a) * sp, Math.sin(a) * sp, (Math.random() - 0.5) * 0.01, 3 + Math.random() * 2);
  }
  // 中心の粒も少し弾く
  for (let i = 0; i < CORE; i++) { const b = balls[i]; b.v.x += (b.p.x - cx) * 0.06; b.v.y += (b.p.y - cy) * 0.06; }
}
hero.addEventListener('click', (e) => {
  if (e.target.closest('a,button')) return;
  const r = canvas.getBoundingClientRect();
  splash(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
});
window.mercurySplash = () => splash((Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.4);

let scrollK = 0;
addEventListener('scroll', () => { scrollK = Math.min(1, scrollY / (innerHeight * 0.9)); }, { passive: true });

// --- 大きさ ---
function resize() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  const narrow = w / h < 1;
  blob.scale.setScalar(narrow ? 2.1 : 2.7);
  blob.position.set(narrow ? 0 : 1.7, narrow ? 1.1 : 0.05, 0);
}
addEventListener('resize', resize);
resize();

// --- 毎フレーム ---
let visible = true;
new IntersectionObserver((es) => { visible = es[0].isIntersecting; }).observe(hero);

const clock = new THREE.Clock();
const tmp = new THREE.Vector3();
function frame() {
  requestAnimationFrame(frame);
  if (!visible) { clock.getDelta(); return; }
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;
  const k = reduce ? 0.25 : 1;

  if (!pointerActive) pointerT.set(Math.sin(t * 0.4) * 0.5, Math.cos(t * 0.33) * 0.35);
  pointer.lerp(pointerT, 0.06);

  // ポインタの方へ寄せる中心（盤を傾けるイメージ）
  const center = tmp.set(0.5 + pointer.x * 0.1, 0.5 + pointer.y * 0.1 - scrollK * 0.12, 0.5);

  for (let i = balls.length - 1; i >= 0; i--) {
    const b = balls[i];
    if (i < CORE) {
      const wob = 0.07 * (1 + scrollK * 1.6);
      const hx = center.x + Math.cos(t * 0.7 * k + b.phase) * wob * Math.sin(b.phase * 3);
      const hy = center.y + Math.sin(t * 0.9 * k + b.phase * 1.3) * wob;
      const hz = 0.5 + Math.cos(t * 0.6 * k + b.phase * 2) * 0.06;
      b.v.x += (hx - b.p.x) * 0.9 * dt; b.v.y += (hy - b.p.y) * 0.9 * dt; b.v.z += (hz - b.p.z) * 0.9 * dt;
      b.v.multiplyScalar(0.94);
    } else {
      // 飛び散った粒：少し飛んでから中心に引き戻され、くっつく
      b.life -= dt;
      const pull = b.life < 2.5 ? 1.6 : 0.25;
      b.v.x += (center.x - b.p.x) * pull * dt; b.v.y += (center.y - b.p.y) * pull * dt; b.v.z += (0.5 - b.p.z) * pull * dt;
      b.v.multiplyScalar(0.965);
      if (b.life < 0.6) b.s = b.s0 * Math.max(0, b.life / 0.6);
      if (b.life <= 0) { balls.splice(i, 1); continue; }
    }
    b.p.addScaledVector(b.v, 60 * dt);
    b.p.x = THREE.MathUtils.clamp(b.p.x, 0.12, 0.88);
    b.p.y = THREE.MathUtils.clamp(b.p.y, 0.12, 0.88);
    b.p.z = THREE.MathUtils.clamp(b.p.z, 0.2, 0.8);
  }

  blob.reset();
  for (const b of balls) blob.addBall(b.p.x, b.p.y, b.p.z, b.s * (1 - scrollK * 0.35), 12, SILVER);
  blob.update();

  blob.rotation.y = pointer.x * 0.35 + Math.sin(t * 0.2) * 0.15;
  blob.rotation.x = -pointer.y * 0.25;
  renderer.render(scene, camera);
}
frame();
document.documentElement.classList.add('gl-ready');
