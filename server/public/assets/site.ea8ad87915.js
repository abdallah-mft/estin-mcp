"use strict";
(() => {
// The mouse uncovers a woven pattern inside the big title, and the trail closes behind it.
// On a touch screen, each tap opens the pattern wider, and the tap after the last one closes it.
const hero = document.querySelector(".hero");
const title = hero.querySelector("h1");
let layers = []; // the pattern of each word, added at the first touch: it is a third of the page
const RADIUS = 125; // px, for a size of 1
const SOLID = 0.55; // part of the radius that is fully open
const TAPS = [0.22, 0.4, 1]; // part of the title that is open after each tap
const LIFE = matchMedia("(prefers-reduced-motion:reduce)").matches ? 0 : 850; // ms that a point of the trail stays open
let target = null; // where the opening goes: { x, y, size, trail }, or null to close it
let head = null; // the opening itself: { x, y, size }
let trail = [];
let taps = 0;
let last = 0; // time of the last frame, or 0 when nothing moves

function addPattern() {
  const [cuts, ...patterns] = document.getElementById("weave").content.cloneNode(true).children;
  hero.append(cuts);
  title.querySelectorAll(".word").forEach((word, i) => word.append(patterns[i]));
  layers = patterns;
}

function frame(now) {
  const passed = Math.min(now - last, 50);
  last = now;
  let moving = false;
  if (head) {
    if (target) {
      const follow = 1 - Math.exp(-passed / 55);
      head.x += (target.x - head.x) * follow;
      head.y += (target.y - head.y) * follow;
    }
    const size = target?.size ?? 0;
    head.size += (size - head.size) * (1 - Math.exp(-passed / 130));
    moving = Math.abs(size - head.size) > 0.004 || (target && Math.hypot(target.x - head.x, target.y - head.y) > 0.2);
    const point = trail.at(-1);
    if (target?.trail && (!point || Math.hypot(point.x - head.x, point.y - head.y) > 26)) trail.push({ x: head.x, y: head.y, size: head.size, at: now });
    if (!target && head.size < 0.02) head = null;
  }
  trail = trail.filter((point) => now - point.at < LIFE);

  const openings = trail.map((point) => ({ ...point, size: point.size * (1 - (now - point.at) / LIFE) ** 0.6 }));
  if (head) openings.push(head);
  const boxes = layers.map((layer) => layer.getBoundingClientRect());
  layers.forEach((layer, i) => {
    const box = boxes[i];
    const near = openings.filter(({ x, y, size }) => {
      const dx = Math.max(box.left - x + scrollX, 0, x - scrollX - box.right);
      const dy = Math.max(box.top - y + scrollY, 0, y - scrollY - box.bottom);
      return Math.hypot(dx, dy) < size * RADIUS;
    });
    const mask = near.map(({ x, y, size }) =>
      `radial-gradient(circle ${(size * RADIUS).toFixed(1)}px at ${(x - scrollX - box.left).toFixed(1)}px ${(y - scrollY - box.top).toFixed(1)}px,#000 ${SOLID * 100}%,transparent)`);
    layer.style.maskImage = mask.join(",");
    layer.style.visibility = mask.length ? "visible" : "";
  });
  if (moving || trail.length) requestAnimationFrame(frame); else last = 0;
}

function go(to) {
  target = to;
  if (to) head ??= { x: to.x, y: to.y, size: 0 };
  if (!layers.length) addPattern();
  if (!last && head) {
    last = performance.now();
    requestAnimationFrame(frame);
  }
}

let touch = false; // whether the last press came from a finger
hero.addEventListener("pointerdown", (event) => { touch = event.pointerType === "touch"; });
hero.addEventListener("pointermove", (event) => {
  if (event.pointerType === "touch") return;
  taps = 0;
  go({ x: event.pageX, y: event.pageY, size: 1, trail: true });
});
hero.addEventListener("pointerleave", (event) => { if (event.pointerType !== "touch") go(null); });

title.addEventListener("click", ({ pageX: x, pageY: y }) => {
  if (!touch) return;
  if (taps === TAPS.length) {
    taps = 0;
    go(null);
    return;
  }
  const box = title.getBoundingClientRect();
  const farthest = Math.hypot(Math.max(x - scrollX - box.left, box.right - x + scrollX), Math.max(y - scrollY - box.top, box.bottom - y + scrollY));
  const whole = farthest / RADIUS / SOLID;
  go({ x, y, size: whole * TAPS[taps] });
  taps += 1;
});
})();
(() => {
for (const button of document.querySelectorAll("[data-copy]")) {
  const text = button.querySelector("span");
  const label = text.textContent;
  let timer;
  button.addEventListener("click", async () => {
    const element = document.getElementById(button.dataset.copy);
    let done = true;
    try {
      await navigator.clipboard.writeText(element.textContent);
    } catch {
      // Older browsers, or permission refused: select the text so Ctrl+C works.
      const range = document.createRange();
      range.selectNodeContents(element);
      getSelection().removeAllRanges();
      getSelection().addRange(range);
      done = document.execCommand("copy");
    }
    text.textContent = done ? "Copied" : "Press Ctrl+C";
    clearTimeout(timer);
    timer = setTimeout(() => { text.textContent = label; }, 3000);
  });
}

// Pick an app in the strip: its steps show below. Without this script, the steps of every app are listed.
const panels = document.querySelector(".panels");
function pick(id) {
  if (!id || document.getElementById(id)?.parentElement !== panels) return false;
  for (const panel of panels.children) panel.hidden = panel.id !== id;
  for (const link of document.querySelectorAll(".sockets a")) {
    if (link.hash === `#${id}`) link.setAttribute("aria-current", "true"); else link.removeAttribute("aria-current");
  }
  return true;
}
if (!pick(location.hash.slice(1))) pick("claude");
document.addEventListener("click", (event) => {
  const link = event.target.closest('a[href^="#"]');
  if (link && pick(link.hash.slice(1))) event.preventDefault();
});
})();
(() => {
// The animated demo: it plays by itself, and the step buttons jump. Nothing here copies, signs in or downloads.
// The numbers are [start, length] of each sound in demo.mp3.
const CLIPS = {"click": [0, 0.13], "pop": [0.3, 0.14], "paper": [0.6, 0.18], "key": [0.9, 0.064], "tick": [1.1, 0.25], "success": [1.5, 0.665], "whoosh_s": [2.7, 0.45], "unlock": [3.3, 0.27], "land": [4.2, 0.19] };

// Every pause and movement is divided by this. The matching CSS times are in style.css.
const SPEED = 1.79;

const demo = document.getElementById("demo");
const find = (selector) => demo.querySelector(selector);
const stage = find(".stage");
const pointer = find(".hint");
const calm = matchMedia("(prefers-reduced-motion:reduce)");
const stepButtons = [...demo.querySelectorAll(".steps-nav button")];

// Sound is off until asked for: browsers block it before a click anyway.
const soundButton = find(".sound");
let soundOn = false;
let audio, clips;
async function loadSound() {
  audio ??= new AudioContext();
  audio.resume();
  if (clips) return;
  const response = await fetch("demo.mp3");
  clips = await audio.decodeAudioData(await response.arrayBuffer());
}
function play(name, volume = 1) {
  if (!soundOn || !clips) return;
  const source = audio.createBufferSource();
  const gain = audio.createGain();
  source.buffer = clips;
  gain.gain.value = volume * 0.6;
  source.connect(gain).connect(audio.destination);
  source.start(0, ...CLIPS[name]);
}
soundButton.addEventListener("click", () => {
  soundOn = !soundOn;
  soundButton.setAttribute("aria-pressed", soundOn);
  soundButton.querySelector("span").textContent = soundOn ? "Sound on" : "Sound off";
  if (soundOn) loadSound().then(() => play("pop")).catch(() => {});
});

// Time stands still while paused, off screen or in a background tab.
let paused = calm.matches;
let inView = false;
let run = 0;
class Stopped extends Error {}
const pauseButton = find(".pause");
function setPaused(value) {
  paused = value;
  pauseButton.classList.toggle("paused", paused);
  pauseButton.querySelector("span").textContent = paused ? "Play" : "Pause";
}
pauseButton.addEventListener("click", () => setPaused(!paused));
new IntersectionObserver(([entry]) => { inView = entry.isIntersecting; }, { threshold: 0.35 }).observe(stage);

function clock(mine) {
  return async (ms) => {
    let left = ms / SPEED;
    do {
      const start = performance.now();
      await new Promise((resolve) => setTimeout(resolve, Math.min(Math.max(left, 0), 60)));
      if (mine !== run) throw new Stopped();
      if (!paused && inView && !document.hidden) left -= performance.now() - start;
    } while (left > 0);
  };
}

const on = (selector, value = true) => demo.querySelectorAll(selector).forEach((element) => element.classList.toggle("on", value));
const move = (element, frames, options) => (calm.matches ? null : element.animate(frames, { ...options, duration: options.duration / SPEED }));
const tell = (text) => { find(".say").textContent = text; };
function mark(step) {
  stepButtons.forEach((button, i) => {
    if (i === step) button.setAttribute("aria-current", "step"); else button.removeAttribute("aria-current");
  });
}

// The drawn mouse goes to a button and clicks it.
async function click(wait, selector) {
  const target = find(selector);
  const box = target.getBoundingClientRect();
  const home = stage.getBoundingClientRect();
  pointer.style.transform = `translate(${box.right - home.left - Math.min(44, box.width * 0.2)}px,${box.top - home.top + box.height * 0.55}px)`;
  pointer.classList.add("on");
  await wait(750);
  target.classList.add("hot");
  await wait(220);
  const tap = [{ scale: 1 }, { scale: 0.86 }, { scale: 1 }];
  move(pointer.firstElementChild, tap, { duration: 180 });
  move(target, [{ scale: 1 }, { scale: 0.97 }, { scale: 1 }], { duration: 180 });
  play("click");
  await wait(200);
  target.classList.remove("hot");
}

async function type(wait, selector) {
  const code = find(selector + " code");
  const text = code.dataset.text ??= code.textContent;
  code.textContent = "";
  on(selector);
  for (let i = 1; i <= text.length; i++) {
    code.textContent = text.slice(0, i);
    if (i % 3 === 1) play("key", 0.8);
    await wait(17);
  }
}
function clear(step) {
  on(".pane,.view,.result,.asks span,.field p", false);
  demo.querySelectorAll(".hot").forEach((element) => element.classList.remove("hot"));
  pointer.classList.remove("on");
  mark(step);
}

const scenes = [
  async function copyIt(wait) {
    clear(0);
    on(".p-copy");
    find(".do-copy span").textContent = "Copy the address";
    tell("Copy one address.");
    await wait(1000);
    await click(wait, ".do-copy");
    find(".do-copy span").textContent = "Copied";
    play("success");
    await wait(1300);
  },
  async function addIt(wait) {
    clear(1);
    on(".p-app");
    play("whoosh_s");
    tell("Add it to Claude, ChatGPT or another app.");
    await wait(900);
    await type(wait, ".f-name");
    await wait(300);
    on(".f-url");
    play("paper");
    await wait(800);
    await click(wait, ".do-add");
    play("success");
    await wait(700);
  },
  async function signIn(wait) {
    clear(2);
    on(".p-web,.v-consent");
    play("whoosh_s");
    tell("Your browser opens. Sign in once.");
    await wait(1300);
    await click(wait, ".do-continue");
    on(".v-consent", false);
    on(".v-account");
    play("pop");
    tell("It never sees your password.");
    await wait(1000);
    await click(wait, ".do-account");
    pointer.classList.remove("on");
    on(".v-account", false);
    on(".v-done");
    play("unlock");
    await wait(250);
    play("success");
    tell("That is the whole setup.");
    await wait(2000);
  },
  async function ask(wait) {
    clear(3);
    on(".p-ask");
    tell("Now just ask.");
    await wait(900);
    const answers = [
      ["sort", "It explains with our course.", 4],
      ["exam", "It finds past exams and corrections.", 2],
      ["pca", "It checks your work.", 5],
    ];
    for (const [name, text, ticks] of answers) {
      await click(wait, `[data-answer=${name}]`);
      on(".result,.asks span", false);
      on(`[data-answer=${name}]`);
      tell(text);
      await wait(350);
      play("land");
      on(`.${name}`);
      for (let i = 0; i < ticks; i++) { await wait(230); play("tick", 0.7); }
      play("success");
      await wait(2400);
    }
  },
];

async function start(step) {
  const wait = clock(++run);
  try {
    for (let i = step; ; i = (i + 1) % scenes.length) await scenes[i](wait);
  } catch (error) {
    if (!(error instanceof Stopped)) throw error;
  }
}
stepButtons.forEach((button, i) => button.addEventListener("click", () => {
  setPaused(false);
  play("pop");
  start(i);
}));

demo.closest(".how").classList.add("live");
demo.hidden = false;
setPaused(paused);
start(0);
})();
(() => {
// The map of the service: three routes, played one after the other. The buttons jump to a route.
// With animations turned off on the computer, each route is shown whole and nothing moves until Play is pressed.
const map = document.getElementById("map");
const board = map.querySelector(".board");
const wires = [...map.querySelectorAll(".wires .wire")];
const packet = map.querySelector(".packet");
const named = (name) => map.querySelector(`[data-box=${name}]`);
const buttons = [...map.querySelectorAll(".steps-nav button")];
const routes = [...map.querySelectorAll(".route")].map((list) => ({
  list,
  steps: [...list.querySelectorAll("li")],
  path: list.dataset.path.split(" ").map(named),
  stops: list.dataset.stops.split(" ").map(Number), // where on the path each step happens
}));

/** The line between two boxes, from the edge of the first to the edge of the second. */
function between(a, b) {
  const [p, q] = [a, b].map((box) => ({ left: box.offsetLeft, top: box.offsetTop, right: box.offsetLeft + box.offsetWidth, bottom: box.offsetTop + box.offsetHeight }));
  const middle = (from, to) => (Math.max(...from) + Math.min(...to)) / 2;
  if (p.right <= q.left || q.right <= p.left) {
    const y = middle([p.top, q.top], [p.bottom, q.bottom]);
    return p.right <= q.left ? [p.right, y, q.left, y] : [p.left, y, q.right, y];
  }
  const x = middle([p.left, q.left], [p.right, q.right]);
  return p.bottom <= q.top ? [x, p.bottom, x, q.top] : [x, p.top, x, q.bottom];
}
const wireOf = (a, b) => wires.find(({ dataset }) => [a, b].every((box) => dataset.ends.split(" ").includes(box.dataset.box)));
new ResizeObserver(() => {
  for (const wire of wires) {
    const [x1, y1, x2, y2] = between(...wire.dataset.ends.split(" ").map(named));
    wire.setAttribute("d", `M${x1} ${y1}L${x2} ${y2}`);
  }
}).observe(board);

// Time stands still while paused, off screen or in a background tab.
let paused = matchMedia("(prefers-reduced-motion:reduce)").matches;
let inView = false;
let run = 0;
new IntersectionObserver(([entry]) => { inView = entry.isIntersecting; }, { threshold: 0.3 }).observe(board);
class Stopped extends Error {}

/** Calls draw(0 to 1) during this many milliseconds. */
async function during(ms, mine, draw = () => {}) {
  let spent = 0;
  let last = performance.now();
  while (spent < ms) {
    const now = await new Promise(requestAnimationFrame);
    if (mine !== run) throw new Stopped();
    if (!paused && inView) spent += Math.min(Math.max(now - last, 0), 50);
    last = now;
    draw(Math.min(spent / ms, 1));
  }
}

function open(route) {
  routes.forEach(({ list }, i) => {
    list.classList.toggle("on", list === route.list);
    if (list === route.list) buttons[i].setAttribute("aria-current", "true"); else buttons[i].removeAttribute("aria-current");
  });
  for (const lit of map.querySelectorAll(".lit, .now")) lit.classList.remove("lit", "now");
  for (const old of map.querySelectorAll(".badges")) old.replaceChildren();
  route.stops.forEach((stop, i) => {
    const badge = document.createElement("b");
    badge.textContent = i + 1;
    route.path[stop].querySelector(".badges").append(badge);
  });
  packet.classList.remove("on");
}

/** The whole route at once. */
function still(route) {
  open(route);
  map.classList.remove("playing");
  route.path.forEach((box, i) => {
    box.classList.add("lit");
    if (i) wireOf(route.path[i - 1], box).classList.add("lit");
  });
}

async function play(route, mine) {
  open(route);
  map.classList.add("playing");
  for (const [i, box] of route.path.entries()) {
    if (i) {
      const from = route.path[i - 1];
      wireOf(from, box).classList.add("lit");
      packet.classList.add("on");
      await during(520, mine, (t) => {
        const [x1, y1, x2, y2] = between(from, box);
        const eased = t * t * (3 - 2 * t);
        packet.setAttribute("transform", `translate(${x1 + (x2 - x1) * eased} ${y1 + (y2 - y1) * eased})`);
      });
      packet.classList.remove("on");
    }
    box.classList.add("lit");
    for (const [step, stop] of route.stops.entries()) {
      if (stop !== i) continue;
      route.steps.forEach((item, n) => item.classList.toggle("now", n === step));
      await during(1700, mine);
    }
  }
  await during(1300, mine);
}

async function start(index) {
  const mine = ++run;
  try {
    for (let i = index; ; i = (i + 1) % routes.length) await play(routes[i], mine);
  } catch (error) {
    if (!(error instanceof Stopped)) throw error;
  }
}

const pauseButton = map.querySelector(".pause");
function setPaused(value) {
  paused = value;
  pauseButton.classList.toggle("paused", paused);
  pauseButton.querySelector("span").textContent = paused ? "Play" : "Pause";
}
const current = () => buttons.findIndex((button) => button.hasAttribute("aria-current"));
pauseButton.addEventListener("click", () => {
  setPaused(!paused);
  if (!paused && !map.classList.contains("playing")) start(current());
});
buttons.forEach((button, i) => button.addEventListener("click", () => {
  if (!paused) return start(i);
  run++; // paused: show the route without playing it
  still(routes[i]);
}));

map.classList.add("live");
map.querySelector(".demo-top").hidden = false;
setPaused(paused);
if (paused) still(routes[0]); else start(0);
})();
(() => {
// Sends the feedback without leaving the page.
const form = document.querySelector("#feedback form");
const sent = form.querySelector(".sent");
const send = form.querySelector("button");
form.addEventListener("submit", async (event) => {
  event.preventDefault();
  send.disabled = true;
  sent.textContent = "Sending...";
  try {
    const response = await fetch(form.action, { method: "POST", headers: { Accept: "application/json" }, body: new FormData(form) });
    const { title, detail } = await response.json();
    sent.textContent = `${title}. ${detail}`;
    if (response.ok) form.reset();
  } catch {
    sent.textContent = "Not sent. Check your connection and try again.";
  }
  send.disabled = false;
});

// Every feedback link opens the form.
const box = form.closest("details");
box.addEventListener("toggle", () => { if (box.open) form.elements.kind.focus({ preventScroll: true }); });
const openForm = () => { if (location.hash === "#feedback") box.open = true; };
addEventListener("hashchange", openForm);
document.querySelectorAll('a[href="#feedback"]').forEach((link) => link.addEventListener("click", () => { box.open = true; }));
openForm();
})();
(() => {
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
})();
