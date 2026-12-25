const viewer = document.getElementById('viewer');
const [image, caption] = [viewer.querySelector('img'), viewer.querySelector('p')];
let links = [];
let index = 0;

function show(i) {
  index = (i + links.length) % links.length;
  image.src = links[index].href;
  image.alt = links[index].querySelector('img').alt;
  caption.textContent = links[index].dataset.caption;
}

document.addEventListener('click', (event) => {
  const link = event.target.closest('.photos a');
  if (!link || event.ctrlKey || event.metaKey || event.shiftKey) return;
  event.preventDefault();
  links = [...link.closest('.photos').querySelectorAll('a')];
  viewer.querySelectorAll('[data-step]').forEach((button) => { button.hidden = links.length < 2; });
  show(links.indexOf(link));
  viewer.showModal();
});

viewer.addEventListener('click', (event) => {
  if (event.target.dataset.step) show(index + Number(event.target.dataset.step));
  if (event.target === viewer || 'close' in event.target.dataset) viewer.close();
});
viewer.addEventListener('keydown', (event) => {
  if (event.key === 'ArrowLeft') show(index - 1);
  if (event.key === 'ArrowRight') show(index + 1);
});

// A link to #<event> opens that event.
function openLinked() {
  const event = document.getElementById(decodeURIComponent(location.hash.slice(1)));
  if (event?.matches('details')) { event.open = true; event.scrollIntoView(); }
}
addEventListener('hashchange', openLinked);
openLinked();
