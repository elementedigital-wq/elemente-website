/* Elemente — interactions. No render-critical third-party dependency. */
(() => {
 'use strict';
 const doc=document, body=doc.body;
 const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
 const menu=doc.getElementById('full-menu'), open=doc.querySelector('[data-open-menu]'), close=doc.querySelector('[data-close-menu]');
 let lastFocus=null;
 function setMenu(on){
  if(!menu||!open)return;
  const background=[...body.children].filter(el=>el!==menu && !['SCRIPT','STYLE'].includes(el.tagName));
  if(!on)background.forEach(el=>el.inert=false);
  if(on){lastFocus=doc.activeElement;menu.classList.add('open');body.classList.add('menu-open');menu.setAttribute('aria-hidden','false');open.setAttribute('aria-expanded','true');close?.focus();background.forEach(el=>el.inert=true);}
  else{menu.classList.remove('open');body.classList.remove('menu-open');menu.setAttribute('aria-hidden','true');open.setAttribute('aria-expanded','false');(lastFocus&&lastFocus.isConnected?lastFocus:open).focus();}
 }
 open?.addEventListener('click',()=>setMenu(true));
 close?.addEventListener('click',()=>setMenu(false));
 menu?.querySelectorAll('a').forEach(a=>a.addEventListener('click',()=>setMenu(false)));
 doc.addEventListener('keydown',e=>{
  if(!menu?.classList.contains('open'))return;
  if(e.key==='Escape'){e.preventDefault();setMenu(false);return;}
  if(e.key==='Tab'){
   const focusable=[...menu.querySelectorAll('a,button,[tabindex]:not([tabindex="-1"])')].filter(el=>el.getClientRects().length);
   if(!focusable.length)return;
   const first=focusable[0],last=focusable.at(-1);
   if(e.shiftKey&&doc.activeElement===first){e.preventDefault();last.focus();}
   else if(!e.shiftKey&&doc.activeElement===last){e.preventDefault();first.focus();}
  }
 });
 doc.querySelectorAll('[data-year]').forEach(n=>n.textContent=String(new Date().getFullYear()));
 if(!reduced && 'IntersectionObserver' in window){
  body.classList.add('js-motion');
  const elements=[...doc.querySelectorAll('.section-header,.feature-block,.work-card,.service-row,.process-step,.micro-step')];
  const obs=new IntersectionObserver((entries)=>entries.forEach(en=>{if(en.isIntersecting){en.target.classList.add('is-visible');obs.unobserve(en.target);}}),{threshold:.07,rootMargin:'0px 0px -25px 0px'});
  elements.forEach(el=>{el.classList.add('reveal');obs.observe(el)});
 }
 const form=doc.getElementById('project-form');
 if(!form)return;
 const feedback=doc.getElementById('form-feedback');
 const btn=doc.getElementById('send-button');
 const token=doc.getElementById('csrf_token');
 const choices=doc.getElementById('service');
 const params=new URLSearchParams(window.location.search);
 const selected=params.get('servicio');
 if(selected && [...choices.options].some(o=>o.value===selected))choices.value=selected;
 let tokenReady=false;
 function status(message,kind=''){
  feedback.textContent=message;feedback.className='form-feedback '+kind;
 }
 async function getToken(){
  try{const response=await fetch('api/token.php',{method:'GET',credentials:'same-origin',headers:{'Accept':'application/json'}});
   if(!response.ok)throw Error('token');
   const data=await response.json();if(!data.csrf_token)throw Error('missing token');
   token.value=data.csrf_token;tokenReady=true;return true;
  }catch(_){tokenReady=false;status('El formulario requiere un servidor con PHP. Puedes escribirnos por correo o WhatsApp.','error');return false;}
 }
 if(location.protocol==='file:'){status('Para enviar el formulario se necesita hosting PHP y SMTP. Puedes escribirnos por correo o WhatsApp.','error')}else{getToken();}
 form.addEventListener('submit',async e=>{
  e.preventDefault();
  if(!form.reportValidity())return;
  if(!tokenReady && !(await getToken()))return;
  btn.disabled=true;btn.setAttribute('aria-busy','true');status('Enviando tu solicitud…');
  try{
   const response=await fetch(form.action,{method:'POST',body:new FormData(form),credentials:'same-origin',headers:{'Accept':'application/json'}});
   let data;try{data=await response.json()}catch(_){throw Error('El servidor no devolvió una respuesta válida.');}
   if(!response.ok || !data.ok)throw Error(data.message||'No fue posible enviar la solicitud.');
   status('Tu solicitud se envió correctamente. Gracias por escribirnos.','success');form.reset();tokenReady=false;await getToken();
  }catch(error){status(error.message||'No se pudo enviar. Intenta otra vez o utiliza WhatsApp.','error');}
  finally{btn.disabled=false;btn.removeAttribute('aria-busy');}
 });
})();
