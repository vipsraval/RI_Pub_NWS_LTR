'use strict';
function mountTransformer(host){
const root=host.attachShadow({mode:'open'});
root.innerHTML=`<link rel="stylesheet" href="studio.css?v=1">
<button id="launch">▶　Open 3D Transformer Studio　↗</button>
<dialog><header><b><i>RI</i> Transformer Studio</b><small>INFERENCE LAB　/　01</small><button id="close" aria-label="Close studio">✕</button></header>
<main><section><canvas aria-label="Rotatable 3D transformer. Select a stage below to inspect it."></canvas>
<nav><select id="mode" aria-label="Camera"><option>Universe</option><option selected>Journey</option><option>Microscope</option></select><button id="reset">Recenter</button><button id="spread">Explode</button></nav>
<div id="hint">Drag to orbit　·　Scroll to zoom　·　Select a structure</div></section>
<aside><small id="step"></small><h2></h2><p id="why"></p><code></code>
<div class="row">Layer <select id="layer"><option>1</option><option>2</option><option>3</option></select> Head <select id="head"><option>1</option><option>2</option><option>3</option><option>4</option></select></div>
<div id="inspect"></div><details><summary>Sampling & KV cache</summary>
<label>Temperature <output></output><input type="range" min=".2" max="2" step=".1" value="1"></label>
<label>Top K <input type="number" min="1" value="1"></label>
<label>Top P <input type="number" step=".05" min=".05" max="1" value="1"></label>
<label><input type="checkbox" checked> Reuse stored keys and values</label><p id="stats"></p></details>
<p class="note">Teaching model · 3 fixed random blocks with a fitted output layer. Trained on the example sentences only. Light trails illustrate data flow.</p></aside></main>
<footer><form><input aria-label="Prompt" value="The capital of France is" maxlength="100"><button>Run</button><select id="examples" aria-label="Examples"></select><strong></strong></form><div id="error" role="status"></div>
<div id="steps"></div><div class="controls"><button id="restart" aria-label="Restart">↺</button><button id="back" aria-label="Previous step">◀</button><button id="play">▶ Play</button><button id="next">Next ▸</button><select id="speed" aria-label="Speed"><option>0.25×</option><option>0.5×</option><option selected>1×</option><option>2×</option><option>5×</option></select></div></footer></dialog>`;
const $=s=>root.querySelector(s),id=s=>$('#'+s),dlg=$('dialog'),canvas=$('canvas'),ctx=canvas.getContext('2d');
const examples=['France Paris','Japan Tokyo','India Delhi','Italy Rome','Canada Ottawa','Germany Berlin'].map(x=>{let [country,city]=x.split(' ');return ['The capital of '+country+' is', city]});
examples.push(['The sky is','blue'],['Grass is','green'],['One plus one is','two']);
const corpus=examples.map(([p,a])=>(p+' '+a+' . <end>').split(' ')), vocab=[...new Set(corpus.flat())],V=vocab.length;
const arr=(n,f)=>Array.from({length:n},(_,i)=>f(i)),sum=a=>a.reduce((x,y)=>x+y,0),dot=(a,b)=>sum(a.map((v,i)=>v*b[i])),add=(a,b)=>a.map((v,i)=>v+b[i]),mv=(m,v)=>m.map(r=>dot(r,v)),soft=a=>{let m=Math.max(...a),e=a.map(v=>Math.exp(v-m));return e.map(v=>v/sum(e))};
function norm(a){let b=a.map(x=>x-sum(a)/a.length),s=Math.sqrt(dot(b,b)/a.length+1e-5);return b.map(x=>x/s)}
let seed=175;
const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296),mat=(n,d=32,g=1)=>arr(n,()=>arr(d,()=>g*(rand()*2-1)*Math.sqrt(3/d)));
const E=mat(V,32,5),P=mat(32,32,1.8),blocks=arr(3,()=>[mat(32),mat(32),mat(32),mat(32,32,.65),mat(128),mat(32,128,.45)]);
function forward(ids,old=[]){
 let rows=old.slice();
 for(let t=rows.length;t<ids.length;t++){
 let x=add(E[ids[t]],P[t]),row={emb:x,l:[]};rows.push(row);
 blocks.forEach(([Q,K,B,O,U,D],l)=>{
 let z=norm(x),q=mv(Q,z),k=mv(K,z),v=mv(B,z),r={q,k,v,z};row.l.push(r);
 let h=arr(4,j=>{let part=a=>a.slice(j*8,j*8+8),scores=rows.map(y=>dot(part(q),part(y.l[l].k))/Math.sqrt(8)),a=soft(scores);
 return {a,scores,mix:arr(8,i=>sum(rows.map((y,s)=>a[s]*y.l[l].v[j*8+i])))}});
 let mix=h.flatMap(y=>y.mix),res=add(x,mv(O,mix)),ff=mv(U,norm(res)).map(y=>Math.max(y,0));
 x=add(res,mv(D,ff));Object.assign(r,{h,mix,res,ff,x});
 });row.out=norm(x);
 }return rows;
}
// Ridge regression in the dual, using one target per distinct training prefix.
let training=new Map();
for(let words of corpus){let ids=words.map(w=>vocab.indexOf(w));forward(ids.slice(0,-1)).forEach((r,i)=>training.set(ids.slice(0,i+1).join(),[r.out,ids[i+1]]))}
let X=[...training.values()],N=X.length,A=X.map(([x,y],i)=>X.map(([z],j)=>dot(x,z)+(i===j?.012:0)).concat(arr(V,k=>k===y?7:0)));
for(let i=0;i<N;i++){let d=A[i][i];A[i]=A[i].map(x=>x/d);A.forEach((r,j)=>{if(i!==j){let scale=r[i];A[j]=r.map((v,k)=>v-scale*A[i][k])}})}
let W=arr(V,k=>arr(32,d=>sum(X.map(([x],i)=>x[d]*A[i][N+k]))));
const names=['Tokens','Embedding','Q · K · V','Attention','Feed-forward','Softmax','Sample'],colors=['#55caff','#a08aff','#ff85bb','#ffcd62','#bd83ff','#4fe5df','#66ffbc'];
let ids=[],base=[],rows=[],s=0,L=0,H=0,probs=[],logits=[],chosen,playing=false,elapsed=0,reused=0,finished=false;
const [temp,topK,topP,cache]=root.querySelectorAll('details input'),fmt=x=>x.toFixed(3),pct=x=>(100*x).toFixed(1)+'%',last=()=>rows.at(-1),word=i=>vocab[i],params=32*(V*2+32)+3*(4*32*32+2*32*128);
topK.max=V;
function infer(){
 reused=cache.checked?rows.length:0;rows=forward(ids,cache.checked?rows:[]);logits=mv(W,last().out);sample();
}
function sample(){
 $('output').textContent=temp.value;
 let p=soft(logits.map(x=>x/temp.value)),order=p.map((v,i)=>({v,i})).sort((a,b)=>b.v-a.v);
 let k=Math.max(1,Math.min(V,Math.floor(+topK.value)||1)),mass=sum(order.slice(0,k).map(o=>o.v)),cum=0;
 probs=order.map((o,j)=>{let keep=j<k&&cum<Math.min(1,Math.max(.05,+topP.value))*mass;if(keep)cum+=o.v;return {...o,w:keep?o.v:0}});
 let u=Math.random();for(let o of probs)o.w/=cum;chosen=(probs.find(o=>(u-=o.w)<=0)||probs[0]).i;
}
function run(){
 let words=$('form input').value.match(/[\p{L}\p{N}]+|[^\s]/gu)||[],next=words.map(w=>vocab.findIndex(t=>t.toLowerCase()===w.toLowerCase()));
 if(!words.length||words.length>31||next.includes(-1)){id('error').textContent='Use 1–31 tokens from this vocabulary · '+vocab.slice(0).filter(w=>w!='<end>').join(' ');return}
 base=next;start()
}
function start(){ids=base.slice();rows=[];finished=false;id('error').textContent='';infer();go(0,0)}
function go(n,l=L){if(finished){finished=false;id('error').textContent=''}s=n;L=l;elapsed=0;playing=false;show()}
function advance(){
 if(finished){start();return}
 if(s===4&&L<2){L++;s=2}
 else if(s===6){
 if(word(chosen)==='<end>'||ids.length>=32){finished=true;playing=false;id('error').textContent=ids.length>=32?'Context full':'Sequence complete · <end>';show();return}
 ids.push(chosen);infer();s=L=0;
 }else s++;
 elapsed=0;show()
}
function back(){
 if(finished){finished=false;id('error').textContent='';go(6)}
 else if(s===2&&L)go(4,L-1);
 else if(!s&&ids.length>base.length){let prev=ids.pop();rows=[];infer();chosen=prev;go(6,2)}
 else go(Math.max(0,s-1),s<=2?0:L)
}
function show(){
 let t=ids.length-1,r=last().l[L],h=r.h[H],j=H*8,token=word(ids[t]),color=colors[s];
 let info=[
 ['Tokenize','Each word or punctuation mark gets a vocabulary index. Select a token below to inspect its embedding.',ids.length+' IDs · '+V+' vocabulary entries'],
 ['Add position','Each coordinate combines a learned-style token lookup and a position lookup. Both tables are fixed here.','X = E[id] + P[position] · 32 values'],
 ['Project Q, K and V','Normalize each row. Three matrices turn it into a query, key and value. Each head takes eight coordinates.','Q = Wq × LN(x) · 3 × 32 × 32 weights'],
 ['Mix context','The query for “'+token+'” scores each available key. Future keys are excluded. The weights blend values, then a projection adds the result to the residual stream.','softmax(QKᵀ / √8 + mask) V'],
 ['Expand and compress','Each position expands independently. ReLU sets negative values to zero. The second projection returns 32 coordinates for the residual addition.','x′ = r + W₂ ReLU(W₁ LN(r))'],
 ['Score vocabulary','The normalized last row scores every token. Temperature changes the distribution. Bars show probabilities before filtering.','p = softmax(Wout × LN(x) / T)'],
 ['Select “'+word(chosen)+'”','Keep the top K, then the smallest ranked set reaching top P of that mass. Renormalize and draw. K = 1 always selects the leader.','Next step · '+(word(chosen)==='<end>'?'stop':'append and repeat')]
 ][s];
 id('step').textContent='0'+(s+1)+' / 07　'+(s>=2&&s<=4?'BLOCK '+(L+1)+' OF 3':'INFERENCE');
 $('h2').textContent=info[0];$('#why').textContent=info[1];$('code').textContent=info[2];
 id('layer').selectedIndex=L;id('head').selectedIndex=H;
 id('stats').textContent=reused+' cached positions reused · '+(ids.length-reused)+' evaluated this pass. '+params.toLocaleString()+' model coefficients.';
 $('strong').textContent=ids.slice(base.length).map(word).join(' ').replace(/ \./g,'.');
 id('play').textContent=playing?'Ⅱ Pause':finished?'Replay':'▶ Play';
 [...id('steps').children].forEach((b,i)=>b.setAttribute('aria-pressed',s===i));
 let box=id('inspect');box.replaceChildren();
 function line(str){let el=document.createElement('div');el.textContent=str;box.append(el);return el}
 function bars(items){items.forEach(([w,v])=>{let d=line(w+'　'+pct(v)),m=document.createElement('meter');m.value=v;d.append(m)})}
 function vector(a){let el=line(a.map(fmt).join('  '));el.className='numbers'}
 if(!s)ids.forEach((v,i)=>{let b=document.createElement('button');b.textContent=word(v)+' · '+v;b.onclick=()=>{go(1);id('pos').selectedIndex=i;id('pos').onchange()};box.append(b)});
 if(s===1){
 let select=document.createElement('select');select.id='pos';select.setAttribute('aria-label','Position');ids.forEach((v,i)=>select.add(new Option(i+' · '+word(v))));box.append(select);select.selectedIndex=t;
 select.onchange=()=>{box.replaceChildren(select);let i=select.selectedIndex;line('Axis 0 · '+fmt(E[ids[i]][0])+' + '+fmt(P[i][0])+' = '+fmt(rows[i].emb[0]));vector(rows[i].emb)};select.onchange()
 }
 if(s===2){line('q['+j+'] = Σ Wq['+j+',i] × z[i] = '+fmt(r.q[j]));['q','k','v'].forEach((k,i)=>{line(k.toUpperCase()+' · head '+(H+1)).className='key'+i;vector(r[k].slice(j,j+8))})}
 if(s===3){line('Self score · '+fmt(h.scores[t])+' → '+pct(h.a[t]));bars(ids.map((v,i)=>[word(v),h.a[i]]));line('Blended head vector');vector(h.mix)}
 if(s===4){line(r.ff.filter(x=>x>0).length+' / 128 active · 8,192 weights');line('Axis 0 · '+fmt(r.res[0])+' + '+fmt(r.x[0]-r.res[0])+' = '+fmt(r.x[0]));vector(r.x)}
 if(s>=5){line(s===5?'Top logits · '+fmt(logits[probs[0].i])+' / '+fmt(logits[probs[1].i]):'After filtering');bars(probs.slice(0,6).map(o=>[word(o.i),s===5?o.v:o.w]))}
}
examples.forEach(([p],i)=>id('examples').add(new Option(p.replace('The capital of ','').replace(/ is$/,''),i)));
id('examples').onchange=e=>{$('form input').value=examples[e.target.value][0];run()};
$('form').onsubmit=e=>{e.preventDefault();run()};id('restart').onclick=start;id('back').onclick=back;
id('next').onclick=()=>{playing=false;advance()};id('play').onclick=()=>{if(finished)start();playing=!playing;show()};
id('head').onchange=e=>{H=e.target.selectedIndex;go(3)};id('layer').onchange=e=>go(s>=2&&s<=4?s:3,e.target.selectedIndex);
for(let e of [temp,topK,topP])e.oninput=()=>{sample();go(s===6?6:5,2)};
cache.onchange=()=>{rows=rows.slice(0,-1);infer();show()};
names.forEach((n,i)=>{let b=document.createElement('button');b.textContent=n;b.onclick=()=>go(i,i<2?0:i>4?2:L);id('steps').append(b)});
// Perspective camera. All points and quadratic paths are defined in world space.
let yaw=-.32,pitch=.25,zoom=1,focus=0,spread=1,drag=null,targets=[],prev=0,time=0,width,height,scale;
const Xs=[-420,-293,-175,-15,161,310,433],pi=Math.PI;
function project([x,y,z]){
 x=x*spread-focus;
 let u=x*Math.cos(yaw)+z*Math.sin(yaw),d=z*Math.cos(yaw)-x*Math.sin(yaw),v=y*Math.cos(pitch)+d*Math.sin(pitch),k=scale*1200/Math.max(240,1200-d*Math.cos(pitch)+y*Math.sin(pitch));
 return [width/2+u*k,height/2+v*k,k]
}
function path(points,c,w=1,alpha=1,fill=false){
 ctx.globalAlpha=alpha;ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.strokeStyle=ctx.fillStyle=c;ctx.lineWidth=w;if(fill)ctx.fill();else ctx.stroke()
}
let sprites={};
function light(p,c,r,alpha=1){
 let [x,y,k]=project(p),size=Math.max(1,k*r);
 if(!sprites[c]){let el=document.createElement('canvas');el.width=el.height=64;let g=el.getContext('2d'),grad=g.createRadialGradient(32,32,0,32,32,32);
 [[0,'#ffffff'],[.115,c],[.26,c+'90'],[1,c+'00']].forEach(([v,col])=>grad.addColorStop(v,col));g.fillStyle=grad;g.fillRect(0,0,64,64);sprites[c]=el}
 ctx.globalAlpha=alpha;ctx.drawImage(sprites[c],x-size,y-size,size*2,size*2)
}
function glass(x,y,z,w,h,d,c){
 let a=arr(8,i=>project([x+(i&1?1:-1)*w/2,y+(i&2?1:-1)*h/2,z+(i&4?1:-1)*d/2]));
 for(let face of [[0,1,3,2],[0,4,5,1],[1,5,7,3],[4,5,7,6],[0,4,6,2],[2,3,7,6]]){
 let pts=face.map(i=>a[i]);path(pts,c,1,.062,true);path([...pts,pts[0]],c,.85,.48)}
}
function label(p,str,c,stage){
 let [x,y]=project(p);ctx.font='600 12px system-ui';let w=ctx.measureText(str).width+16;
 ctx.globalAlpha=.96;ctx.fillStyle='#081329';ctx.beginPath();ctx.roundRect(x-w/2,y-12,w,24,7);ctx.fill();ctx.strokeStyle=c;ctx.lineWidth=stage===s?1.6:.65;ctx.stroke();ctx.textAlign='center';ctx.fillStyle=c;ctx.fillText(str,x,y+4);targets.push({x,y,w,h:26,stage})
}
function beam(a,b,c,bend,phase,alpha=.32,w=1){
 let pt=t=>a.map((v,i)=>v+(b[i]-v)*t+(i===1?bend:i===2?bend*.5:0)*4*t*(1-t));
 path(arr(17,i=>project(pt(i/16))),c,w,alpha);light(pt((time*.42+phase)%1),c,8+w*2,.88)
}
let stars=arr(400,()=>[rand(),rand(),rand()]);
function paint(dt){
 let rect=canvas.getBoundingClientRect(),dpr=Math.min(2,devicePixelRatio);width=rect.width;height=rect.height;
 if(!width||!height)return;
 if(canvas.width!==Math.round(width*dpr)||canvas.height!==Math.round(height*dpr)){canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr)}
 ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,width,height);targets=[];
 let mode=id('mode').selectedIndex,lerp=1-Math.exp(-dt*4);
 focus+=((mode===2?1:mode===1?.095:0)*Xs[s]*spread-focus)*lerp;
 scale=Math.min(width/(1080*spread),height/540)*zoom*(mode===2?2.65:mode===1?1.01:1);
 ctx.fillStyle='#adceff';stars.forEach(([x,y,r])=>{ctx.globalAlpha=.15+r*.48;ctx.fillRect((x*width+yaw*18+width*10)%width,y*height,r*1.6,r*1.6)});
 for(let i=-10;i<=10;i++){path([project([i*60,202,-450]),project([i*60,202,450])],'#63acff',.7,.095);path([project([-600,202,i*50]),project([600,202,i*50])],'#63acff',.7,.095)}
 let r=last().l[L],h=r.h[H],n=ids.length,Y=i=>(i-(n-1)/2)*Math.min(56,290/n),C=colors;
 ctx.globalCompositeOperation='lighter';
 for(let i=0;i<6;i++)for(let j=0;j<10;j++)beam([Xs[i],(j-5)*19,0],[Xs[i+1],(j-5)*(i===5?3:16),0],C[i],Math.sin(j*8)*22,j*.13,i===s?.5:.16);
 for(let i=0;i<n;i++){
 glass(-420,Y(i),0,70,Math.min(38,240/n),48,C[0]);
 beam([-420,Y(i),0],[-290,Y(i),0],C[0],0,i*.22);
 let a=h.a[i];beam([-105,Y(n-1),10],[42,Y(i),10],C[3],-62-i*12,.12*i,.22+.75*a,1+6*a);
 light([42,Y(i),10],C[3],13+24*a);
 }
 function panel(x,y,z,values,cols,c,step){
 let count=values.length/cols;glass(x,y,z,8,count*step+8,cols*step+8,c);
 values.forEach((v,i)=>light([x+5,y+(Math.floor(i/cols)-(count-1)/2)*step,z+(i%cols-(cols-1)/2)*step],c,step*.78,.18+.81*Math.min(1,Math.abs(v))))
 }
 panel(-293,0,0,rows.flatMap(a=>a.emb).slice(-256),8,C[1],Math.min(15,315/Math.min(32,4*n)));
 let qc=['#50ffab','#ff9950','#ff64ad'];
 ['q','k','v'].forEach((k,i)=>panel(-175,(i-1)*109,0,rows.slice(-8).flatMap(a=>a.l[L][k].slice(8*H,8*H+8)),8,qc[i],12));
 for(let b=0;b<3;b++){let z=(b-L)*66;glass(-20,0,z,134,310,37,C[3]);if(b===L)rows.forEach((a,i)=>a.l[b].h[H].a.forEach((v,j)=>light([-76+j*112/Math.max(1,n-1),Y(i),z],C[3],5+17*v,.5+v*.5)))}
 for(let j=0;j<4;j++)beam([-220,145,j*10],[233,145,j*10],'#4ddeff',50+j*5,.24*j,.44);
 let pos=(col,i)=>[99+col*62,(Math.floor(i/8)-(col===1?7.5:1.5))*(col===1?19:54),(i%8-3.5)*17];
 for(let i=0;i<128;i++){let mid=pos(1,i),a=pos(0,i%32),b=pos(2,(i*7)%32);
 path([a,mid,b].map(project),C[4],.65,r.ff[i]>.1?.29:.06);light(mid,C[4],r.ff[i]>0?11:4);if(i<32){light(a,'#ffa2ff',11);light(b,'#8eafff',11)}}
 probs.slice(0,7).forEach((o,i)=>{let len=9+o.v*200,c=[C[6],C[5],C[0],C[1],C[2],C[3],'#ff745c'][i];glass(310,100-len/2,(i-3)*27,39,len,20,c);light([310,100-len,(i-3)*27],c,16)});
 glass(433,0,0,77,77,77,C[6]);light([433,0,0],C[6],74,.63);
 if(s===6)beam([433,0,0],[-420,0,0],C[6],-246,0,.75,2);
 ctx.globalCompositeOperation='source-over';
 Xs.forEach((x,i)=>{let [a,b,k]=project([x,0,0]);targets.unshift({x:a,y:b,w:108*k,h:290*k,stage:i})});
 if((n<=8&&width>520)||mode===2)ids.forEach((v,i)=>label([-420,Y(i),26],word(v),C[0],0));
 if(width>520||mode===2)qc.forEach((c,i)=>label([-175,(i-1)*109,62],'QKV'[i],c,2));
 label([433,0,40],s===6?word(chosen):'?',C[6],6);
 Xs.forEach((x,i)=>{if((width>970&&height>470)||s===i||mode===2)label([x,-185-(i%2)*24,0],names[i],C[i],i)});
 ctx.globalAlpha=1;
}
function center(){yaw=-.32;pitch=.25;zoom=1}
id('reset').onclick=center;
id('spread').onclick=e=>{spread=spread===1?1.4:1;e.target.textContent=spread===1?'Explode':'Collapse'};
canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY,yaw,pitch]};
canvas.onpointermove=e=>{if(drag){yaw=drag[2]+(e.clientX-drag[0])*.008;pitch=Math.max(-1.5,Math.min(1.5,drag[3]+(e.clientY-drag[1])*.007))}};
canvas.onpointercancel=()=>drag=null;
canvas.onpointerup=e=>{if(drag&&Math.hypot(e.clientX-drag[0],e.clientY-drag[1])<5){
 let hit=targets.slice().reverse().find(o=>Math.abs(o.x-e.offsetX)<o.w/2&&Math.abs(o.y-e.offsetY)<o.h/2);if(hit)id('steps').children[hit.stage].click()}drag=null};
canvas.onwheel=e=>{e.preventDefault();zoom=Math.min(4,Math.max(.45,zoom*Math.exp(-e.deltaY*.001)))};
let raf;
function frame(now){
 if(!dlg.open||!host.isConnected)return;
 let dt=Math.min(.1,(now-prev)/1000);prev=now;
 if(playing){elapsed+=dt*parseFloat(id('speed').value);if(elapsed>=3)advance()}
 if(playing && !drag && id('mode').selectedIndex===1 && !matchMedia('(prefers-reduced-motion: reduce)').matches){yaw+=(-.32+.13*Math.sin(time*.42)-yaw)*dt*1.8;pitch+=(.25+.1*Math.cos(time*.42)-pitch)*dt*1.8}
 if(playing||!matchMedia('(prefers-reduced-motion: reduce)').matches)time+=dt;
 paint(dt);raf=requestAnimationFrame(frame)
}
id('launch').onclick=()=>{dlg.showModal();if(!ids.length)run();cancelAnimationFrame(raf);raf=requestAnimationFrame(frame)};
id('close').onclick=()=>dlg.close();dlg.onclose=()=>{playing=false;cancelAnimationFrame(raf);show()};
}
