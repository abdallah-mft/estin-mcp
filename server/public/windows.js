// The windows light up once, when they first come into view.
const wall = document.querySelector(".security dl");
new IntersectionObserver((entries, observer) => {
  if (!entries.some((entry) => entry.isIntersecting)) return;
  observer.disconnect();
  wall.classList.add("seen");
  setTimeout(() => wall.classList.remove("seen"), 1600);
}, { threshold: 0.4 }).observe(wall);
