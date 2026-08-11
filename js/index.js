/* Header scroll state*/
const header = document.getElementById('siteHeader');
const hero = document.querySelector('.hero');
function syncHeader(){
  header.classList.toggle('scrolled', window.scrollY > hero.offsetHeight - 90);
}
window.addEventListener('scroll', syncHeader, {passive:true});
syncHeader();

/* ── Menu overlay*/
const overlay = document.getElementById('menuOverlay');
document.getElementById('menuOpen').addEventListener('click', () => {
  overlay.classList.add('open');
  overlay.setAttribute('aria-hidden','false');
  document.body.style.overflow = 'hidden';
});
function closeMenu(){
  overlay.classList.remove('open');
  overlay.setAttribute('aria-hidden','true');
  document.body.style.overflow = '';
}
document.getElementById('menuClose').addEventListener('click', closeMenu);
overlay.querySelectorAll('a').forEach(a => a.addEventListener('click', closeMenu));
document.addEventListener('keydown', e => { if(e.key === 'Escape') closeMenu(); });

/* ── Marquee: duplicate track for seamless loop ── */
const track = document.getElementById('marqueeTrack');
track.innerHTML += track.innerHTML;

/* ── Scroll badge ── */
document.getElementById('scrollBadge').addEventListener('click', () => {
  document.getElementById('about').scrollIntoView({behavior:'smooth'});
});

/* ── Reveal on scroll ── */
const io = new IntersectionObserver(entries => {
  entries.forEach(en => { if(en.isIntersecting){ en.target.classList.add('in'); io.unobserve(en.target); } });
}, {threshold:.15});
document.querySelectorAll('.reveal').forEach(el => io.observe(el));

/* ── Animated counters ── */
const counterIO = new IntersectionObserver(entries => {
  entries.forEach(en => {
    if(!en.isIntersecting) return;
    const el = en.target, target = +el.dataset.target, dur = 1600, t0 = performance.now();
    (function tick(now){
      const p = Math.min((now - t0) / dur, 1);
      el.textContent = Math.round(target * (1 - Math.pow(1 - p, 3)));
      if(p < 1) requestAnimationFrame(tick);
    })(t0);
    counterIO.unobserve(el);
  });
}, {threshold:.6});
document.querySelectorAll('.count').forEach(el => counterIO.observe(el));

/* ── Ensure hero video plays (mobile autoplay quirks) ── */
const heroVideo = document.querySelector('.hero video');
document.addEventListener('click', () => { if(heroVideo.paused) heroVideo.play().catch(()=>{}); }, {once:true});
