"""Export EU1 results and fixed seed-0 fluid models to browser assets.

Run from any directory: python3 -B export_assets.py
Reads existing EU1 research artifacts; never trains or edits parent files.
"""
import hashlib
import json
import shutil
import sys
from pathlib import Path
import numpy as np

HERE = Path(__file__).resolve().parent
SOURCE = HERE.parent
DEST = HERE/'dist'/'data'
DEST.mkdir(exist_ok=True)
for name in ('ode_results.csv','fluid_results.csv','research_metadata.json'):
    shutil.copyfile(SOURCE/name, DEST/name)
models = {}
for kind in ('linear','quadratic'):
    path = SOURCE/f'fluid_{kind}_pinn_seed0.npz'
    with np.load(path) as data:
        models[kind] = {name:data[name].tolist() for name in ('W','bias','weights')}
    models[kind]['source_sha256'] = hashlib.sha256(path.read_bytes()).hexdigest()
(DEST/'fluid_models.json').write_text(json.dumps(models,separators=(',',':'))+'\n')

# Cross-language regression fixtures generated from the actual Python solver.
sys.path.insert(0,str(SOURCE))
from ode_solver import explicit, cumulative
from fluid_pinn import FluidPINN
fixtures = []
for kind in ('linear','quadratic','decay','logistic'):
    a,b,y0 = 1.,2.,.1
    if kind=='linear':
        rhs=lambda t,y:a-b*y
    elif kind=='quadratic':
        rhs=lambda t,y:a-b*y*np.abs(y)
    elif kind=='decay':
        rhs=lambda t,y:-b*y
    else:
        rhs=lambda t,y:b*y*(1-y/a)
    for method in ('euler','rk2','rk4','eu1'):
        sol = cumulative(rhs,(0.,1.),[y0],16,defect_tol=1e-13) if method=='eu1' else explicit(rhs,(0.,1.),[y0],16,method)
        points=np.array([.013,.237,.719,1.])
        fixtures.append(dict(kind=kind,method=method,a=a,b=b,y0=y0,steps=16,
                             y=sol.y[:,0].tolist(),nfev=sol.nfev,
                             points=points.tolist(),dense=sol.predict(points)[:,0].tolist()))
golden = {}
for kind in ('linear','quadratic'):
    model = FluidPINN(quadratic=kind=='quadratic')
    for key in ('W','bias','weights'):
        setattr(model,key,np.asarray(models[kind][key]))
    t=np.array([0.,.13,.47,1.])
    golden[kind]=dict(t=t.tolist(),a=.63,b=1.17,y=model.predict(t,.63,1.17).tolist())
(HERE/'tests'/'fixtures.json').write_text(json.dumps(dict(solvers=fixtures,pinn=golden),indent=2)+'\n')
print('Exported dashboard data, trained models, and Python parity fixtures.')
