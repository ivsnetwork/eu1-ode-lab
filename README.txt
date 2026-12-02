EU1 ODE Solver Lab — GitHub Pages dashboard

The deployable website is dist/. It uses plain HTML, CSS, and JavaScript,
without a build step, external scripts, CDN dependencies, or a Python server
in production. All live numerical calculations happen in the browser.

Local preview
  cd /home/ivs/MDNNI/EU1/dashboard
  python3 -m http.server 8080 --directory dist
  Open http://localhost:8080

Verification
  node tests/solver.test.js
  node --check dist/app.js

Publishing
  Use this dashboard directory as the ROOT of a GitHub repository, on branch
  main. The .github/workflows/pages.yml file tests and publishes dist/.
  In the repository's Settings > Pages, choose GitHub Actions as the source.
  Push to main or run the "Deploy EU1 dashboard" workflow manually.
  The deployment workflow returns the actual GitHub Pages URL.

  To place this in an existing repository subdirectory, adjust the workflow's
  working-directory and artifact path to that subdirectory. All browser asset
  paths are relative, so project Pages URLs are supported.

Features
  Euler, Heun/RK2, RK4, and the uniform-grid EU1 correction solver.
  Four scalar ODE examples, editable parameters, step counts, and initial data.
  Solution and error plots, node error metrics, RHS counts, CSV export.
  Seed-0 fluid PINN inference with explicit training-domain restrictions.
  Archived Python benchmark results, including the RF2-style forest solver.

Scientific context
  EU1 is derivative-space residual correction with integral collocation, based
  on an established Lobatto method. Its dense output integrates its derivative
  polynomial. It is not claimed as a new Runge--Kutta scheme.
  The fluid PINN is a frozen tanh-feature network with physics-trained output
  weights. It models reduced nondimensional velocity ODEs, not full fluid PDEs.
  PINN inference is restricted to a,b in [0.5,1.5], t in [0,1], and u(0)=0.
  Live numerical error statistics use nodes; the PINN uses the same grid.
  Explicit solver dense outputs are linear, while EU1's is cubic.
  A zero initial error is displayed at a floor of 1e-16 on the log error plot.
  Timings are exploratory: a warmup plus seven runs, with median solve time.
  UI rendering, trained-model loading, and PINN training are excluded from
  live solve timings. Reported Python training costs are in fluid_results.csv.
  Browser timing is not directly comparable to the Python benchmark archive.

Data provenance
  Run python3 -B export_assets.py to refresh exported data from existing EU1
  experiment files and model weights. This requires NumPy but does not train
  models or modify the parent research files. Python parity fixtures are
  regenerated alongside the browser models.

Verification limits
  Numerical parity, input handling, reference solutions, asset references,
  and syntax have automated checks. No browser automation or screenshot QA
  was available in the original build environment.
