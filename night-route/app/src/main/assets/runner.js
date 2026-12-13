"use strict";

const ui = Object.fromEntries([...document.querySelectorAll("[id]")].map(node => [node.id, node]));
const scene = createScene(ui.scene);
const bestKey = "night-route-best-distance";
const step = 1 / 120;
const lanes = [-1, 0, 1];
const tips = {
  barrier: "Проведи вверх, чтобы перепрыгнуть барьер.",
  gate: "Проведи вниз, чтобы проскользнуть под воротами.",
  block: "Уйди на соседнюю полосу, чтобы обойти блок."
};

let mode = "menu";
let state;
let best = readBest();
let frame;
let previousTime;
let remainder = 0;
let swipe;

function readBest() {
  try {
    return Number(localStorage.getItem(bestKey)) || 0;
  } catch {
    return 0;
  }
}

function coin(lane, at, value = 1) {
  return { type: "coin", lane, at, value };
}

function newState(items, nextRow) {
  return {
    items, nextRow, distance: 0, coins: 0, time: 0, particles: [],
    player: { lane: 0, target: 0, height: 0, jumpLeft: 0, slide: 0, lean: 0 }
  };
}

function enterMenu() {
  state = newState([
    { type: "barrier", lane: -1, at: 21 },
    { type: "gate", lane: 1, at: 44 },
    coin(0, 12, 3), coin(0, 21), coin(0, 30), coin(-1, 52)
  ], 0);
  setMode("menu");
}

function start() {
  state = newState([
    coin(0, 15), coin(0, 22), coin(0, 28), coin(0, 34),
    { type: "barrier", lane: 0, at: 56 },
    coin(-1, 63), coin(-1, 69), coin(-1, 75, 3),
    { type: "gate", lane: -1, at: 98 },
    coin(1, 103), coin(1, 109), coin(1, 115),
    { type: "block", lane: 1, at: 139 }
  ], 169);
  updateHud();
  setMode("running");
}

function setMode(next) {
  cancelAnimationFrame(frame);
  previousTime = undefined;
  remainder = 0;
  swipe = undefined;
  mode = next;
  ui.menu.hidden = mode !== "menu";
  ui.paused.hidden = mode !== "paused";
  ui.results.hidden = mode !== "over";
  ui.hud.hidden = mode !== "running" && mode !== "paused";
  ui.hint.hidden = mode !== "running" || state.distance >= 145;
  scene.draw(state, state.time, mode === "menu");
  if (mode === "running" || (mode === "menu" && !document.hidden)) {
    frame = requestAnimationFrame(animate);
  }
}

function pause() {
  if (mode === "running") setMode("paused");
}

function finish(type) {
  const meters = Math.floor(state.distance);
  const record = meters > best;
  if (record) {
    best = meters;
    try {
      localStorage.setItem(bestKey, String(best));
    } catch {
      // The record is still available for the current session.
    }
  }
  ui["crash-tip"].textContent = tips[type];
  ui["result-distance"].textContent = meters + " м";
  ui["result-coins"].textContent = state.coins;
  ui.best.textContent = (record ? "Новый рекорд " : "Рекорд ") + best + " м";
  setMode("over");
}

function updateHud() {
  const distance = Math.floor(state.distance) + " м";
  if (ui.distance.textContent !== distance) ui.distance.textContent = distance;
  const coins = String(state.coins);
  if (ui.coins.textContent !== coins) ui.coins.textContent = coins;
  if (state.distance >= 145) ui.hint.hidden = true;
}

function pick(values) {
  return values[Math.floor(Math.random() * values.length)];
}

function generateRow() {
  const first = pick(lanes);
  const second = pick(lanes.filter(lane => lane !== first));
  const types = ["barrier", "gate", "block"];
  const at = state.nextRow;
  const occupied = [first];
  if (at > 260 && Math.random() < .47) occupied.push(second);
  for (const lane of occupied) {
    state.items.push({ type: pick(types), lane, at });
  }
  const route = pick(lanes.filter(lane => !occupied.includes(lane)));
  for (let offset = -10; offset <= 8; offset += 6) {
    state.items.push(coin(route, at + offset, Math.random() < .095 ? 3 : 1));
  }
  state.nextRow += 33 + Math.random() * 9;
}

function act(direction) {
  if (mode !== "running") return;
  const p = state.player;
  switch (direction) {
    case "left":
      p.target = Math.max(-1, p.target - 1);
      break;
    case "right":
      p.target = Math.min(1, p.target + 1);
      break;
    case "up":
      if (!p.jumpLeft && !p.slide) p.jumpLeft = .76;
      break;
    case "down":
      p.jumpLeft = 0;
      p.height = 0;
      p.slide = .81;
      break;
  }
}

