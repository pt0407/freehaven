// The loading screen: how far along we are, what is being built, and a tip.

const $ = (id) => document.getElementById(id);

// how much of the wait is behind us when each step begins
const STEPS = {
  streets: [0.03, 'Reading the street map'],
  sky: [0.06, 'Painting the sky'],
  buildings: [0.1, 'Raising the buildings'],
  'state map': [0.34, 'Mapping New York State'],
  people: [0.4, 'Casting New Yorkers', 0.56],
  cars: [0.56, 'Tuning up the cars', 0.74],
  city: [0.74, 'Opening for business'],
  Atlanta: [0.78, 'Flying you to Atlanta'],
  'streets round you': [0.82, 'Furnishing your block'],
  shaders: [0.84, 'Warming up the graphics', 1],
  done: [1, 'Ready'],
};

const TIPS = [
  'Press Esc at any time for settings, controls and key bindings.',
  'The police only know what a witness, alarm or camera tells them.',
  'Change your jacket and they are looking for someone else.',
  'Scooters, bikes and skateboards can be rented off the pavement.',
  'Walking is the usual pace. Hold Shift to run.',
  'Low on frames? Turn down render resolution under Settings.',
  'A cab can be called from your phone.',
];

export function boot() {
  let tip = Math.floor(Math.random() * TIPS.length);
  const next = () => ($('tip').textContent = TIPS[tip++ % TIPS.length]);
  next();
  // see main.js, webglcontextlost
  try { if (sessionStorage.getItem('freehaven.reset')) { sessionStorage.removeItem('freehaven.reset'); $('tip').textContent = 'Your computer restarted its graphics, so the game is loading again. Money and progress are saved.'; } } catch { /* private window */ }
  const timer = setInterval(next, 6000);
  const show = (part, words) => {
    $('fill').style.transform = `scaleX(${part})`;
    $('percent').textContent = `${Math.round(part * 100)}%`;
    $('doing').textContent = words;
  };
  return {
    // resolves once the screen has had a chance to draw it
    step(name) {
      const [key, count] = /^(people|cars|shaders) (\S+)/.exec(name)?.slice(1) || [name];
      const [from, words, to] = STEPS[key] || [0, name];
      const [n, of] = count ? count.split('/').map(Number) : [0, 1];
      // there are more faces than the dozen counted on, so their number is not shown
      show(from + ((to ?? from) - from) * Math.min(1, n / (key === 'people' ? 32 : of)), key === 'cars' ? `${words}  ${n} of ${of}` : words);
      if (count) return null;
      return new Promise((go) => {
        requestAnimationFrame(() => setTimeout(go, 0));
        setTimeout(go, 150);                     // a hidden tab draws no frames
      });
    },
    done() {
      clearInterval(timer);
      show(1, 'Ready');
      $('boot').classList.add('gone');
      setTimeout(() => ($('boot').hidden = true), 700);
    },
    fail(error) {
      clearInterval(timer);
      $('doing').textContent = `Could not load: ${error.message}`;
      $('tip').textContent = 'Reload the page to try again.';
      $('boot').classList.add('failed');
    },
  };
}
