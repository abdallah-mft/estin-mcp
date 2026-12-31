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
