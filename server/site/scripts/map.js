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
