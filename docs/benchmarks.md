# Benchmarks

Measured 2026-12-28 with `pnpm bench` on one laptop: Intel Core i5-1235U, 12 threads, 15 GiB, Ubuntu, Node 24.22.2,
Google Chrome 159.0.8154.107, on generated stress data. They describe this machine, not yours.

| What | Runs | Result | Target |
| --- | --- | --- | --- |
| Index a 115 MB trace with 500,000 events | 3 | median 472 ms | under 10 s |
| Query the full range of it | 9 | median 13 ms | none set |
| Peak memory of the whole benchmark process | 1 | 1190 MB | none set |
| Analyze a 34 MB heap snapshot with 1,000,000 objects, retained sizes included | 3 | median 243 ms | none set |
| Start headless Chrome and open a blank page | 7 | median 185 ms, max 196 ms | none set |
| Start the packaged app until Projects is visible | 1 | 790 ms | none set |
| Open 10,000 requests / search them | 1 | 283 ms / 29 ms | none set |
| Open the 500,000-event timeline / zoom five times | 1 | 842 ms / 550 ms | none set |
| Slowdown of CPU-bound page work by lightweight monitoring | 15 pairs | median -1.1% (earlier runs -0.4 to +2.2%) | under 5% |

- The monitoring ranges overlap (211 to 232 ms without, 212 to 230 ms with), so the difference is within the noise.
  It does not include the save every 5 s, nor the heavier capture modes.
- Times with one run are single observations. The delay of the live stream was not measured.
- The generated heap is a regular tree. Real heaps have more edges per object and take longer.
