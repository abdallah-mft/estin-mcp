// The white theme. Loaded before the page is drawn, so a saved choice does not flash the other colors first.
const root = document.documentElement;
const bar = document.querySelector("meta[name=theme-color]");
const usual = bar?.content;
function paint(white) {
  if (white) root.dataset.theme = "white"; else delete root.dataset.theme;
  if (bar) bar.content = white ? "#FFFFFF" : usual;
  const button = document.querySelector(".theme");
  if (!button) return;
  button.hidden = false;
  button.querySelector("span").textContent = white ? button.dataset.usual : "White";
}
// Reading or saving can be refused, for example in a private window. The button still works then.
const saved = () => { try { return localStorage.getItem("theme") === "white"; } catch { return false; } };
paint(saved());
document.addEventListener("DOMContentLoaded", () => {
  paint(saved());
  document.querySelector(".theme")?.addEventListener("click", () => {
    const white = root.dataset.theme !== "white";
    try { localStorage.setItem("theme", white ? "white" : "usual"); } catch {}
    paint(white);
  });
});
addEventListener("storage", (event) => { if (event.key === "theme") paint(saved()); });
