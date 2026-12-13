"use strict";

function createScene(canvas) {
  const ctx = canvas.getContext("2d", { alpha: false });
  const backdrop = document.createElement("canvas");
  const sky = backdrop.getContext("2d", { alpha: false });
  const drawDistance = 132;
  const frontZ = -12;
  let width, height, horizon, ground, laneWidth, unit, pixelRatio;

  function polygon(g, color, ...points) {
    g.beginPath();
    g.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) g.lineTo(points[i], points[i + 1]);
    g.closePath();
    g.fillStyle = color;
    g.fill();
  }

  function line(g, color, size, ...points) {
    g.beginPath();
    g.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) g.lineTo(points[i], points[i + 1]);
    g.strokeStyle = color;
    g.lineWidth = size;
    g.lineCap = "round";
    g.lineJoin = "round";
    g.stroke();
  }

  function circle(g, x, y, radius, color) {
    g.beginPath();
    g.arc(x, y, radius, 0, 2 * Math.PI);
    g.fillStyle = color;
    g.fill();
  }

  function rect(g, color, x, y, w, h) {
    g.fillStyle = color;
    g.fillRect(x, y, w, h);
  }

  function glow(g, x, y, radius, color) {
    const light = g.createRadialGradient(x, y, 0, x, y, radius);
    light.addColorStop(0, color);
    light.addColorStop(1, "transparent");
    circle(g, x, y, radius, light);
  }

  function project(lane, z) {
    const scale = 27 / (27 + z);
    return {
      x: width / 2 + lane * laneWidth * scale,
      y: horizon + (ground - horizon) * scale,
      scale
    };
  }

  function strip(g, color, left, right, near, far) {
    const a = project(left, near);
    const b = project(right, near);
    const c = project(right, far);
    const d = project(left, far);
    polygon(g, color, a.x, a.y, b.x, b.y, c.x, c.y, d.x, d.y);
  }

  function drawBuildings(layer, seed, color, lit) {
    function random() {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    }
    const base = horizon + height * (layer ? .073 : .039);
    for (let x = -6; x < width; ) {
      const w = width * (.065 + random() * .092);
      const h = Math.min(height * .24, width * (.105 + random() * .45));
      const y = base - h * (Math.abs(x + w / 2 - width / 2) < width * .12 ? .31 : 1);
      rect(sky, color, x, y, w, base - y);
      rect(sky, layer ? "#34415d" : "#6b5474", x + w * .07, y - 2, w * .73, 2);
      if (random() > .52) {
        rect(sky, color, x + w * .27, y - 8 * unit, w * .42, 8 * unit);
        rect(sky, color, x + w * .5, y - 19 * unit, Math.max(1, unit), 11 * unit);
        circle(sky, x + w * .5, y - 19 * unit, 1.3 * unit, "#ef9296");
      }
      const step = Math.max(6, Math.floor(w / 5));
      for (let wx = x + step; wx < x + w - step / 2; wx += step) {
        for (let wy = y + step; wy < base - step; wy += step) {
          if (random() > .60) rect(sky, lit[random() > .44 ? 0 : 1], wx, wy, step * .40, step * .23);
        }
      }
      x += w + 2;
    }
  }

  function paintBackdrop() {
    sky.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    const sunset = sky.createLinearGradient(0, 0, 0, height * .53);
    sunset.addColorStop(0, "#121530");
    sunset.addColorStop(.51, "#333158");
    sunset.addColorStop(.82, "#7b4e71");
    sunset.addColorStop(1, "#c28288");
    rect(sky, sunset, 0, 0, width, height);
    glow(sky, width * .51, horizon - 7, width * .43, "#ffae9462");
    for (let i = 0; i < 48; i++) {
      const x = ((i * 127 + 133) % 521) / 521 * width;
      const y = ((i * 61 + 29) % 293) / 293 * horizon * .91;
      circle(sky, x, y, (i % 5 === 0 ? 1.25 : .65) * unit, i % 4 === 0 ? "#ffd9b1b8" : "#e2d9ff7d");
    }
    const moon = { x: width * .74, y: horizon * .75, radius: width * .042 };
    glow(sky, moon.x, moon.y, moon.radius * 2.6, "#ffc4af77");
    circle(sky, moon.x, moon.y, moon.radius, "#ffd8bb");
    circle(sky, moon.x - moon.radius * .31, moon.y + moon.radius * .15, moon.radius * .24, "#eeb3ab");
    circle(sky, moon.x + moon.radius * .32, moon.y - moon.radius * .33, moon.radius * .17, "#eeb3ab");

    drawBuildings(0, 193, "#46415f", ["#be8b92", "#826994"]);
    drawBuildings(1, 23, "#242e49", ["#e6a783", "#66bcbf"]);
    rect(sky, "#121c30", 0, horizon + height * .063, width, height);
    const pavement = sky.createLinearGradient(0, horizon, 0, height);
    pavement.addColorStop(0, "#4e475d");
    pavement.addColorStop(.39, "#2a324f");
    pavement.addColorStop(1, "#161c35");
    strip(sky, "#23304b", -1.88, 1.88, frontZ, drawDistance);
    strip(sky, pavement, -1.48, 1.48, frontZ, drawDistance);
    for (const edge of [-1.52, 1.52]) {
      strip(sky, "#388e97", edge - .018, edge + .018, frontZ, drawDistance);
      strip(sky, "#85ded1", edge - .006, edge + .006, frontZ, drawDistance);
    }
    for (const lane of [-1, 0, 1]) {
      strip(sky, "#ffffff0b", lane - .35, lane - .32, frontZ, drawDistance);
      strip(sky, "#13192a37", lane + .32, lane + .37, frontZ, drawDistance);
    }
  }

  function resize(w, h) {
    width = w;
    height = h;
    pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    horizon = height * .355;
    ground = height * .74;
    laneWidth = width * .276;
    unit = Math.min(width / 390, height / 580);
    canvas.width = backdrop.width = Math.max(1, Math.round(width * pixelRatio));
    canvas.height = backdrop.height = Math.max(1, Math.round(height * pixelRatio));
    ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    paintBackdrop();
  }

  function drawTrack(distance) {
    for (let z = drawDistance - distance % 11; z > frontZ; z -= 11) {
      strip(ctx, "#8490ad25", -1.48, 1.48, z, z + .24);
      for (const edge of [-.5, .5]) strip(ctx, "#d4e4f38d", edge - .009, edge + .009, z, z + 4.1);
      for (const edge of [-1.59, 1.59]) strip(ctx, "#73f9df66", edge - .014, edge + .014, z, z + 1.9);
    }
    for (let z = drawDistance - distance % 20; z > frontZ; z -= 20) {
      for (const side of [-1, 1]) {
        const { x, y, scale } = project(side * 1.85, z);
        const s = scale * unit;
        const top = y - 105 * s;
        const lightX = x - side * 16 * s;
        line(ctx, "#4b5c77", 3.8 * s, x, y, x, top + 8 * s, lightX, top);
        glow(ctx, lightX, top, 18 * s, "#71ffe28c");
        line(ctx, "#97ffe3", 3.6 * s, lightX - 6 * s, top, lightX + 6 * s, top);
        rect(ctx, "#578f9e", x - 3 * s, y - 13 * s, 6 * s, 11 * s);
      }
    }
  }

  function drawCoin(x, y, s, time, item) {
    const spin = .36 + .64 * Math.abs(Math.cos(time * 5 + item.at * .15));
    const bright = item.value === 3 ? "#91fff1" : "#fff3ad";
    const center = item.value === 3 ? "#29c7b9" : "#e9a43c";
    ctx.save();
    ctx.translate(x, y - s * (29 + 4 * Math.sin(time * 5 + item.at)));
    ctx.scale(s * spin, s);
    glow(ctx, 0, 0, 22, item.value === 3 ? "#64fff474" : "#ffd87665");
    circle(ctx, 0, 1, 13, "#a85c3c");
    circle(ctx, 0, 0, 12, bright);
    circle(ctx, 0, 0, 9.2, center);
    polygon(ctx, bright, 0, -6.5, 4.8, 0, 0, 6.5, -4.8, 0);
    ctx.restore();
  }

  function drawBarrier() {
    rect(ctx, "#732c44", -30, -36, 60, 33);
    rect(ctx, "#ef7655", -29, -35, 58, 25);
    for (let x = -26; x <= 10; x += 12) {
      polygon(ctx, "#ffd18a", x, -12, x + 5, -12, x + 17, -33, x + 12, -33);
    }
    rect(ctx, "#ffeab0", -29, -37, 58, 3);
    rect(ctx, "#251d34", -29, -9, 58, 4);
    rect(ctx, "#9d3e51", -27, -6, 8, 6);
    rect(ctx, "#9d3e51", 19, -6, 8, 6);
  }

  function drawGate() {
    for (const x of [-35, 30]) {
      rect(ctx, "#133b54", x, -78, 5, 78);
      rect(ctx, "#59e1d8", x + 1, -65, 1.5, 59);
    }
    rect(ctx, "#1c6471", -35, -78, 70, 38);
    rect(ctx, "#2da6a5", -35, -78, 70, 5);
    rect(ctx, "#164657", -32, -70, 64, 25);
    for (const x of [-18, 0, 18]) {
      line(ctx, "#97fbe0", 2.5, x - 5, -60, x, -55, x + 5, -60);
      line(ctx, "#5adbc9", 2.5, x - 5, -54, x, -49, x + 5, -54);
    }
    rect(ctx, "#83fbe5", -35, -42, 70, 2);
  }

  function drawBlock() {
    polygon(ctx, "#463463", -30, -98, -19, -107, 35, -107, 30, -98);
    polygon(ctx, "#3b284a", 30, -98, 35, -107, 35, -10, 30, 0);
    rect(ctx, "#573955", -30, -98, 60, 98);
    rect(ctx, "#805473", -26, -94, 52, 88);
    rect(ctx, "#372b50", -22, -86, 44, 37);
    line(ctx, "#ffbd82", 3, -18, -57, 0, -77, 18, -57);
    line(ctx, "#ffbd82", 3, -16, -69, 0, -86, 16, -69);
    for (const y of [-42, -30, -18]) rect(ctx, "#5a3a61", -25, y, 50, 2);
    rect(ctx, "#e48285", -30, -97, 60, 3);
  }

  function drawItem(item, z, time) {
    const { x, y, scale } = project(item.lane, z);
    const s = unit * scale;
    if (item.type === "coin") {
      drawCoin(x, y, s, time, item);
      return;
    }
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    polygon(ctx, "#10142b9c", -36, 2, 39, 2, 49, 9, -28, 9);
    if (item.type === "barrier") drawBarrier();
    if (item.type === "gate") drawGate();
    if (item.type === "block") drawBlock();
    ctx.restore();
  }

  function limb(color, ...points) {
    line(ctx, "#11182d", 9, ...points);
    line(ctx, color, 5, ...points);
  }

  function drawRunner(player, distance, time, idle) {
    const { x, y } = project(player.lane, 0);
    const stride = Math.sin(distance * .84);
    const jump = player.height * 92;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(unit, unit);
    ctx.beginPath();
    ctx.ellipse(0, 1, player.slide ? 29 : 19, 5.5, 0, 0, Math.PI * 2);
    ctx.fillStyle = jump > 30 ? "#0e152c56" : "#0e152cb8";
    ctx.fill();
    ctx.translate(0, -jump + (idle ? Math.sin(time * 2) * 2 : 0));
    ctx.rotate(player.lean * .13);

    if (player.slide) {
      limb("#9fc9d9", 4, -10, 14, -5, 30, -4);
      limb("#e6f4f4", 2, -11, 17, -11, 26, -6);
      limb("#6aedd6", -20, -23, -8, -15, 5, -11);
      limb("#e6f4f4", -18, -22, -2, -23, 8, -18);
      circle(ctx, -24, -23, 10.5, "#11182d");
      circle(ctx, -24, -23, 7.5, "#f5faff");
      line(ctx, "#64e8d4", 3, -28, -24, -19, -22);
    } else {
      const step = idle ? .35 : stride;
      const leg = player.height > .12 ? 13 : 10 * step;
      const floor = player.height > .12 ? -8 : -1;
      const hip = (idle ? -37 : -37 + 3 * Math.abs(step));
      const shoulder = hip - 23;
      limb("#9fc9d9", 1, shoulder, 16, shoulder + 11, 11 + 5 * step, shoulder + 21);
      limb("#a8c6df", 1, hip, 10 - leg, hip + 20, 7 + leg, floor - Math.max(0, -leg));
      limb("#edf9ff", -2, hip, -11 + leg, hip + 19, -6 - leg, floor - Math.max(0, leg));
      limb("#eff6ff", -1, shoulder, -17, shoulder + 10, -13 - 5 * step, shoulder + 20);
      limb("#e1fbf6", 0, shoulder, 0, hip);
      rect(ctx, "#61f1d7", -7, shoulder + 3, 14, 14);
      rect(ctx, "#187d83", -4, shoulder + 6, 8, 3);
      circle(ctx, 0, shoulder - 12, 12.5, "#11182d");
      circle(ctx, 0, shoulder - 12, 9.3, "#f4fbff");
      line(ctx, "#60e8d3", 3, -8, shoulder - 13, 7, shoulder - 13);
    }
    ctx.restore();
  }

  function drawParticles(particles) {
    for (const p of particles) {
      const { x, y } = project(p.lane, 0);
      ctx.globalAlpha = Math.max(0, 1 - p.age / .44);
      circle(ctx, x + p.vx * p.age * unit, y - unit * (33 + p.vy * p.age - 130 * p.age ** 2),
        unit * p.size, p.color);
    }
    ctx.globalAlpha = 1;
  }

  function draw(state, time, idle) {
    if (!width || !height) return;
    ctx.drawImage(backdrop, 0, 0, width, height);
    drawTrack(state.distance);
    const visible = state.items
      .map(item => ({ item, z: item.at - state.distance }))
      .filter(({ z }) => z >= frontZ && z <= drawDistance)
      .sort((a, b) => b.z - a.z);
    for (const { item, z } of visible) if (z >= 0) drawItem(item, z, time);
    drawRunner(state.player, state.distance, time, idle);
    for (const { item, z } of visible) if (z < 0) drawItem(item, z, time);
    drawParticles(state.particles);
  }

  return { resize, draw, drawDistance };
}
