// The mouse uncovers a woven pattern inside the big title. The trail closes behind it.
const hero = document.querySelector(".hero");
const layers = [...hero.querySelectorAll(".weave")];
const RADIUS = 125; // px
const LIFE = matchMedia("(prefers-reduced-motion:reduce)").matches ? 0 : 850; // ms that a point of the trail stays open
let target = null; // where the mouse is, or null when it left
let head = null; // the opening that follows it: { x, y, size }
let trail = [];
let last = 0;

function frame(now) {
  const passed = Math.min(now - last, 50);
  last = now;
  if (head) {
    if (target) {
      const follow = 1 - Math.exp(-passed / 55);
      head.x += (target.x - head.x) * follow;
      head.y += (target.y - head.y) * follow;
    }
    head.size += ((target ? 1 : 0) - head.size) * (1 - Math.exp(-passed / 130));
    const point = trail.at(-1);
    if (target && (!point || Math.hypot(point.x - head.x, point.y - head.y) > 26)) trail.push({ x: head.x, y: head.y, size: head.size, at: now });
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
      `radial-gradient(circle ${(size * RADIUS).toFixed(1)}px at ${(x - scrollX - box.left).toFixed(1)}px ${(y - scrollY - box.top).toFixed(1)}px,#000 55%,transparent)`);
    layer.style.maskImage = mask.join(",");
    layer.style.visibility = mask.length ? "visible" : "";
  });
  if (openings.length) requestAnimationFrame(frame); else last = 0;
}

hero.addEventListener("pointermove", (event) => {
  target = { x: event.pageX, y: event.pageY };
  head ??= { ...target, size: 0 };
  if (!last) {
    last = performance.now();
    requestAnimationFrame(frame);
  }
});
for (const name of ["pointerleave", "pointercancel"]) hero.addEventListener(name, () => { target = null; });
