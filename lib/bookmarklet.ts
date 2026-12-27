export interface AutofillPayload {
  name: string;
  email: string;
  phone: string;
  coverLetter: string;
}

export function generateAutofillBookmarklet(payload: AutofillPayload): string {
  const dataJson = JSON.stringify({
    name: payload.name || "",
    email: payload.email || "",
    phone: payload.phone || "",
    coverLetter: payload.coverLetter || "",
  });

  const script = `(function(){
    var d=${dataJson};
    var filled=0;
    function setVal(el,val){
      if(!el||!val||el.value)return false;
      var proto=el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;
      var desc=Object.getOwnPropertyDescriptor(proto,'value');
      if(desc&&desc.set){desc.set.call(el,val);}else{el.value=val;}
      el.dispatchEvent(new Event('input',{bubbles:true}));
      el.dispatchEvent(new Event('change',{bubbles:true}));
      filled++;
      return true;
    }
    function hint(el){
      var lbl='';
      if(el.id){var l=document.querySelector('label[for="'+CSS.escape(el.id)+'"]');if(l)lbl=l.innerText;}
      if(!lbl&&el.closest('label'))lbl=el.closest('label').innerText;
      return (el.name+' '+el.id+' '+(el.placeholder||'')+' '+(el.getAttribute('aria-label')||'')+' '+lbl).toLowerCase();
    }
    var inputs=document.querySelectorAll('input:not([type="hidden"]):not([type="file"]):not([type="submit"]):not([type="button"]):not([type="checkbox"]):not([type="radio"])');
    inputs.forEach(function(el){
      var h=hint(el);
      if(el.type==='email'||h.indexOf('email')!==-1){setVal(el,d.email);}
      else if(el.type==='tel'||h.indexOf('phone')!==-1||h.indexOf('mobile')!==-1){setVal(el,d.phone);}
      else if(h.indexOf('first')!==-1&&h.indexOf('name')!==-1){setVal(el,(d.name||'').split(' ')[0]);}
      else if(h.indexOf('last')!==-1&&h.indexOf('name')!==-1){var parts=(d.name||'').trim().split(/\\s+/);setVal(el,parts.length>1?parts.slice(1).join(' '):'');}
      else if(h.indexOf('name')!==-1&&h.indexOf('company')===-1&&h.indexOf('user')===-1){setVal(el,d.name);}
    });
    var areas=document.querySelectorAll('textarea');
    areas.forEach(function(el){
      var h=hint(el);
      if(h.indexOf('cover')!==-1||h.indexOf('letter')!==-1||h.indexOf('summary')!==-1||h.indexOf('why')!==-1||h.indexOf('additional')!==-1||h.indexOf('note')!==-1||areas.length===1){
        setVal(el,d.coverLetter);
      }
    });
    var t=document.createElement('div');
    t.textContent=filled>0?'ResumeMatch: Autofilled '+filled+' field(s)!':'ResumeMatch: No empty matching fields found on this page.';
    t.style.cssText='position:fixed;bottom:20px;right:20px;z-index:999999;background:#4f46e5;color:#fff;padding:10px 16px;border-radius:10px;font:600 13px sans-serif;box-shadow:0 8px 24px rgba(0,0,0,0.2);';
    document.body.appendChild(t);
    setTimeout(function(){t.remove();},3200);
  })();`;

  return "javascript:" + encodeURIComponent(script.replace(/\n\s*/g, ""));
}
