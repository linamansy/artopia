// Artopia motion: quiet, premium movement. Masked headline, soft reveals, image wipes,
// gentle parallax, card lift and a smooth booking flow. Everything respects reduced motion.
(()=>{
const reduce=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const fine=window.matchMedia('(hover: hover) and (pointer: fine)').matches;
const qs=(s,r=document)=>r.querySelector(s),qsa=(s,r=document)=>[...r.querySelectorAll(s)];
document.documentElement.classList.add('motion-ready');

// Thin progress line and a header that tucks away on scroll down, returns on scroll up
const bar=document.createElement('div');bar.className='scroll-line';document.body.prepend(bar);
const topbar=qs('.topbar'),hero=qs('.hero');let lastY=0,ticking=false;
function onScroll(){if(ticking)return;ticking=true;requestAnimationFrame(()=>{const h=document.documentElement,y=h.scrollTop,max=h.scrollHeight-h.clientHeight;
  bar.style.transform=`scaleX(${max>0?y/max:0})`;
  topbar?.classList.toggle('scrolled',y>20);
  if(!document.body.classList.contains('modal-open'))topbar?.classList.toggle('tucked',y>lastY&&y>240);
  lastY=y;
  if(hero&&!reduce&&y<1000)hero.style.setProperty('--py',`${y*.18}px`);
  ticking=false})}
addEventListener('scroll',onScroll,{passive:true});onScroll();

// Headline: each line rises out of a mask
const h1=qs('.hero h1');
if(h1&&!reduce){h1.innerHTML=h1.innerHTML.split(/<br\s*\/?>/i).map((line,i)=>`<span class="line"><span style="--i:${i}">${line}</span></span>`).join('');h1.classList.add('masked')}
qsa('.hero-copy > *:not(h1)').forEach((el,i)=>{el.classList.add('rise');el.style.setProperty('--i',i+2)});
hero?.classList.add('hero-in');
// Soft falling snow and a few warm lights drifting over the hero
if(hero&&!reduce){const small=innerWidth<620,snow=document.createElement('div');snow.className='snow';snow.setAttribute('aria-hidden','true');
  const r=(a,b)=>(Math.random()*(b-a)+a).toFixed(1);
  snow.innerHTML=Array.from({length:small?18:30},()=>`<i style="--s:${r(2.5,6)}px;--x:${r(0,100)}%;--d:${r(9,17)}s;--delay:${r(-16,0)}s;--drift:${r(-40,40)}px"></i>`).join('')
    +Array.from({length:small?7:12},()=>`<b style="--s:${r(10,26)}px;--x:${r(35,98)}%;--y:${r(8,80)}%;--d:${r(4,8)}s;--delay:${r(-8,0)}s"></b>`).join('');
  hero.prepend(snow)}

// Scroll reveals, with children that follow one after another
const io='IntersectionObserver' in window&&!reduce?new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){e.target.classList.add('in');io.unobserve(e.target)}}),{threshold:.16,rootMargin:'0px 0px -60px 0px'}):null;
const watch=(el,cls,i=0)=>{el.classList.add(cls);el.style.setProperty('--i',i);if(io)io.observe(el);else el.classList.add('in')};
qsa('.section-heading,.how-heading,.about-text,.venue-text,.faq-heading,.footer-main').forEach(el=>watch(el,'reveal'));
qsa('.how-steps li,.faq-item').forEach((el,i,all)=>watch(el,'reveal',i%7));
qsa('.about-art,.venue-art').forEach(el=>watch(el,'wipe'));
const grid=qs('#workshop-grid');if(grid)watch(grid,'reveal');

// Count up numbers when they appear (spots available, prices stay still)
function countUp(el){const m=el.textContent.match(/^(\d+)(.*)$/);if(!m||reduce)return;const end=+m[1],rest=m[2],t0=performance.now(),d=900;
  const step=t=>{const p=Math.min(1,(t-t0)/d),e=1-Math.pow(1-p,3);el.textContent=Math.round(end*e)+rest;if(p<1)requestAnimationFrame(step)};requestAnimationFrame(step)}
const spotsIO='IntersectionObserver' in window?new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){countUp(e.target);spotsIO.unobserve(e.target)}}),{threshold:.6}):null;
function watchSpots(){qsa('.card-meta span:last-child').forEach(s=>{if(!s.dataset.counted){s.dataset.counted='1';spotsIO?.observe(s)}})}

// Canvas cards: soft 3D tilt with a light sheen on desktop, lift on touch
document.addEventListener('pointermove',e=>{if(reduce||!fine)return;const art=e.target.closest('.christmas-mini-art,.product-option');
  qsa('.tilting').forEach(el=>{if(el!==art){el.classList.remove('tilting');el.style.removeProperty('--rx');el.style.removeProperty('--ry')}});
  if(!art)return;const r=art.getBoundingClientRect(),x=(e.clientX-r.left)/r.width-.5,y=(e.clientY-r.top)/r.height-.5;
  art.classList.add('tilting');art.style.setProperty('--rx',`${(-y*6).toFixed(2)}deg`);art.style.setProperty('--ry',`${(x*8).toFixed(2)}deg`);art.style.setProperty('--mx',`${(x+.5)*100}%`);art.style.setProperty('--my',`${(y+.5)*100}%`)});

// Buttons follow the cursor a touch (desktop only)
document.addEventListener('pointermove',e=>{if(reduce||!fine)return;const b=e.target.closest('.hero-actions .button,.how-cta');qsa('.magnet').forEach(el=>{if(el!==b){el.classList.remove('magnet');el.style.removeProperty('--bx');el.style.removeProperty('--by')}});if(!b)return;const r=b.getBoundingClientRect();b.classList.add('magnet');b.style.setProperty('--bx',`${((e.clientX-r.left)/r.width-.5)*8}px`);b.style.setProperty('--by',`${((e.clientY-r.top)/r.height-.5)*6}px`)});

// Tap a canvas on the workshop card to open booking with that design chosen
document.addEventListener('click',e=>{const art=e.target.closest('.christmas-mini-art');if(!art)return;const index=qsa('.christmas-mini-art').indexOf(art);if(typeof openBooking!=='function')return;openBooking();const radio=qsa('[name="design"]')[index];if(radio){radio.checked=true;radio.dispatchEvent(new Event('change',{bubbles:true}))}});
document.addEventListener('keydown',e=>{const art=e.target.closest?.('.christmas-mini-art');if(art&&(e.key==='Enter'||e.key===' ')){e.preventDefault();art.click()}});

// Booking flow: stagger the form in, pulse a choice when it is picked
document.addEventListener('change',e=>{const opt=e.target.closest('.product-option,.plan-option');if(!opt||reduce)return;opt.classList.remove('picked');void opt.offsetWidth;opt.classList.add('picked')});
const root=qs('#modal-root');
const mark=()=>{qsa('.christmas-mini-art').forEach(a=>{if(!a.hasAttribute('role')){a.setAttribute('role','button');a.tabIndex=0}});watchSpots();
  const modal=qs('.modal',root);if(modal&&!modal.dataset.staged&&!reduce){modal.dataset.staged='1';qsa(':scope > *:not(.modal-close), #booking-form > *, .form-grid > *',modal).slice(0,24).forEach((el,i)=>{el.classList.add('stage');el.style.setProperty('--i',Math.min(i,12))})}};
new MutationObserver(mark).observe(document.body,{childList:true,subtree:true});mark();
})();
