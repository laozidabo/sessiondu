# What happens when a single line is 1 GiB?

[Back to the guide](../README.md)

Run each case in a new process from the repository root. The generator reuses a 64 KiB block, so it does not create a giant fixture on disk.

```sh
python3 tools/bench.py --mib 16
python3 tools/bench.py --mib 128
python3 tools/bench.py --mib 1024
```

The generated stream has three lines. The second is a Codex compaction record with a long synthetic image data URI, followed by a short event on line three. The script checks the overall byte count, line count, image field size, compaction totals, and the largest line's category, position and length. Any mismatch fails the run.

One local run on Linux x86-64, CPython 3.12.16, default 256 KiB scanner chunks, including input generation:

| Image payload | Verified stream size | Elapsed | Peak process RSS |
| ---: | ---: | ---: | ---: |
| 16 MiB | 16,777,482 bytes | 0.027 s | 10.80 MiB |
| 128 MiB | 134,217,994 bytes | 0.178 s | 10.80 MiB |
| 1 GiB | 1,073,742,090 bytes | 1.442 s | 10.80 MiB |

These are individual observations on synthetic input. The times are not disk throughput estimates. Runtime varies with storage, CPU load and the number of JSON tokens. The measurement includes the Python interpreter. The script reports peak resident memory on Linux and macOS and prints “unavailable” on other platforms. It measures the streaming scanner only. File discovery, demo construction and report rendering are separate costs.
