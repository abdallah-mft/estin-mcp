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
