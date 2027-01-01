// The school building around the security points: light follows the mouse on the glass,
// and the roof edge bends like a string when the mouse touches it.
// With animations turned off on the computer, the light and the roof edge still follow the mouse, but nothing swings.
const calm = matchMedia("(prefers-reduced-motion:reduce)").matches;
const wall = document.querySelector(".security dl");

// The windows light up once, when they first come into view.
new IntersectionObserver((entries, observer) => {
  if (!entries.some((entry) => entry.isIntersecting)) return;
  observer.disconnect();
  wall.classList.add("seen");
  setTimeout(() => wall.classList.remove("seen"), 1600);
}, { threshold: 0.4 }).observe(wall);

/** Calls draw(seconds since the last frame) until it returns false. Returns the function that starts it. */
function animate(draw) {
  let last = 0;
  const frame = (now) => {
    const passed = Math.min(Math.max(now - last, 1), 40) / 1000;
    last = now;
    if (draw(passed)) requestAnimationFrame(frame); else last = 0;
  };
  return () => {
    if (last) return;
    last = performance.now();
    requestAnimationFrame(frame);
  };
}

// Light on the glass
const REACH = 120; // px around the mouse
const LIT = [150, 188, 248];
const windows = [...wall.querySelectorAll(".window")].map((svg) => ({
  svg,
  panes: [...svg.querySelectorAll("[class^=g]")].map((glass, i) => ({
    glass,
    x: 9 + 40 * (i % 6) + 20, // center, in the units of the drawing, which is 258 wide
    y: 42 * Math.floor(i / 6) + 21,
    color: getComputedStyle(glass).fill.match(/\d+/g).map(Number),
    light: 0,
  })),
}));
let lamp = null;
const shine = animate((passed) => {
  let lit = false;
  for (const { svg, panes } of windows) {
    const box = svg.getBoundingClientRect();
    const scale = box.width / 258;
    for (const pane of panes) {
      const distance = lamp ? Math.hypot(box.left + pane.x * scale - lamp.x, box.top + pane.y * scale - lamp.y) : Infinity;
      const goal = distance < REACH ? (1 - distance / REACH) ** 0.8 : 0;
      const before = pane.light;
      pane.light += (goal - pane.light) * (1 - Math.exp(-passed / (goal > pane.light ? 0.05 : 0.28)));
      if (pane.light < 0.01 && !goal) pane.light = 0;
      if (pane.light !== before) pane.glass.style.fill = pane.light ? `rgb(${pane.color.map((c, i) => Math.round(c + (LIT[i] - c) * pane.light))})` : "";
      lit ||= Math.abs(pane.light - goal) > 0.01;
    }
  }
  return lit;
});

// The roof edge
const roof = document.querySelector(".roof");
const [under, edge] = roof.querySelectorAll("path");
const still = [under.getAttribute("d"), edge.getAttribute("d")];
const curve = (from, middle, to) => (t) => (1 - t) ** 2 * from + 2 * t * (1 - t) * middle + t ** 2 * to;
const [top, bottom] = [curve(4, 58, 0), curve(18, 73, 14)]; // the same curves as in the page
const GRAB = 34; // px from the edge where the mouse catches it
const PULL = 40; // px it can be pulled before it slips away
const WIDTH = 150; // px on each side that bend with it
const string = { at: 0, bend: 0, speed: 0, held: false, goal: 0 };
const swing = animate((passed) => {
  if (string.held) {
    const before = string.bend;
    string.bend += (string.goal - string.bend) * (1 - Math.exp(-passed / 0.035));
    string.speed = (string.bend - before) / passed;
  } else if (calm) {
    string.bend *= Math.exp(-passed / 0.06);
    string.speed = 0;
  } else {
    for (let step = 0; step < 4; step++) { // a spring that loses its energy
      string.speed += (-620 * string.bend - 5.5 * string.speed) * passed / 4;
      string.bend += string.speed * passed / 4;
    }
  }
  const moving = string.held ? Math.abs(string.goal - string.bend) > 0.1 : Math.abs(string.bend) > 0.15 || Math.abs(string.speed) > 3;
  if (!moving && !string.held) {
    string.bend = string.speed = 0;
    under.setAttribute("d", still[0]);
    edge.setAttribute("d", still[1]);
    return false;
  }
  const { width, height } = roof.getBoundingClientRect();
  const points = Array.from({ length: 121 }, (_, i) => i / 120);
  const bent = points.map((t) => string.bend * Math.exp(-(((t - string.at) * width / WIDTH) ** 2)) * 80 / height);
  const line = (y) => points.map((t, i) => `${(1440 * t).toFixed(1)} ${(y(t) + bent[i]).toFixed(2)}`);
  const upper = line(top);
  under.setAttribute("d", `M${line((t) => top(t) + 7).join(" ")} 1440 80 0 80Z`);
  edge.setAttribute("d", `M${upper.join(" ")} ${line(bottom).reverse().join(" ")}Z`);
  return moving;
});

function touchRoof(x, y) {
  const box = roof.getBoundingClientRect();
  const at = (x - box.left) / box.width;
  const away = y - box.top - (top(at) + 7) * box.height / 80;
  if (string.held ? Math.abs(away) > PULL : Math.abs(away) > GRAB) {
    if (string.held) string.held = false;
    return;
  }
  if (!string.held && Math.abs(string.bend) < 1) string.at = at;
  string.held = true;
  string.at += (at - string.at) * 0.35;
  string.goal = away;
  swing();
}

let lifted; // a tap is shorter than the effect, so the effect stays a moment after the finger leaves
for (const type of ["pointermove", "pointerdown"]) {
  addEventListener(type, ({ clientX: x, clientY: y }) => {
    clearTimeout(lifted);
    const box = wall.getBoundingClientRect();
    const near = y > box.top - REACH && y < box.bottom + REACH;
    if (near || lamp) {
      lamp = near ? { x, y } : null;
      shine();
    }
    touchRoof(x, y);
    if (!string.held) swing();
  }, { passive: true });
}
const leave = () => {
  lamp = null;
  string.held = false;
  shine();
  swing();
};
for (const type of ["pointerup", "pointercancel"]) addEventListener(type, (event) => {
  if (event.pointerType !== "touch") return;
  clearTimeout(lifted);
  lifted = setTimeout(leave, 250);
});
document.documentElement.addEventListener("pointerleave", (event) => { if (event.pointerType !== "touch") leave(); });
