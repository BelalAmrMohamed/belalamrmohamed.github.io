import { mountBulb } from './bulb3d.js';
const host = document.getElementById('bulb');
const message = document.getElementById('message');
const hint = message.textContent;
const tips = ['Study 25 minutes, rest 5.', 'Test yourself before reading the summary.', 'Explain the idea out loud.', 'Review your mistakes first.'];
let timer, next = 0;
const say = (text) => {
  message.textContent = text;
  clearTimeout(timer);
  timer = setTimeout(() => { message.textContent = hint; }, 5000);
};
mountBulb(host, {
  interactive: true,
  onTap: () => say(tips[next++ % tips.length]),
  onOverload: () => say('Overload! Let it cool down. 💥'),
  onLongPress: () => say('Focus mode: one step at a time. ✨'),
}).then((bulb) => {
  host.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); bulb.burst(); }
  });
  document.getElementById('theme').addEventListener('click', () => bulb.set({ light: document.body.classList.toggle('light') }));
}).catch(() => say('This demo needs WebGL.'));
