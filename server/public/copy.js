for (const button of document.querySelectorAll("[data-copy]")) {
  const label = button.textContent;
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
    button.textContent = done ? "Copied" : "Press Ctrl+C";
    if (done && button.dataset.copy === "address") {
      const hop = document.querySelector(".hero-bubble .hop");
      hop.classList.remove("go");
      hop.getBoundingClientRect(); // restarts the animation
      hop.classList.add("go");
    }
    clearTimeout(timer);
    timer = setTimeout(() => { button.textContent = label; }, 3000);
  });
}
