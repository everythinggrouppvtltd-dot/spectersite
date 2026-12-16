/* Coalesce passive element-level pointermove handlers to once per frame, so
   tilt / spotlight / glow effects stop forcing layout on every raw event. */
(function(){
  var add=EventTarget.prototype.addEventListener, rem=EventTarget.prototype.removeEventListener, map=new WeakMap();
  EventTarget.prototype.addEventListener=function(type,fn,opt){
    if(type==='pointermove'&&typeof fn==='function'&&this!==window&&this!==document&&opt&&opt.passive===true){
      var w=map.get(fn);
      if(!w){var ev,pend=false,self=this;w=function(e){ev=e;if(pend)return;pend=true;requestAnimationFrame(function(){pend=false;fn.call(self,ev)})};map.set(fn,w)}
      return add.call(this,type,w,opt);
    }
    return add.call(this,type,fn,opt);
  };
  EventTarget.prototype.removeEventListener=function(type,fn,opt){
    return rem.call(this,type,(type==='pointermove'&&map.get(fn))||fn,opt);
  };
})();
