/* Independent enhancements. No CDN, no scroll hijacking, no artificial loading. */
(() => {
 'use strict';
 const doc=document, media=matchMedia('(prefers-reduced-motion: reduce)');
 const tools=doc.querySelector('.portfolio-tools'), cards=[...doc.querySelectorAll('[data-category]')];
 if(tools && cards.length){
  tools.hidden=false;
  tools.addEventListener('click',event=>{
   const button=event.target.closest('[data-filter]');if(!button)return;
   const category=button.dataset.filter;
   tools.querySelectorAll('[data-filter]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
   let count=0;cards.forEach(card=>{card.hidden=category!=='all'&&!card.dataset.category.split(' ').includes(category);if(!card.hidden){count++;card.classList.add('is-visible')}});
   tools.querySelector('.filter-status').textContent=`${count} ${count===1?'exploración':'exploraciones'}`;
  });
 }
 // Visibility always wins over animation when the preference changes.
 media.addEventListener('change',()=>{if(media.matches)doc.body.classList.remove('js-motion')});
 if(!media.matches){
  const progress=doc.createElement('div');progress.className='reading-progress';progress.setAttribute('aria-hidden','true');doc.body.append(progress);
  let queued=false;
  const update=()=>{const range=doc.documentElement.scrollHeight-innerHeight;progress.style.transform=`scaleX(${range>0?Math.min(1,Math.max(0,scrollY/range)):0})`;queued=false};
  addEventListener('scroll',()=>{if(!queued){queued=true;requestAnimationFrame(update)}},{passive:true});addEventListener('resize',update);update();
 }
})();
