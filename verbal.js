'use strict';
(() => {
  const el=(tag,text='',cls='')=>{const x=document.createElement(tag);x.textContent=text;if(cls)x.className=cls;return x;};
  function parseSets(text){
    const sets=[];let set=null,q=null;
    for(const line of text.replace(/\r/g,'').split('\n')){
      let m=/^### Set (\d{2})\s*[—–-]\s*(.+)$/.exec(line);
      if(m){if(set&&set.questions.length===5&&set.questions.every(x=>x.answer))sets.push(set);set={id:m[1],name:m[2],questions:[]};q=null;continue;}
      if(!set)continue;
      m=/^#### Q(\d{1,3})\.\s+(.+)$/.exec(line);
      if(m){q={number:m[1],question:m[2],answer:''};set.questions.push(q);continue;}
      m=/^\*\*Answer:\*\*\s*(.+)$/.exec(line);
      if(m&&q)q.answer=m[1];
    }
    if(set&&set.questions.length===5&&set.questions.every(x=>x.answer))sets.push(set);
    return sets;
  }
  function speechText(s){
    return s.replace(/\bIBM Db2\b/gi,'IBM D B two').replace(/\bEC2\b/g,'E C two')
      .replace(/\bEKS\b/g,'E K S').replace(/\bAWS\b/g,'A W S')
      .replace(/\bSQL\b/g,'S Q L').replace(/\bAPIs?\b/g,'A P I')
      .replace(/\bAI\b/g,'A I');
  }
  const sentences=s=>(s.match(/[^.!?]+[.!?]+|[^.!?]+$/g)||[s]).map(t=>t.trim()).filter(Boolean);
  window.mountVerbalPlayer=function(article){
    const sets=parseSets(article.blocks.map(b=>b.text).join('\n'));
    if(!sets.length)return el('p','No complete five-question listening sets are published yet.','empty');
    if(!('speechSynthesis' in window)||!('SpeechSynthesisUtterance' in window))
      return el('p','This browser cannot play spoken audio. Please use Safari or Chrome; the transcript remains available below.','empty');
    const synth=window.speechSynthesis,root=el('section','','verbal-player');
    root.setAttribute('aria-label','Verbal Interview listening player');
    root.append(el('div','INTERVIEW LISTENING · VERBAL PRACTICE','verbal-eyebrow'),el('h2','Listen to the interview'),
      el('p','Five questions and conversational sample answers. Just listen—no microphone needed.','verbal-lead'));
    const grid=el('div','','verbal-grid'),setSel=el('select');
    for(let i=0;i<sets.length;i++)setSel.add(new Option('Set '+sets[i].id+' · '+sets[i].name,String(i)));
    setSel.value=String(sets.length-1);
    const field=(name,control)=>{const wrap=el('div'),label=el('label',name);label.append(control);wrap.append(label);return wrap;};
    grid.append(field('Five-question set',setSel),el('div','5 questions per set · continuous playback','verbal-set-caption'));root.append(grid);
    const voices=el('div','','verbal-grid'),intSel=el('select'),candidateSel=el('select');
    voices.append(field('Interviewer voice',intSel),field('Candidate voice',candidateSel));root.append(voices);
    const speed=el('input');speed.type='range';speed.min='.75';speed.max='1.12';speed.step='.02';speed.value='.95';
    const speedValue=el('span','0.95×'),speedLabel=el('label','Speaking speed: ');speedLabel.append(speedValue);
    const speedRow=el('div','','verbal-speed');speedRow.append(speedLabel,speed);root.append(speedRow);
    const controls=el('div','','verbal-controls');
    const btn=(caption,cls='')=>{const b=el('button',caption,cls);b.type='button';return b;};
    const play=btn('▶ Listen to all 5','verbal-start'),pause=btn('⏸ Pause'),stop=btn('■ Stop'),next=btn('Next question →');
    controls.append(play,pause,stop,next);root.append(controls);
    const status=el('div','Select voices, then press “Listen to all 5”.','verbal-status');
    status.setAttribute('role','status');status.setAttribute('aria-live','polite');
    const current=el('div','','verbal-current'),who=el('div','','verbal-who'),spoken=el('p');
    current.hidden=true;current.append(who,spoken);root.append(status,current);
    root.append(el('p','Uses voices installed on your device. Speech quality depends on the browser and operating system. Nothing is recorded or uploaded.','verbal-foot'));
    let knownVoices=[],queue=[],index=0,running=false,isPaused=false,version=0,pending=null;
    function populateVoices(){
      const oldInterviewer=intSel.value,oldCandidate=candidateSel.value;
      knownVoices=synth.getVoices().filter(v=>/^en(?:[-_]|$)/i.test(v.lang))
        .sort((a,b)=>(/premium|enhanced|neural|natural/i.test(b.name)?1:0)-(/premium|enhanced|neural|natural/i.test(a.name)?1:0)||a.name.localeCompare(b.name));
      const a=knownVoices.find(v=>/samantha|ava|victoria|female/i.test(v.name))||knownVoices[0];
      const b=knownVoices.find(v=>/daniel|alex|aaron|male/i.test(v.name)&&v.voiceURI!==a?.voiceURI)||knownVoices.find(v=>v.voiceURI!==a?.voiceURI)||a;
      for(const [select,previous,preferred] of [[intSel,oldInterviewer,a],[candidateSel,oldCandidate,b]]){
        select.replaceChildren();select.add(new Option('System default',''));
        knownVoices.forEach(v=>select.add(new Option(v.name+' · '+v.lang,v.voiceURI)));
        select.value=previous||preferred?.voiceURI||'';
      }
    }
    const chosen=role=>knownVoices.find(v=>v.voiceURI===(role==='interviewer'?intSel:candidateSel).value);
    function buttons(){play.disabled=running;pause.disabled=!running;stop.disabled=!running;next.disabled=!running;pause.textContent=isPaused?'▶ Resume':'⏸ Pause';}
    function halt(message){version++;clearTimeout(pending);pending=null;synth.cancel();running=false;isPaused=false;if(message)status.textContent=message;buttons();}
    function assemble(){
      const set=sets[Number(setSel.value)]||sets[0],q=[{role:'candidate',n:0,text:'Interview listening practice. Set '+set.id+'. Listen to five questions and suggested answers.'}];
      for(const [i,item] of set.questions.entries()){
        q.push({role:'interviewer',n:i+1,text:'Question '+(i+1)+'. '+item.question});
        for(const sentence of sentences(item.answer))q.push({role:'candidate',n:i+1,text:sentence});
      }
      q.push({role:'candidate',n:6,text:'This concludes set '+set.id+'. You can listen again to reinforce your technical vocabulary.'});
      return q;
    }
    function read(sequence){
      if(!running||isPaused||sequence!==version)return;
      if(index>=queue.length){running=false;status.textContent='Set complete. Listen again or select another five-question set.';buttons();return;}
      const item=queue[index++],utterance=new SpeechSynthesisUtterance(speechText(item.text));
      utterance.lang='en-US';utterance.rate=Number(speed.value);utterance.pitch=item.role==='interviewer'?1.05:.98;
      const v=chosen(item.role);if(v)utterance.voice=v;
      who.textContent=item.role==='interviewer'?'INTERVIEWER':item.n===0?'INTRODUCTION':item.n===6?'CLOSING':'CANDIDATE';
      spoken.textContent=item.text;current.hidden=false;
      status.textContent=item.n>=1&&item.n<=5?'Question '+item.n+' of 5 · '+(item.role==='interviewer'?'Question':'Answer'):'Playing introduction or closing';
      const advance=ms=>{if(sequence===version&&running)pending=setTimeout(()=>read(sequence),ms);};
      utterance.onend=()=>advance(item.role==='interviewer'?550:100);
      utterance.onerror=e=>{if(e.error!=='canceled'&&e.error!=='interrupted')advance(150);};
      try{synth.speak(utterance);}catch{advance(150);}
    }
    play.addEventListener('click',()=>{halt();queue=assemble();index=0;running=true;version++;buttons();read(version);});
    stop.addEventListener('click',()=>halt('Stopped. Press Listen to restart.'));
    pause.addEventListener('click',()=>{if(!running)return;if(isPaused){isPaused=false;synth.resume();status.textContent='Playing resumed.';}else{isPaused=true;synth.pause();status.textContent='Paused.';}buttons();});
    next.addEventListener('click',()=>{
      if(!running)return;
      const n=queue[Math.max(0,index-1)]?.n||0;
      const i=queue.findIndex((e,pos)=>pos>=index&&e.role==='interviewer'&&e.n>n);
      if(i<0){halt('You have reached the last question.');return;}
      halt();index=i;running=true;version++;buttons();read(version);
    });
    setSel.addEventListener('change',()=>{halt('Set '+sets[Number(setSel.value)].id+' selected. Press Listen to start.');current.hidden=true;});
    speed.addEventListener('input',()=>speedValue.textContent=Number(speed.value).toFixed(2)+'×');
    populateVoices();if(synth.addEventListener)synth.addEventListener('voiceschanged',populateVoices);
    window.stopVerbalPlayback=()=>{halt();if(synth.removeEventListener)synth.removeEventListener('voiceschanged',populateVoices);window.stopVerbalPlayback=null;};
    buttons();return root;
  };
})();
