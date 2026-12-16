(function(){
  var f=document.getElementById('footer'); if(!f) return;
  var reduce=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* 1. staggered reveal */
  var cols=f.querySelector('.fcols');
  if(cols){
    if('IntersectionObserver' in window&&!reduce){
      var io=new IntersectionObserver(function(en){en.forEach(function(e){if(e.isIntersecting){cols.classList.add('is-in');io.disconnect();}})},{threshold:.15});
      io.observe(cols);
    } else cols.classList.add('is-in');
  }

  /* 2. pointer-following glow (one rAF write per frame) */
  if(!reduce&&matchMedia('(hover:hover) and (pointer:fine)').matches){
    var px=0,py=0,pend=false;
    f.addEventListener('pointermove',function(e){
      var r=f.getBoundingClientRect(); px=e.clientX-r.left; py=e.clientY-r.top; f.classList.add('is-lit');
      if(pend) return; pend=true;
      requestAnimationFrame(function(){pend=false;f.style.setProperty('--fx',px+'px');f.style.setProperty('--fy',py+'px');});
    },{passive:true});
    f.addEventListener('pointerleave',function(){f.classList.remove('is-lit');});
  }

  /* 3. copy buttons on phone numbers and email */
  var toast=null,tt=0;
  function say(msg){
    if(!toast){toast=document.createElement('div');toast.setAttribute('role','status');toast.setAttribute('aria-live','polite');
      toast.style.cssText='position:fixed;left:50%;bottom:28px;transform:translate(-50%,20px);opacity:0;z-index:9600;padding:10px 16px;border-radius:99px;background:rgba(10,16,32,.96);border:1px solid rgba(160,190,255,.25);color:#e9eefa;font:12px var(--font-mono,monospace);letter-spacing:.06em;transition:opacity .3s,transform .3s;pointer-events:none;';
      document.body.appendChild(toast);}
    toast.textContent=msg;toast.style.opacity='1';toast.style.transform='translate(-50%,0)';
    clearTimeout(tt);tt=setTimeout(function(){toast.style.opacity='0';toast.style.transform='translate(-50%,20px)';},1600);
  }
  function copy(text){
    if(navigator.clipboard&&navigator.clipboard.writeText) return navigator.clipboard.writeText(text);
    return new Promise(function(res,rej){var t=document.createElement('textarea');t.value=text;t.style.position='fixed';t.style.opacity='0';document.body.appendChild(t);t.select();
      try{document.execCommand('copy')?res():rej();}catch(e){rej(e);}document.body.removeChild(t);});
  }
  f.querySelectorAll('.fcol a[href^="tel:"],.fcol a[href^="mailto:"]').forEach(function(a){
    var val=a.getAttribute('href').replace(/^(tel:|mailto:)/,'');
    var b=document.createElement('button');b.type='button';b.className='fcopy';b.textContent='Copy';
    b.setAttribute('aria-label','Copy '+a.textContent.trim());
    b.addEventListener('click',function(){
      copy(val).then(function(){b.textContent='Copied';b.classList.add('is-done');say('Copied '+val);
        setTimeout(function(){b.textContent='Copy';b.classList.remove('is-done');},1600);},function(){say('Press and hold to copy');});
    });
    var row=document.createElement('div');row.className='frow';a.parentNode.insertBefore(row,a);row.appendChild(a);row.appendChild(b);
  });

  /* 4. live studio clock (India time) with open / closed dot */
  var base=f.querySelector('.fbase__copy');
  if(base){
    var c=document.createElement('p');c.className='fclock';c.innerHTML='<i aria-hidden="true"></i><span></span>';
    base.insertAdjacentElement('afterend',c);
    var span=c.querySelector('span');
    function tick(){
      try{
        var d=new Date();
        var t=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kolkata',hour:'2-digit',minute:'2-digit',hour12:false}).format(d);
        var h=+t.slice(0,2);var open=h>=9&&h<20;
        c.classList.toggle('is-open',open);
        span.textContent='India '+t+' IST · '+(open?'We are online':'Back at 09:00');
      }catch(e){c.style.display='none';}
    }
    tick();setInterval(tick,30000);
  }
})();
