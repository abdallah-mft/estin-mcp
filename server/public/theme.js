// The black theme. Loaded before the page is drawn, so a saved choice does not flash white first.
const root = document.documentElement;
const bar = document.querySelector("meta[name=theme-color]");
function paint(black) {
  if (black) root.dataset.theme = "black"; else delete root.dataset.theme;
  if (bar) bar.content = black ? "#0C0714" : "#FFFFFF";
  const button = document.querySelector(".theme");
  if (!button) return;
  button.hidden = false;
  button.querySelector("span").textContent = black ? "White" : "Black";
}
// Reading or saving can be refused, for example in a private window. The button still works then.
const saved = () => { try { return localStorage.getItem("theme") === "black"; } catch { return false; } };
paint(saved());
document.addEventListener("DOMContentLoaded", () => {
  paint(saved());
  document.querySelector(".theme")?.addEventListener("click", () => {
    const black = root.dataset.theme !== "black";
    try { localStorage.setItem("theme", black ? "black" : "white"); } catch {}
    paint(black);
  });
});
addEventListener("storage", (event) => { if (event.key === "theme") paint(saved()); });
