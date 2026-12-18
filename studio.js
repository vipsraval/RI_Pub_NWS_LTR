'use strict';
function mountTransformer(host){
const root=host.attachShadow({mode:'open'});
root.innerHTML=`<link rel="stylesheet" href="studio.css?v=2">
<button id="launch">▶　Open 3D Transformer Studio　↗</button>
<dialog><header><b><i>RI</i> Transformer Studio</b><small>INFERENCE LAB　/　01</small><button id="close" aria-label="Close studio">✕</button></header>
<main><section><canvas aria-label="Rotatable 3D transformer. Select a stage below to inspect it."></canvas>
<nav><select id="mode" aria-label="Camera"><option>Universe</option><option selected>Journey</option><option>Microscope</option></select><button id="reset">Recenter</button><button id="spread">Explode</button></nav>
<div id="hint"><span id="action"></span><input id="scrub" aria-label="Current step progress" type="range" min="0" max="1000" value="0"></div></section>
<aside><small id="step"></small><h2></h2><p id="why"></p><code></code>
<div class="row">Layer <select id="layer"><option>1</option><option>2</option><option>3</option></select> Head <select id="head"><option>1</option><option>2</option><option>3</option><option>4</option></select></div>
<div id="inspect"></div><details><summary>Sampling & KV cache</summary>
<label>Temperature <output></output><input type="range" min=".2" max="2" step=".1" value="1"></label>
<label>Top K <input type="number" min="1" value="1"></label>
<label>Top P <input type="number" step=".05" min=".05" max="1" value="1"></label>
<label><input type="checkbox" checked> Reuse stored keys and values</label><p id="stats"></p></details>
<p class="note">Teaching model · 3 fixed random blocks with a fitted output layer. Trained on the example sentences only. Drag the progress slider to inspect a step. Motion replays computed values and representative connections.</p></aside></main>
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
 if(word(chosen)==='<end>'||ids.length>=32){finished=true;elapsed=3;playing=false;id('error').textContent=ids.length>=32?'Context full':'Sequence complete · <end>';show();return}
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
 if(s>=5){line(s===5?'Top logits · '+fmt(logits[probs[0].i])+' / '+fmt(logits[probs[1].i]):'After filtering');let visible=probs.slice(0,6);if(s===6&&!visible.some(o=>o.i===chosen))visible[5]=probs.find(o=>o.i===chosen);bars(visible.map(o=>[word(o.i),s===5?o.v:o.w]))}
}
examples.forEach(([p],i)=>id('examples').add(new Option(p.replace('The capital of ','').replace(/ is$/,''),i)));
id('examples').onchange=e=>{$('form input').value=examples[e.target.value][0];run()};
$('form').onsubmit=e=>{e.preventDefault();run()};id('restart').onclick=start;id('back').onclick=back;
id('next').onclick=()=>{playing=false;advance()};id('play').onclick=()=>{if(finished)start();playing=!playing;show()};
id('head').onchange=e=>{H=e.target.selectedIndex;go(3)};id('layer').onchange=e=>go(s>=2&&s<=4?s:3,e.target.selectedIndex);
for(let e of [temp,topK,topP])e.oninput=()=>{sample();go(s===6?6:5,2)};
cache.onchange=()=>{rows=rows.slice(0,Math.max(0,ids.length-base.length?ids.length-1:0));infer();go(0,0)};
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
 ctx.globalAlpha=alpha*intensity;ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.strokeStyle=ctx.fillStyle=c;ctx.lineWidth=w;if(fill)ctx.fill();else ctx.stroke()
}
let sprites={};
function light(p,c,r,alpha=1){
 let [x,y,k]=project(p),size=Math.max(1,k*r);
 if(!sprites[c]){let el=document.createElement('canvas');el.width=el.height=64;let g=el.getContext('2d'),grad=g.createRadialGradient(32,32,0,32,32,32);
 [[0,'#ffffff'],[.115,c],[.26,c+'90'],[1,c+'00']].forEach(([v,col])=>grad.addColorStop(v,col));g.fillStyle=grad;g.fillRect(0,0,64,64);sprites[c]=el}
 ctx.globalAlpha=alpha*intensity;ctx.drawImage(sprites[c],x-size,y-size,size*2,size*2)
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
const clamp=v=>Math.max(0,Math.min(1,v));
function pulse(a,b,c,bend,t,w=2){
 if(t<0)return;
 let pt=u=>a.map((v,i)=>v+(b[i]-v)*u+(i===1?bend:0)*4*u*(1-u));
 let end=clamp(t);
 path(arr(18,i=>project(pt(end*i/17))),c,w,t>1?.24:.66);
 if(t<=1){light(pt(end),c,13+w*2);light(pt(Math.max(0,end-.045)),c,8,.5)}
 return pt(end)
}
let intensity=1,lastMode,lastSpread;
const scrub=id('scrub'),caption=id('action');
scrub.oninput=()=>{playing=false;elapsed=3*scrub.value/1000;if(finished){finished=false;id('error').textContent=''}show()};
let stars=arr(400,()=>[rand(),rand(),rand()]);
function paint(dt){
 let rect=canvas.getBoundingClientRect(),dpr=Math.min(2,devicePixelRatio);width=rect.width;height=rect.height;
 if(!width||!height)return;
 if(canvas.width!==Math.round(width*dpr)||canvas.height!==Math.round(height*dpr)){canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr)}
 ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,width,height);targets=[];
 let mode=id('mode').selectedIndex,lerp=1-Math.exp(-dt*4);
 const targetFocus=(mode===2?1:mode===1?.095:0)*Xs[s]*spread;
 if(playing||elapsed===0||mode!==lastMode||spread!==lastSpread)focus+=(targetFocus-focus)*(playing?lerp:1);
 lastMode=mode;lastSpread=spread;
 scale=Math.min(width/(1080*spread),height/540)*zoom*(mode===2?2.65:mode===1?1.01:1);
 ctx.fillStyle='#adceff';stars.forEach(([x,y,r])=>{ctx.globalAlpha=.15+r*.48;ctx.fillRect((x*width+yaw*18+width*10)%width,y*height,r*1.6,r*1.6)});
 for(let i=-10;i<=10;i++){path([project([i*60,202,-450]),project([i*60,202,450])],'#63acff',.7,.095);path([project([-600,202,i*50]),project([600,202,i*50])],'#63acff',.7,.095)}
 let r=last().l[L],h=r.h[H],n=ids.length,Y=i=>(i-(n-1)/2)*Math.min(56,290/n),C=colors;
 const p=finished?1:clamp(elapsed/3), phase=(a,b)=>(p-a)/(b-a);
 const end=word(chosen)==='<end>'||n>=32,active=n-reused;
 const focusToken=word(ids[n-1]), sub='Block '+(L+1)+' · ';
 const actions=[
 reused?'Read new token “'+focusToken+'” · reuse '+reused+' cached positions':'Read '+n+' token IDs in order',
 'Add token and position vectors for '+active+' position'+(active===1?'':'s'),
 sub+'project '+active+' new row'+(active===1?'':'s')+' into Q, K and V',
 sub+'head '+(H+1)+' · '+(p<.34?'score keys for “'+focusToken+'”':p<.74?'mix values by attention weight':'project heads and add residual'),
 sub+(p<.42?'expand 32 → 128':p<.56?'ReLU keeps '+r.ff.filter(x=>x>0).length+' positive activations':p<.83?'compress to 32 and add residual':L<2?'pass to block '+(L+2):'final hidden state ready'),
 p<.45?'Project the last row to '+V+' logits':'Normalize scores at temperature '+temp.value,
 finished?'Stopped · '+(n>=32?'context full':'end token'):p<.42?'Select “'+word(chosen)+'” · '+pct(probs.find(o=>o.i===chosen).w)+' after filtering':end?'Stop · no token appended':'Append “'+word(chosen)+'” at position '+n
 ];
 if(caption.textContent!==actions[s])caption.textContent=actions[s];
 scrub.value=Math.round(p*1000);
 const dim=i=>intensity=i===s?1:i<s?.46:.22;
 const src=[-293,0,0],out=[223,0,0],cube=[433,0,0];
 let qc=['#50ffab','#ff9950','#ff64ad'],packet=null;
 ctx.globalCompositeOperation='lighter';
 dim(0);
 for(let i=0;i<n;i++){
 let t=clamp(p*active-(i-reused));
 intensity=i<reused?.26:s===0?.22+.78*t:.55;
 glass(-420,Y(i),0,70,Math.min(38,240/n),48,C[0]);
 if(s===0&&i>=reused&&t>0)light([-420,Y(i),0],C[0],30,t);
 if(s===1&&i>=reused){intensity=1;pulse([-420,Y(i),0],[-293,Y(i),0],C[1],0,(p-.36*(i-reused)/active)/.61)}
 }
 function panel(x,y,z,values,cols,c,step,progress){
 let count=values.length/cols;glass(x,y,z,8,count*step+8,cols*step+8,c);
 values.forEach((v,i)=>light([x+5,y+(Math.floor(i/cols)-(count-1)/2)*step,z+(i%cols-(cols-1)/2)*step],c,step*.78,(i/values.length<progress?1:.07)*(.18+.81*Math.min(1,Math.abs(v)))))
 }
 const portion=stage=>s===stage?(Math.max(0,Math.min(8,n)-active)+clamp(phase(.32,.98))*active)/Math.min(8,n):1;
 dim(1);panel(-293,0,0,rows.flatMap(a=>a.emb).slice(-256),8,C[1],Math.min(15,315/Math.min(32,4*n)),portion(1));
 dim(2);
 ['q','k','v'].forEach((k,i)=>{
 let y=(i-1)*109;
 panel(-175,y,0,rows.slice(-8).flatMap(a=>a.l[L][k].slice(8*H,8*H+8)),8,qc[i],12,portion(2));
 if(s===2)for(let j=reused;j<n;j++)pulse(L?out:[-293,Y(j),0],[-175,y,0],qc[i],L?-135:0,(p-.32*(j-reused)/active)/.62,1.4)
 });
 dim(3);
 for(let b=0;b<3;b++){let z=(b-L)*66;glass(-20,0,z,134,310,37,C[3]);if(b===L)rows.forEach((a,i)=>a.l[b].h[H].a.forEach((v,j)=>light([-76+j*112/Math.max(1,n-1),Y(i),z],C[3],5+17*v,(.5+v*.5)*(s===3&&i>=reused?clamp(phase(.12,.34)):1))))}
 if(s===3){
 pulse([-175,-109,0],[-76,Y(n-1),0],qc[0],-24,phase(0,.26));
 pulse([-175,0,0],[-76,0,0],qc[1],0,phase(0,.26));
 h.a.forEach((a,i)=>{
 let cell=[-76+i*112/Math.max(1,n-1),Y(n-1),0];
 pulse([-175,109,0],cell,qc[2],-26,phase(.26,.46),.7+4*a);
 pulse(cell,[55,0,0],C[3],-24-i*2,phase(.46,.75),.6+9*a);
 });
 pulse([55,0,0],[99,0,0],C[3],0,phase(.75,.99));
 pulse(L?out:src,[99,0,0],'#4ddeff',175,phase(.04,.99));
 }
 dim(4);
 let pos=(col,i)=>[99+col*62,(Math.floor(i/8)-(col===1?7.5:1.5))*(col===1?19:54),(i%8-3.5)*17];
 for(let i=0;i<128;i++){
 let mid=pos(1,i),a=pos(0,i%32),b=pos(2,(i*7)%32),v=r.ff[i],delay=(i%8)*.014;
 path([a,mid,b].map(project),C[4],.65,v>0?.21:.045);
 if(s===4){
 if(p<.43)pulse(a,mid,C[4],0,phase(delay,.32+delay),.65);
 if(v>0&&p>=.49)pulse(mid,b,'#efa1ff',0,phase(.49+delay,.72+delay),.6+Math.min(1.4,v));
 }
 light(mid,C[4],v>0?9+Math.min(6,4*v):4,s===4?clamp(phase(.23,.42)):1);
 if(i<32){light(a,'#ffa2ff',11);light(b,'#8eafff',11,s===4?clamp(phase(.6,.83)):1)}
 }
 if(s===4)pulse([99,0,0],out,'#4ddeff',162,phase(.01,.83));
 dim(5);
 let ranked=probs.slice(0,7),pick=probs.find(o=>o.i===chosen);
 if(s===6&&!ranked.includes(pick))ranked[6]=pick;
 ranked.forEach((o,i)=>{
 let z=(i-3)*27,len=9+(s===6?o.w:o.v)*200*(s===5?clamp(phase(.4,.94)):1),c=[C[6],C[5],C[0],C[1],C[2],C[3],'#ff745c'][i];
 if(s===5)pulse(out,[310,100,z],c,0,phase(i*.018,.36+i*.018),1);
 if(s===6)intensity=o.i===chosen?1:o.w?.5:.1;
 if(s>=5){glass(310,100-len/2,z,39,len,20,c);light([310,100-len,z],c,16)}
 else glass(310,95,z,39,10,20,c);
 if(s===6&&o.i===chosen&&!finished)pulse([310,100-len,z],cube,C[6],-28,phase(0,.42),3)
 });
 dim(6);glass(433,0,0,77,77,77,C[6]);light(cube,C[6],74,s===6?.22+.6*clamp(phase(.2,.42)):.23);
 if(s===6&&!end&&!finished&&p>=.45)packet=pulse(cube,[-420,n/2*Math.min(56,290/(n+1)),0],C[6],-212,phase(.45,1),2);
 intensity=1;
 ctx.globalCompositeOperation='source-over';
 Xs.forEach((x,i)=>{let [a,b,k]=project([x,0,0]);targets.unshift({x:a,y:b,w:108*k,h:290*k,stage:i})});
 if((n<=8&&width>520)||mode===2)ids.forEach((v,i)=>label([-420,Y(i),26],word(v),C[0],0));
 if(width>520||mode===2)qc.forEach((c,i)=>label([-175,(i-1)*109,62],'QKV'[i],c,2));
 label([433,0,40],s===6&&p>=.42?word(chosen):'?',C[6],6);
 Xs.forEach((x,i)=>{if((width>970&&height>470)||s===i||mode===2)label([x,-185-(i%2)*24,0],names[i],C[i],i)});
 if(packet)label(packet,word(chosen),C[6],6);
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
 if(playing)time+=dt*parseFloat(id('speed').value);
 paint(dt);raf=requestAnimationFrame(frame)
}
id('launch').onclick=()=>{dlg.showModal();if(!ids.length)run();cancelAnimationFrame(raf);raf=requestAnimationFrame(frame)};
id('close').onclick=()=>dlg.close();dlg.onclose=()=>{playing=false;cancelAnimationFrame(raf);show()};
}
