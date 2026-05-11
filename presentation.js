// ----- initialise reveal ------------------------------------
Reveal.initialize({
  hash: true,
  slideNumber: false,
  transition: 'fade',
  controls: true,
  progress: true,
  center: true,
  width:  1280,
  height: 800,
  margin: 0.06,

  katex: {
    version: '0.16.11',
    delimiters: [
      { left: '$$',  right: '$$',  display: true  },
      { left: '$',   right: '$',   display: false },
      { left: '\\(', right: '\\)', display: false },
      { left: '\\[', right: '\\]', display: true  }
    ],
    ignoredTags: ['script','noscript','style','textarea','pre']
  },

  plugins: [ RevealMath.KaTeX, RevealHighlight, RevealNotes, RevealZoom ]
});

// ----- update header title on each slide --------------------
function updateHeader() {
  const cur = Reveal.getCurrentSlide();
  const el  = document.querySelector('#beamer-header .section-name');

  if (cur.classList.contains('title-slide') ||
      cur.classList.contains('section-divider')) {
    el.textContent = ' ';
  } else if (cur.dataset.title) {
    el.textContent = cur.dataset.title;
  } else {
    const h = cur.querySelector(':scope > h2, :scope > h1');
    if (h) {
      // Use innerHTML so KaTeX-rendered math (e.g. $\oplus$) shows
      // properly instead of leaking raw source + MathML fallback text.
      el.innerHTML = h.innerHTML;
    } else {
      el.textContent = ' ';
    }
  }

  document.body.classList.toggle('on-title', cur.classList.contains('title-slide'));
}
Reveal.on('ready',        updateHeader);
Reveal.on('slidechanged', updateHeader);

// Re-render the interactive scan demo when revisiting its slides.
function refreshScanDemo() {
  if (window.ScanDemo && typeof window.ScanDemo.renderAll === 'function') {
    window.ScanDemo.renderAll();
  }
}
Reveal.on('ready',        refreshScanDemo);
Reveal.on('slidechanged', refreshScanDemo);

// ----- paper-note dismissal ---------------------------------
// When a fragment with [data-dismiss="<id>"] becomes visible,
// add .dismissed to the matching .paper-note[data-paper-id="<id>"].
// Reverse the effect on fragmenthidden (when stepping backwards).
function setPaperDismiss(el, dismissed) {
  const id = el && el.dataset && el.dataset.dismiss;
  if (!id) return;
  const note = document.querySelector(
    '.paper-note[data-paper-id="' + id + '"]'
  );
  if (note) note.classList.toggle('dismissed', dismissed);
}
Reveal.on('fragmentshown',  e => setPaperDismiss(e.fragment, true));
Reveal.on('fragmenthidden', e => setPaperDismiss(e.fragment, false));

// ----- work/depth slider on final slide ---------------------
function initWorthSlider() {
  const rng = document.getElementById('worth-rng-T');
  if (!rng) return;
  const seqBar = document.getElementById('worth-bar-seq');
  const parBar = document.getElementById('worth-bar-par');
  const seqLabel = document.getElementById('worth-bar-seq-label');
  const parLabel = document.getElementById('worth-bar-par-label');
  const rngLabel = document.getElementById('worth-rng-T-label');
  if (!seqBar || !parBar || !seqLabel || !parLabel || !rngLabel) return;

  function render() {
    const T = parseInt(rng.value, 10);
    const maxT = parseInt(rng.max, 10);
    const seqDepth = T - 1;
    const parDepth = Math.ceil(Math.log2(T));
    const scale = Math.max(1, maxT - 1);
    seqBar.style.width = (100 * seqDepth / scale) + '%';
    parBar.style.width = (100 * parDepth / scale) + '%';
    seqLabel.textContent = `${seqDepth} steps`;
    parLabel.textContent = `${parDepth} rounds`;
    rngLabel.textContent = T;
  }

  if (!rng.dataset.wired) {
    rng.addEventListener('input', render);
    rng.dataset.wired = 'true';
  }
  render();
}
Reveal.on('ready',        initWorthSlider);
Reveal.on('slidechanged', initWorthSlider);
initWorthSlider();

// ----- mousewheel scrolling while in overview mode ----------
document.addEventListener('wheel', function (e) {
  if (!Reveal.isOverview()) return;
  e.preventDefault();
  if (e.shiftKey) {
    e.deltaY > 0 ? Reveal.down() : Reveal.up();
  } else {
    e.deltaY > 0 ? Reveal.right() : Reveal.left();
  }
}, { passive: false });
