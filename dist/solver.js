// Browser port of EU1/ode_solver.py. Scalar benchmark problems only.
export const METHODS = {
  euler: {name: 'Euler', color: '#e18337'},
  rk2: {name: 'Heun / RK2', color: '#7180ca'},
  rk4: {name: 'RK4', color: '#ca5d89'},
  eu1: {name: 'EU1 correction', color: '#087f75'},
  pinn: {name: 'Fluid PINN', color: '#2e89be'}
};
export function problem(kind, a, b, y0) {
  if (!(a > 0 && b > 0) || ![a,b,y0].every(Number.isFinite)) throw Error('Parameters must be finite; a and b must be positive.');
  if (kind === 'linear') return {
    equation: 'du/dt = a − b u',
    rhs: (t,y) => a-b*y,
    exact: t => a/b+(y0-a/b)*Math.exp(-b*t)
  };
  if (kind === 'quadratic') return {
    equation: 'du/dt = a − b u |u|',
    rhs: (t,y) => a-b*y*Math.abs(y),
    exact: t => {
      // Analytic positive solution, plus the negative-velocity branch.
      const q = Math.sqrt(a/b), k = Math.sqrt(a*b);
      if (y0 < 0) {
        const angle = Math.atan(y0/q), crossing = -angle/k;
        if (t < crossing) return q*Math.tan(k*t+angle);
        return q*Math.tanh(k*(t-crossing));
      }
      const z = Math.tanh(k*t);
      return q*(y0+q*z)/(q+y0*z);
    }
  };
  if (kind === 'decay') return {equation:'dy/dt = −b y',rhs:(t,y)=>-b*y,exact:t=>y0*Math.exp(-b*t)};
  if (kind === 'logistic') {
    if (!(y0 > 0 && y0 < a)) throw Error('For this logistic example use 0 < initial value < carrying capacity a.');
    return {equation:'dy/dt = b y (1 − y/a)',rhs:(t,y)=>b*y*(1-y/a),exact:t=>a/(1+(a/y0-1)*Math.exp(-b*t))};
  }
  throw Error('Unknown equation');
}
const C = [0,.5,1];
const Q = [[0,0,0],[5/24,1/3,-1/24],[1/6,2/3,1/6]];
const dot = (a,b) => a.reduce((v,x,i)=>v+x*b[i],0);
export function solve(p, method, {end=1, steps=64, y0=0}={}) {
  if (!Number.isInteger(steps) || steps < 1 || steps > 10000 || !(end>0 && end<=20)) throw Error('Use 1–10,000 steps and an end time in (0, 20].');
  if (!METHODS[method] || method==='pinn') throw Error('Unknown numerical method');
  const h=end/steps, t=[0], y=[y0], fields=[];
  let nfev=0, corrections=0;
  const f=(s,u)=>{nfev++;const v=p.rhs(s,u);if(!Number.isFinite(v))throw Error('Numerical overflow. Reduce the step size.');return v;};
  for(let i=0;i<steps;i++){
    const ti=i*h, yi=y[i], k1=f(ti,yi);
    let next;
    if(method==='euler') next=yi+h*k1;
    if(method==='rk2') next=yi+h*(k1+f(ti+h,yi+h*k1))/2;
    if(method==='rk4'){
      const k2=f(ti+h/2,yi+h*k1/2),k3=f(ti+h/2,yi+h*k2/2),k4=f(ti+h,yi+h*k3);
      next=yi+h*(k1+2*k2+2*k3+k4)/6;
    }
    if(method==='eu1'){
      let g=[k1,f(ti+h/2,yi+h*k1/2),f(ti+h,yi+h*k1)];
      const residual=field=>[0,1,2].map(j=>(j===0?k1:f(ti+C[j]*h,yi+h*dot(Q[j],field)))-field[j]);
      let r=residual(g), converged=false;
      for(let iteration=0;iteration<=16;iteration++){
        if(h*Math.max(...r.map(Math.abs))<=1e-13){converged=true;break;}
        if(iteration===16)break;
        const old=dot(r,r); let improved=false;
        for(const alpha of [1,.5,.25,.125]){
          const candidate=g.map((v,j)=>v+alpha*r[j]), nr=residual(candidate);
          if(dot(nr,nr)<old){g=candidate;r=nr;improved=true;corrections++;break;}
        }
        if(!improved)break;
      }
      if(!converged)throw Error('EU1 correction did not converge. Increase the number of steps.');
      next=yi+h*dot(Q[2],g);fields.push(g);
    }
    if(!Number.isFinite(next)||Math.abs(next)>1e12)throw Error('Unstable numerical trajectory. Increase the number of steps.');
    t.push((i+1)*h);y.push(next);
  }
  const predict=x=>{
    const i=Math.min(steps-1,Math.max(0,Math.floor(x/h))), z=(x-t[i])/h;
    if(method!=='eu1')return y[i]+z*(y[i+1]-y[i]);
    return y[i]+h*dot([2*z**3/3-1.5*z*z+z,2*z*z-4*z**3/3,2*z**3/3-.5*z*z],fields[i]);
  };
  return {t,y,nfev,corrections,predict};
}
export function pinnPredict(model,t,a,b){
  const input=[2*t-1,a-1,b-1];
  let value=model.weights[0];
  for(let j=0;j<model.bias.length;j++){
    let z=model.bias[j];
    for(let k=0;k<3;k++)z+=input[k]*model.W[k][j];
    value+=Math.tanh(z)*model.weights[j+1];
  }
  return t*value;
}
export function metrics(sol,p){
  const errors=sol.t.map((t,i)=>Math.abs(sol.y[i]-p.exact(t)));
  return {max:Math.max(...errors),rmse:Math.sqrt(dot(errors,errors)/errors.length),endpoint:errors.at(-1)};
}
