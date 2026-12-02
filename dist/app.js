import {METHODS, problem, solve, pinnPredict, metrics} from './solver.js';
const $=id=>document.getElementById(id);
const format=x=>!Number.isFinite(x)?'—':x===0?'0':Math.abs(x)<.001?x.toExponential(2):Number(x.toPrecision(4)).toString();
const millis=x=>x<1?`${x.toFixed(3)} ms`:`${x.toFixed(2)} ms`;
const median=values=>[...values].sort((a,b)=>a-b)[Math.floor(values.length/2)];
let models={},archive=[],current=null,running=false;
const selected=()=>[...document.querySelectorAll('input[name=method]:checked')].map(el=>el.value);

function config(){
  if(!$('controls').reportValidity())throw Error('Check the input values.');
  return {kind:$('equation').value,a:Number($('param-a').value),b:Number($('param-b').value),
          y0:Number($('initial').value),end:Number($('end-time').value),steps:Number($('steps').value)};
}
function describe(){
  const kind=$('equation').value;
  $('label-a').textContent=kind==='logistic'?'Capacity a':'Driving force a';
  $('label-b').textContent=kind==='logistic'?'Growth rate b':kind==='decay'?'Decay rate b':'Drag coefficient b';
  $('param-a').disabled=kind==='decay';
  $('formula').textContent={linear:'du/dt = a − b u',quadratic:'du/dt = a − b u |u|',decay:'dy/dt = −b y',logistic:'dy/dt = b y (1 − y/a)'}[kind];
  $('model-description').textContent=['linear','quadratic'].includes(kind)?'A reduced, nondimensional velocity model.':kind==='decay'?'A state-dependent linear test equation.':'Growth toward the carrying capacity a.';
  $('steps-value').textContent=$('steps').value;
}
function pinnAllowed(c){
  if(!['linear','quadratic'].includes(c.kind))return 'The fluid PINN is available for the two fluid models.';
  if(c.y0!==0)return 'The fluid PINN was trained with initial velocity 0. Set the initial value to 0 to compare it.';
  if(c.a<.5||c.a>1.5||c.b<.5||c.b>1.5||c.end>1)return 'The fluid PINN is restricted to a,b ∈ [0.5, 1.5] and end time ≤ 1. Set b to 1 to try it.';
  if(!models[c.kind])return 'The saved fluid model could not be loaded. Serve this page over HTTP and check the data files.';
  return null;
}
function measured(fn){
  fn();const times=[];let solution;
  for(let i=0;i<7;i++){const start=performance.now();solution=fn();times.push(performance.now()-start);}
  return {solution,time:median(times)};
}
async function run(){
  if(running)return;
  running=true;
  const button=$('controls').querySelector('button[type=submit]');button.disabled=true;
  $('run-status').textContent='Computing trajectories…';
  await new Promise(resolve=>requestAnimationFrame(resolve));
  try{
    const c=config(),p=problem(c.kind,c.a,c.b,c.y0),results={};
    for(const method of ['euler','rk2','rk4','eu1']){
      try{
        const {solution,time}=measured(()=>solve(p,method,c));
        results[method]={...solution,time,...metrics(solution,p)};
      }catch(error){results[method]={error:error.message};}
    }
    const reason=pinnAllowed(c);
    if(!reason){
      const model=models[c.kind],t=Array.from({length:c.steps+1},(_,i)=>i*c.end/c.steps);
      const {solution:y,time}=measured(()=>t.map(x=>pinnPredict(model,x,c.a,c.b)));
      const sol={t,y,nfev:0,corrections:0,predict:x=>pinnPredict(model,x,c.a,c.b)};
      results.pinn={...sol,time,...metrics(sol,p)};
    }else results.pinn={error:reason};
    current={c,p,results};render();
    $('run-status').textContent=`${c.steps} steps · t ∈ [0, ${c.end}]`;
  }catch(error){
    $('notices').replaceChildren(notice(error.message,true));
    $('run-status').textContent='Check the experiment settings';
  }finally{running=false;button.disabled=false;}
}
function notice(message,error=false){const node=document.createElement('div');node.className=`notice${error?' error':''}`;node.textContent=message;return node;}
function render(){
  if(!current)return;
  const {c,p,results}=current,active=selected();
  $('notices').replaceChildren();
  if(!active.length)$('notices').append(notice('Choose at least one method to display.'));
  for(const key of active)if(results[key]?.error)$('notices').append(notice(`${METHODS[key].name}: ${results[key].error}`,key!=='pinn'));
  const series=active.filter(k=>results[k]&&!results[k].error).map(key=>({key,...METHODS[key],...results[key]}));
  const ref=Array.from({length:401},(_,i)=>i*c.end/400);
  drawChart($('trajectory'),[
    {key:'exact',name:'Exact reference',color:'#344d40',t:ref,y:ref.map(p.exact),predict:p.exact},...series
  ],false,c.end);
  drawChart($('error-chart'),series.map(s=>({...s,y:s.t.map((t,i)=>Math.max(Math.abs(s.y[i]-p.exact(t)),1e-16)),
                    predict:t=>Math.max(Math.abs(s.predict(t)-p.exact(t)),1e-16)})),true,c.end);
  $('legend').innerHTML=`<span><i class="legend-line exact"></i>Exact reference</span>`+series.map(s=>`<span><i class="legend-line" style="border-color:${s.color}"></i>${s.name}</span>`).join('');
  $('comparison-body').innerHTML=series.map(s=>`<tr data-method="${s.key}" class="${s.key===$('inspect').value?'highlight':''}"><td><span class="swatch" style="background:${s.color}"></span>${s.name}</td><td>${format(s.max)}</td><td>${format(s.rmse)}</td><td>${s.key==='pinn'?'0 (inference)':s.nfev.toLocaleString()}</td><td>${millis(s.time)}</td></tr>`).join('');
  updateMetrics();
}
function updateMetrics(){
  if(!current)return;
  const method=$('inspect').value,s=current.results[method],c=current.c;
  $('metric-error').textContent=s&&!s.error?format(s.max):'Unavailable';
  $('metric-step').textContent=format(c.end/c.steps);
  $('metric-step-note').textContent=method==='pinn'?'evaluation grid spacing':'uniform time grid';
  $('metric-calls').textContent=s&&!s.error?s.nfev.toLocaleString():'—';
  $('metric-calls-note').textContent=method==='pinn'?'inference only; training separate':'cost of this solve';
  $('metric-time').textContent=s&&!s.error?millis(s.time):'—';
  document.querySelectorAll('#comparison-body tr').forEach(row=>row.classList.toggle('highlight',row.dataset.method===method));
}
function drawChart(container,series,logarithmic,end){
  const W=800,H=logarithmic?210:315,L=61,R=22,T=18,B=36,pw=W-L-R,ph=H-T-B;
  let values=series.flatMap(s=>s.y).filter(Number.isFinite);
  if(!values.length)values=logarithmic?[1e-16,1]:[0,1];
  let min,max;
  if(logarithmic){min=Math.floor(Math.log10(Math.max(1e-16,Math.min(...values))));max=Math.ceil(Math.log10(Math.max(1e-15,Math.max(...values))));if(max-min<2)min=max-2;}
  else{min=Math.min(0,...values);max=Math.max(...values);const pad=Math.max((max-min)*.12,.03);min-=pad;max+=pad;}
  const xx=t=>L+t/end*pw, yy=y=>T+(max-(logarithmic?Math.log10(Math.max(y,1e-16)):y))/(max-min)*ph;
  let content='';
  for(let i=0;i<=4;i++){
    const y=T+i*ph/4,value=max-i*(max-min)/4;
    content+=`<line class="grid" x1="${L}" x2="${W-R}" y1="${y}" y2="${y}"/><text x="${L-12}" y="${y+4}" text-anchor="end">${logarithmic?`10^${Number(value.toFixed(1))}`:Number(value.toPrecision(3))}</text>`;
  }
  for(let i=0;i<=5;i++){
    const x=L+i*pw/5;
    content+=`<line class="grid" x1="${x}" x2="${x}" y1="${T}" y2="${H-B}"/><text x="${x}" y="${H-13}" text-anchor="middle">${Number((i*end/5).toPrecision(3))}</text>`;
  }
  content+=`<line class="axis" x1="${L}" x2="${W-R}" y1="${H-B}" y2="${H-B}"/><text x="${W-R}" y="${H-1}" text-anchor="end">time</text>`;
  for(const s of series){
    // Evaluate EU1's integrated derivative field between nodes; baselines are linear.
    const points=logarithmic?s.t:Array.from({length:401},(_,i)=>i*end/400);
    const path=points.map((t,i)=>`${i?'L':'M'}${xx(t).toFixed(2)},${yy(logarithmic?s.y[i]:s.predict(t)).toFixed(2)}`).join(' ');
    content+=`<path class="curve${s.key==='exact'?' exact':''}" stroke="${s.color}" d="${path}"/>`;
  }
  container.innerHTML=`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${logarithmic?'Absolute nodal error on a logarithmic scale':'Solution against time'}"><title>${logarithmic?'Absolute nodal error':'Solution trajectory'}</title><desc>Use the comparison table for numerical accuracy and cost values.</desc>${content}<line class="crosshair" x1="0" x2="0" y1="${T}" y2="${H-B}" visibility="hidden"/><rect class="interaction" x="${L}" y="${T}" width="${pw}" height="${ph}" fill="transparent"/></svg><div class="tooltip" hidden></div>`;
  const svg=container.querySelector('svg'),overlay=container.querySelector('.interaction'),tip=container.querySelector('.tooltip'),line=container.querySelector('.crosshair');
  overlay.addEventListener('pointermove',event=>{
    const rect=svg.getBoundingClientRect(),x=(event.clientX-rect.left)/rect.width*W;
    const t=Math.max(0,Math.min(end,(x-L)/pw*end));
    line.setAttribute('x1',xx(t));line.setAttribute('x2',xx(t));line.setAttribute('visibility','visible');
    tip.innerHTML=`<b>t = ${t.toFixed(4)}</b>`+series.map(s=>`<div><span>${s.name}</span><span>${format(s.predict(t))}</span></div>`).join('');
    tip.hidden=false;
    tip.style.left=`${Math.max(0,Math.min(container.clientWidth-190,event.clientX-rect.left+14))}px`;
    tip.style.top='20px';
  });
  overlay.addEventListener('pointerleave',()=>{tip.hidden=true;line.setAttribute('visibility','hidden');});
}
function showArchive(){
  const kind=$('archive-case').value;
  const groups=new Map();
  for(const row of archive.filter(r=>r.case===kind&&Number(r.steps)===16)){
    if(!groups.has(row.method))groups.set(row.method,[]);groups.get(row.method).push(row);
  }
  $('archive-body').innerHTML=[...groups].map(([method,rows])=>{
    const value=key=>median(rows.map(r=>Number(r[key]))),key=method==='eu1_correction'?'eu1':method;
    const name=METHODS[key]?.name||'RF2-style Picard',color=METHODS[key]?.color||'#8b97a0';
    return `<tr><td><span class="swatch" style="background:${color}"></span>${name}</td><td>${format(value('node_max_error'))}</td><td>${format(value('rmse'))}</td><td>${value('nfev').toLocaleString()}</td><td>${millis(value('solve_s')*1000)}</td></tr>`;
  }).join('')||'<tr><td colspan="5">Archive unavailable. Check the data files.</td></tr>';
}
function exportCSV(){
  if(!current)return;
  const keys=selected().filter(k=>!current.results[k]?.error),{c,p,results}=current;
  const lines=[['equation','a','b','initial_value','end_time','steps','time','exact',...keys.flatMap(k=>[k,`${k}_abs_error`])].join(',')];
  for(let i=0;i<=c.steps;i++){
    const t=i*c.end/c.steps,truth=p.exact(t);
    lines.push([c.kind,c.a,c.b,c.y0,c.end,c.steps,t,truth,...keys.flatMap(k=>[results[k].y[i],Math.abs(results[k].y[i]-truth)])].join(','));
  }
  const url=URL.createObjectURL(new Blob([lines.join('\n')+'\n'],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download=`eu1-${c.kind}-${c.steps}-steps.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
document.querySelectorAll('.nav-item').forEach(button=>button.addEventListener('click',()=>{
  document.querySelectorAll('.nav-item').forEach(b=>{b.classList.toggle('active',b===button);if(b===button)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});
  for(const view of ['playground','archive','notes'])$(`view-${view}`).hidden=view!==button.dataset.view;
  if(button.dataset.view==='archive')showArchive();
}));
$('controls').addEventListener('submit',event=>{event.preventDefault();run();});
$('controls').addEventListener('input',event=>{describe();if(event.target.name!=='method')$('run-status').textContent='Parameters changed · run to update';});
document.querySelectorAll('input[name=method]').forEach(input=>input.addEventListener('change',render));
$('equation').addEventListener('change',()=>{
  const kind=$('equation').value;
  $('initial').value=kind==='decay'?'1':kind==='logistic'?'0.1':'0';describe();run();
});
$('inspect').addEventListener('change',()=>{
  const checkbox=document.querySelector(`input[name=method][value=${$('inspect').value}]`);checkbox.checked=true;render();
});
$('reset').addEventListener('click',()=>{$('controls').reset();$('inspect').value='euler';describe();run();});
$('export').addEventListener('click',exportCSV);
$('archive-case').addEventListener('change',showArchive);
describe();run();
Promise.allSettled([
  fetch('./data/fluid_models.json').then(r=>{if(!r.ok)throw Error(r.status);return r.json();}).then(data=>{models=data;render();if(selected().includes('pinn'))run();}),
  fetch('./data/ode_results.csv').then(r=>{if(!r.ok)throw Error(r.status);return r.text();}).then(text=>{
    const lines=text.trim().split(/\r?\n/),header=lines.shift().split(',');
    archive=lines.map(line=>Object.fromEntries(line.split(',').map((value,i)=>[header[i],value])));showArchive();
  })
]);