function collect(item) {
  state.coins += item.value;
  for (let i = 0; i < (item.value === 3 ? 9 : 5); i++) {
    state.particles.push({
      lane: item.lane, age: 0, vx: (Math.random() - .5) * 145,
      vy: 33 + Math.random() * 111, size: 2 + Math.random() * 2,
      color: item.value === 3 ? "#91fff1" : "#ffd87c"
    });
  }
}

function update(dt) {
  state.time += dt;
  state.distance += Math.min(43, 22 + state.distance / 49) * dt;
  while (state.nextRow < state.distance + scene.drawDistance + 10) generateRow();
  const p = state.player;
  const delta = p.target - p.lane;
  p.lane += Math.sign(delta) * Math.min(Math.abs(delta), 6.4 * dt);
  p.lean += (Math.max(-1, Math.min(1, delta * 3)) - p.lean) * Math.min(1, dt * 13);
  p.slide = Math.max(0, p.slide - dt);
  p.jumpLeft = Math.max(0, p.jumpLeft - dt);
  p.height = p.jumpLeft ? Math.sin(Math.PI * p.jumpLeft / .76) : 0;

  state.items = state.items.filter(item => {
    const z = item.at - state.distance;
    if (z < -12) return false;
    if (item.type === "coin" && Math.abs(z) < 1.65 && Math.abs(item.lane - p.lane) < .38) {
      collect(item);
      return false;
    }
    return true;
  });
  for (const item of state.items) {
    if (item.type === "coin" || Math.abs(item.at - state.distance) >= 1.25
      || Math.abs(item.lane - p.lane) >= .53) continue;
    if (item.type === "barrier" && p.height >= .47) continue;
    if (item.type === "gate" && p.slide > 0) continue;
    finish(item.type);
    return;
  }
  for (const particle of state.particles) particle.age += dt;
  state.particles = state.particles.filter(particle => particle.age < .44);
}

function animate(time) {
  if (mode === "menu") {
    scene.draw(state, time / 1000, true);
    frame = requestAnimationFrame(animate);
    return;
  }
  if (mode !== "running") return;
  if (previousTime !== undefined) remainder += Math.min(.067, (time - previousTime) / 1000);
  previousTime = time;
  while (remainder >= step && mode === "running") {
    remainder -= step;
    update(step);
  }
  if (mode !== "running") return;
  updateHud();
  scene.draw(state, state.time, false);
  frame = requestAnimationFrame(animate);
}

function resize() {
  const { width, height } = ui.game.getBoundingClientRect();
  if (!width || !height) return;
  scene.resize(width, height);
  scene.draw(state, state.time, mode === "menu");
}

function handleSwipe(event) {
  if (!swipe || swipe.id !== event.pointerId) return;
  const dx = event.clientX - swipe.x;
  const dy = event.clientY - swipe.y;
  const threshold = event.pointerType === "mouse" ? 15 : 23;
  if (Math.max(Math.abs(dx), Math.abs(dy)) < threshold) return;
  swipe = undefined;
  if (Math.abs(dx) > Math.abs(dy)) {
    act(dx > 0 ? "right" : "left");
  } else {
    act(dy > 0 ? "down" : "up");
  }
}

ui.game.addEventListener("pointerdown", event => {
  if (mode !== "running" || !event.isPrimary || event.button !== 0 || event.target.closest("button")) return;
  swipe = { id: event.pointerId, x: event.clientX, y: event.clientY };
  if (event.pointerType === "mouse") ui.game.setPointerCapture(event.pointerId);
});
ui.game.addEventListener("pointermove", handleSwipe);
ui.game.addEventListener("pointerup", event => {
  handleSwipe(event);
  if (swipe?.id === event.pointerId) swipe = undefined;
});
ui.game.addEventListener("pointercancel", event => {
  if (swipe?.id === event.pointerId) swipe = undefined;
});

const keys = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down", " ": "up" };
window.addEventListener("keydown", event => {
  if (mode === "running" && keys[event.key]) {
    event.preventDefault();
    if (!event.repeat) act(keys[event.key]);
  }
  if (event.key === "Escape" && !event.repeat) window.handleAndroidBack();
});
window.handleAndroidBack = () => {
  if (mode === "menu") return false;
  if (mode === "running") pause();
  else if (mode === "paused") setMode("running");
  else enterMenu();
  return true;
};

ui.start.addEventListener("click", start);
ui.retry.addEventListener("click", start);
ui.pause.addEventListener("click", pause);
ui.resume.addEventListener("click", () => setMode("running"));
ui["pause-menu"].addEventListener("click", enterMenu);
ui["results-menu"].addEventListener("click", enterMenu);
window.addEventListener("androidpause", pause);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    pause();
    if (mode === "menu") cancelAnimationFrame(frame);
  } else if (mode === "menu") {
    setMode("menu");
  }
});

enterMenu();
resize();
new ResizeObserver(resize).observe(ui.game);
