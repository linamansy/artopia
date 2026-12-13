// Artopia motion: entrance, scroll reveals, snowfall, marquee, ripples, celebrations.
(()=>{
const reduce=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const qs=(s,r=document)=>r.querySelector(s),qsa=(s,r=document)=>[...r.querySelectorAll(s)];
document.documentElement.classList.add('motion-ready');

// Scroll progress bar and header that settles when you scroll
const bar=document.createElement('div');bar.className='scroll-progress';document.body.prepend(bar);
const topbar=qs('.topbar'),hero=qs('.hero');
let ticking=false;
function onScroll(){if(ticking)return;ticking=true;requestAnimationFrame(()=>{const h=document.documentElement,max=h.scrollHeight-h.clientHeight,y=h.scrollTop;bar.style.transform=`scaleX(${max>0?y/max:0})`;topbar?.classList.toggle('scrolled',y>20);if(hero&&!reduce&&y<900)hero.style.backgroundPositionY=`${y*0.25}px`;ticking=false})}
addEventListener('scroll',onScroll,{passive:true});onScroll();

// Snowfall over the hero
if(hero&&!reduce){const snow=document.createElement('div');snow.className='snow';snow.setAttribute('aria-hidden','true');
  snow.innerHTML=Array.from({length:28},()=>{const size=(Math.random()*6+3).toFixed(1),left=(Math.random()*100).toFixed(1),dur=(Math.random()*8+9).toFixed(1),delay=(-Math.random()*16).toFixed(1),drift=(Math.random()*60-30).toFixed(0);return `<i style="--s:${size}px;--x:${left}%;--d:${dur}s;--delay:${delay}s;--drift:${drift}px"></i>`}).join('');
  hero.prepend(snow)}

// Hero entrance: stagger each piece of the hero copy
qsa('.hero-copy > *').forEach((el,i)=>{el.classList.add('rise');el.style.setProperty('--i',i)});

// Endless ticker
const ticker=qs('.ticker');
if(ticker&&!reduce){const track=document.createElement('div');track.className='ticker-track';track.innerHTML=ticker.innerHTML.repeat(4);ticker.innerHTML='';ticker.append(track);ticker.classList.add('marquee')}

// Reveal sections as they scroll into view
const revealTargets=['.section-heading','#workshop-grid','.workshop-foot','.manifesto > *','.about-art','.about-text','.venue-text','.venue-art','.faq-heading','.faq-item','.insta-card','.footer-main'];
const io='IntersectionObserver' in window&&!reduce?new IntersectionObserver(entries=>entries.forEach(e=>{if(e.isIntersecting){e.target.classList.add('in');io.unobserve(e.target)}}),{threshold:.14,rootMargin:'0px 0px -40px 0px'}):null;
revealTargets.forEach(sel=>qsa(sel).forEach((el,i)=>{el.classList.add('reveal');el.style.setProperty('--i',i%7);if(io)io.observe(el);else el.classList.add('in')}));
qsa('.about-art,.venue-art').forEach(el=>el.classList.add('from-side'));

// Ripple on every button and pill-like link
document.addEventListener('pointerdown',e=>{const b=e.target.closest('.button,.admin-tab,.status-actions button,.language');if(!b||reduce)return;const r=b.getBoundingClientRect(),dot=document.createElement('span'),size=Math.max(r.width,r.height)*2;dot.className='ripple';dot.style.cssText=`width:${size}px;height:${size}px;left:${e.clientX-r.left-size/2}px;top:${e.clientY-r.top-size/2}px`;b.append(dot);setTimeout(()=>dot.remove(),650)});

// Tap a canvas on the workshop card to open booking with that design chosen
document.addEventListener('click',e=>{const art=e.target.closest('.christmas-mini-art');if(!art)return;const index=qsa('.christmas-mini-art').indexOf(art);if(typeof openBooking!=='function')return;openBooking();const radio=qsa('[name="design"]')[index];if(radio){radio.checked=true;radio.dispatchEvent(new Event('change',{bubbles:true}))}});
// Make the canvases feel tappable and follow the pointer a little
document.addEventListener('pointermove',e=>{if(reduce)return;const art=e.target.closest('.christmas-mini-art,.product-option');qsa('.tilting').forEach(el=>{if(el!==art){el.classList.remove('tilting');el.style.removeProperty('--rx');el.style.removeProperty('--ry')}});if(!art)return;const r=art.getBoundingClientRect(),x=(e.clientX-r.left)/r.width-.5,y=(e.clientY-r.top)/r.height-.5;art.classList.add('tilting');art.style.setProperty('--rx',`${(-y*8).toFixed(2)}deg`);art.style.setProperty('--ry',`${(x*10).toFixed(2)}deg`)});

// Modal: pop the chosen design, celebrate a finished booking
const root=qs('#modal-root');
if(root)new MutationObserver(()=>{
  qsa('.christmas-mini-art',document).forEach(a=>{a.setAttribute('role','button');a.tabIndex=0});
  const mark=qs('.confirmation-mark',root);if(mark&&!mark.dataset.done&&!reduce){mark.dataset.done='1';burst(mark)}
}).observe(root,{childList:true,subtree:true});
document.addEventListener('change',e=>{const opt=e.target.closest('.product-option');if(!opt||reduce)return;opt.classList.remove('pop');void opt.offsetWidth;opt.classList.add('pop')});
document.addEventListener('keydown',e=>{const art=e.target.closest?.('.christmas-mini-art');if(art&&(e.key==='Enter'||e.key===' ')){e.preventDefault();art.click()}});
new MutationObserver(()=>qsa('.christmas-mini-art').forEach(a=>{if(!a.hasAttribute('role')){a.setAttribute('role','button');a.tabIndex=0}})).observe(qs('#workshop-grid')||document.body,{childList:true,subtree:true});
qsa('.christmas-mini-art').forEach(a=>{a.setAttribute('role','button');a.tabIndex=0});

function burst(anchor){const r=anchor.getBoundingClientRect(),layer=document.createElement('div');layer.className='burst';layer.style.left=`${r.left+r.width/2}px`;layer.style.top=`${r.top+r.height/2}px`;
  const glyphs=['✦','✧','✳','❄','★'],colors=['#c4a36a','#8f3445','#e9c98f','#1f7a4d','#4b0712'];
  layer.innerHTML=Array.from({length:26},(_,i)=>{const a=(i/26)*Math.PI*2+Math.random()*.3,d=80+Math.random()*120;return `<i style="--tx:${(Math.cos(a)*d).toFixed(0)}px;--ty:${(Math.sin(a)*d).toFixed(0)}px;--rot:${(Math.random()*360).toFixed(0)}deg;color:${colors[i%colors.length]};font-size:${(10+Math.random()*12).toFixed(0)}px">${glyphs[i%glyphs.length]}</i>`}).join('');
  document.body.append(layer);setTimeout(()=>layer.remove(),1400)}
})();
