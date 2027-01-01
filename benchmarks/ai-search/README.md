# AI search benchmark

From the repository root, using Node 24 or newer:

```powershell
npm ci
npm run build --workspace @ghostwake/sim-core
node benchmarks/ai-search/run.mjs
```

The runner writes JSON Lines to stdout. Each serial throughput row reports five
120 ms trials after a 160 ms warm-up, with median and min/max. `profile` runs
only the sampled V8 profiles; `experiments` runs only replay and worker
experiments. Run on an otherwise idle machine; the worker trial includes
message cloning but excludes pool startup.

The baseline uses the unmodified compiled engine. Three authored workloads
anchor the measurements; the synthetic workloads are defined only here.
The system-count sweep adds a degree-two tail to the existing ten-system
mesh and enables the graph traversal in the monster policy, but adds no
monsters. Other sweeps keep all but the named dimension fixed. Synthetic
hulls are unarmed scanners, use passive scanning, and start in opposing
pairs; scripted movement and two transmissions provide bounded, repeatable
work. This is not a forecast of combat-heavy play.

The experimental loader adapts the compiled engine in memory, with checked
source anchors. Full-shaped checkpoint results are compared with independent
full replays. Reuse requires identical setup, evaluator, locked deliveries
and orders through the cut, with valid order scheduling. Lean mode retains
events and end-state data but discards intermediate frames; it is checked
only for equality on those retained outputs and cannot substitute for the
current projection or general lock validator. The separate callback-copy test
borrows trace arrays only for the synchronous, non-retaining authored callbacks
tested here. Worker trials keep candidate
order stable, verify full results separately, and time batches returning
compact results rather than full traces.
