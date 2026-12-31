// The animated demo: it plays by itself, and the step buttons jump. Nothing here copies, signs in or downloads.
// The numbers are [start, length] of each sound in demo.mp3.
const CLIPS = {"click": [0, 0.13], "pop": [0.3, 0.14], "paper": [0.6, 0.18], "key": [0.9, 0.064], "tick": [1.1, 0.25], "success": [1.5, 0.665], "servo": [2.3, 0.29], "whoosh_s": [2.7, 0.45], "unlock": [3.3, 0.27], "toss": [3.7, 0.33], "land": [4.2, 0.19], "roll": [4.5, 1.03], "thump": [5.7, 0.33]};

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
const hop = () => move(find(".bot-box"), [{ transform: "none" }, { transform: "translateY(-9%)" }, { transform: "none" }], { duration: 340, easing: "ease-out" });
const eyesShut = (value) => find(".bot-box").classList.toggle("closed", value);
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
function clear(step, tone) {
  on(".pane,.view,.result,.asks span,.field p", false);
  demo.querySelectorAll(".hot").forEach((element) => element.classList.remove("hot"));
  pointer.classList.remove("on");
  stage.dataset.tone = tone;
  mark(step);
  eyesShut(false);
}

// The course tile jumps out of the bubble and lands on the answer.
async function fetchFrom(wait, index, answer) {
  const tile = find(`.bot-box .in-tile[style*="--i:${index}"]`);
  const from = tile.getBoundingClientRect();
  const to = find(answer).getBoundingClientRect();
  play("toss");
  move(tile, [
    { transform: "none", easing: "ease-out" },
    { transform: `translate(40px,-70px) scale(1.35) rotate(-10deg)`, offset: 0.45, easing: "ease-in" },
    { transform: `translate(${(to.left - from.left + 40) * 100 / from.width}px,0) scale(.4) rotate(12deg)`, opacity: 1 },
  ], { duration: 620 });
  await wait(560);
  play("land");
}

const scenes = [
  async function copyIt(wait) {
    clear(0, "yellow");
    on(".p-copy");
    find(".do-copy").textContent = "Copy the address";
    tell("Copy one address.");
    await wait(1000);
    await click(wait, ".do-copy");
    find(".do-copy").textContent = "Copied";
    play("success");
    hop();
    await wait(1300);
  },
  async function addIt(wait) {
    clear(1, "green");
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
    clear(2, "pink");
    on(".p-web,.v-consent");
    play("whoosh_s");
    tell("Your browser opens. Sign in once.");
    await wait(1300);
    await click(wait, ".do-continue");
    on(".v-consent", false);
    on(".v-account");
    play("pop");
    eyesShut(true);
    tell("It never sees your password.");
    await wait(1000);
    await click(wait, ".do-account");
    pointer.classList.remove("on");
    on(".v-account", false);
    on(".v-done");
    play("unlock");
    await wait(250);
    play("success");
    eyesShut(false);
    hop();
    tell("That is the whole setup.");
    await wait(2000);
  },
  async function ask(wait) {
    clear(3, "orange");
    on(".p-ask");
    tell("Now just ask.");
    await wait(900);
    const answers = [
      ["sort", 3, "It explains with our course.", 4],
      ["exam", 4, "It finds past exams and corrections.", 2],
      ["pca", 1, "It checks your work.", 5],
    ];
    for (const [name, index, text, ticks] of answers) {
      await click(wait, `[data-answer=${name}]`);
      on(".result,.asks span", false);
      on(`[data-answer=${name}]`);
      tell(text);
      await fetchFrom(wait, index, ".results");
      on(`.${name}`);
      for (let i = 0; i < ticks; i++) { await wait(230); play("tick", 0.7); }
      hop();
      play("success");
      await wait(2600);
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
