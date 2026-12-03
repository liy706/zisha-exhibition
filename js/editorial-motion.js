const clamp=v=>Math.max(0,Math.min(1,v)),ease=t=>1-Math.pow(1-clamp(t),3);
const LINES={ore:['The ore.'],break:['Breaking it','down.'],clay:['Clay,','made supple.'],slab:['A body','takes shape.'],join:['Parts become','a whole.'],fire:['Into','the kiln.'],finished:['The finished','vessel.']};
export function createEditorialMotion({reduced}){
  const title=document.querySelector('#title'),body=document.querySelector('#body'),seal=document.querySelector('#seal');
  let current,lines=[],introTween,introDone=false,introPlaying=false,lastProgress=0;
  function style(el,opacity,y){el.style.opacity=opacity;el.style.transform=`translate3d(0,${y}px,0)`;}
  function paint(local,exit=1){style(seal,ease(local/.14)*exit,(1-ease(local/.14))*12);
    lines.forEach((line,i)=>{const t=ease((local-.10-i*.11)/.39);line.style.transform=`translate3d(0,${(1-t)*110}%,0)`;line.style.opacity=t*exit;});
    const b=ease((local-.42)/.32);style(body,b*exit,(1-b)*18);
  }
  return {
    setStage(stage){if(current?.id===stage.id)return;current=stage;title.replaceChildren();title.setAttribute('aria-label',stage.title);lines=(LINES[stage.id]||[stage.title]).map(text=>{const mask=document.createElement('span'),line=document.createElement('span');mask.className='heading-line';line.className='heading-line-inner';line.textContent=text;mask.append(line);title.append(mask);return line;});},
    update(p){lastProgress=p;if(reduced()){paint(1);return;}if(introPlaying&&current?.id==='ore'){if(p<.02)return;introTween?.kill();introPlaying=false;introDone=true;}
      if(current?.id==='ore'){const exit=1-ease((p/current.to-.90)/.10);paint(introDone?1:0,exit);return;}
      const local=clamp((p-current.from)/(current.to-current.from));const exit=current.id==='finished'?1:1-ease((local-.91)/.09);
      const reveal = current.id==='fire' ? .15 : .46;
      paint(local/reveal,exit);
    },
    intro(){if(introDone||introPlaying||current?.id!=='ore'||reduced()){introDone=true;this.update(lastProgress);return;}introPlaying=true;const state={p:0};
      if(window.gsap)introTween=window.gsap.to(state,{p:1,duration:1.35,ease:'none',onUpdate:()=>{if(current?.id==='ore')paint(state.p);},onComplete:()=>{introPlaying=false;introDone=true;}});else{introPlaying=false;introDone=true;paint(1);}
    }
  };
}
