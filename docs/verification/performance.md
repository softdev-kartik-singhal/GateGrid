# GateGrid synthetic performance report

[Baseline 4560123](https://github.com/softdev-kartik-singhal/GateGrid/actions/runs/52357281681) and [paced run 6ecbe8f](https://github.com/softdev-kartik-singhal/GateGrid/actions/runs/52357708422) both passed. Each run's synthetic-latency artifact holds JSON samples, CPU model, logical cores, memory, versions, image digest and commit. Download artifacts before GitHub retention expires. Run **GateGrid performance → Run workflow** to repeat on a fresh hosted Ubuntu runner. No Atlas secrets are needed.

## Observations

Milliseconds use nearest-rank percentiles of k6 HTTP request duration. Rates use the interval from first request start to final response. Conflicts are the change in MongoDB's server-wide write conflict counter during registration. CPU is Node process CPU time for registration and scan phases, including harness work. RSS is the Node process high-water mark in KiB.

| Run    | Clients | Registration p50 / p95 / p99 |  Reg/s | Conflicts | Scan p50 / p95 / p99  | Scans/s | Sync ms | CPU ms reg / scan |    RSS |
| ------ | ------: | ---------------------------- | -----: | --------: | --------------------- | ------: | ------: | ----------------- | -----: |
| Before |       1 | 9.60 / 11.90 / 13.42         |  99.59 |         0 | 6.81 / 8.46 / 10.50   |  138.25 |  146.97 | 1105 / 695        | 155936 |
| Before |       5 | 22.00 / 154.54 / 351.16      |  83.62 |       225 | 17.02 / 22.72 / 26.56 |  282.35 |  121.02 | 1573 / 550        | 177420 |
| Before |      10 | 39.78 / 387.40 / 750.84      |  83.97 |       356 | 32.47 / 39.83 / 42.79 |  296.30 |  103.32 | 1335 / 446        | 188788 |
| Paced  |       1 | 7.83 / 10.16 / 11.76         | 123.20 |         0 | 5.75 / 7.16 / 9.68    |  166.44 |   97.78 | 858 / 582         | 154768 |
| Paced  |       5 | 29.73 / 48.68 / 55.16        | 153.65 |         0 | 13.88 / 18.56 / 24.54 |  337.08 |   82.87 | 824 / 456         | 177200 |
| Paced  |      10 | 50.89 / 62.82 / 64.00        | 187.50 |         0 | 25.74 / 35.01 / 45.74 |  358.21 |  118.13 | 510 / 421         | 188180 |

Each stage used one event, 120 fictional attendees, 120 registrations, 100 distinct online ticket presentations plus 20 repeated presentations, then one 20-observation sync. Each of six stages returned 120 created registrations, 100 accepted online scans, 20 expected duplicate decisions and 20 accepted sync results. Unexpected HTTP outcomes were 0% and duplicate canonical admissions were zero. The harness verified remaining capacity, ticket count and per-ticket admission identity.

## Interpretation

The [k6 shared iterations model](https://grafana.com/docs/k6/latest/using-k6/scenarios/executors/shared-iterations/) distributes a fixed request count across clients. A single operator session submits online scans. Authentication setup, camera decoding, network transit to Atlas, real devices and multi-instance behaviour are outside the measurement. Sync is one batch duration per stage. These are short runs on different shared runners with no separate warmup. No production capacity or sustained traffic claim follows from them.

At ten clients the registration p95 decreased by about 84% while median latency rose by about 28%. Requests wait their turn instead of repeatedly competing for one capacity write. Scan rates also varied even though scans bypass this queue. Repeat on matched hardware before attributing all differences to the code.
