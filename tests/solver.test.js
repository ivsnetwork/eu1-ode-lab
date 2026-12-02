import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {problem,solve,pinnPredict,metrics} from '../dist/solver.js';
const fixtures=JSON.parse(readFileSync(new URL('./fixtures.json',import.meta.url)));
const models=JSON.parse(readFileSync(new URL('../dist/data/fluid_models.json',import.meta.url)));
function close(actual,expected,tolerance=1e-11){assert.ok(Math.abs(actual-expected)<=tolerance,`${actual} differs from ${expected}`);}
for(const f of fixtures.solvers)test(`${f.kind} / ${f.method}: matches Python trajectory, dense output, and RHS count`,()=>{
  const sol=solve(problem(f.kind,f.a,f.b,f.y0),f.method,f);
  sol.y.forEach((y,i)=>close(y,f.y[i]));
  f.points.forEach((t,i)=>close(sol.predict(t),f.dense[i]));
  assert.equal(sol.nfev,f.nfev);
});
for(const [kind,f] of Object.entries(fixtures.pinn))test(`${kind} PINN matches saved Python model`,()=>{
  f.t.forEach((t,i)=>close(pinnPredict(models[kind],t,f.a,f.b),f.y[i]));
  close(pinnPredict(models[kind],0,1,1),0,0);
});
test('convergence order on state-dependent decay',()=>{
  const p=problem('decay',1,1,1);
  for(const [method,expected] of [['euler',1],['rk2',2],['rk4',4],['eu1',4]]){
    const e1=metrics(solve(p,method,{steps:16,y0:1}),p).max;
    const e2=metrics(solve(p,method,{steps:32,y0:1}),p).max;
    close(Math.log2(e1/e2),expected,.15);
  }
});
test('quadratic drag reference handles initially negative and super-equilibrium velocity',()=>{
  for(const y0 of [-2,-.1,0,.5,3]){
    const p=problem('quadratic',1,2,y0);
    close(p.exact(0),y0,1e-14);
    for(const t of [.013,.32,1]){
      const d=(p.exact(t+1e-6)-p.exact(t-1e-6))/2e-6;
      close(d,p.rhs(t,p.exact(t)),1e-7);
    }
  }
});
test('invalid inputs and unresolvable correction steps fail visibly',()=>{
  assert.throws(()=>solve(problem('decay',1,1,1),'eu1',{steps:0,y0:1}));
  assert.throws(()=>problem('logistic',1,2,0));
  assert.throws(()=>solve(problem('decay',1,100,1),'eu1',{steps:1,y0:1}));
});
test('all script DOM IDs and relative HTML assets exist',()=>{
  const html=readFileSync(new URL('../dist/index.html',import.meta.url),'utf8');
  const app=readFileSync(new URL('../dist/app.js',import.meta.url),'utf8');
  const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
  assert.equal(new Set(ids).size,ids.length,'duplicate HTML IDs');
  for(const match of app.matchAll(/\$\('([^']+)'\)/g))assert.ok(ids.includes(match[1]),`Missing DOM id ${match[1]}`);
  for(const match of html.matchAll(/(?:src|href)="(\.\/[^"#]*)"/g)){
    if(match[1]==='./')continue;
    assert.ok(existsSync(fileURLToPath(new URL(`../dist/${match[1]}`,import.meta.url))),`Missing asset ${match[1]}`);
  }
});
test('benchmark archive contains measured forest results and paired node errors',()=>{
  const csv=readFileSync(new URL('../dist/data/ode_results.csv',import.meta.url),'utf8');
  assert.ok(csv.includes('rf2_style_picard'));
  assert.ok(csv.includes('node_max_error'));
  assert.equal(csv.trim().split('\n').length,111);
});
