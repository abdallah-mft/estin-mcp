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
    const hero = document.querySelector(".hero");
    hero.classList.remove("copied");
    void hero.offsetWidth; // restarts the animation on a second click
    hero.classList.add("copied");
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
