# Use cases

**Is the new release slower?** Record the old one 5 times in Experiments with a journey, label it with its Git hash in
Sessions and pin it. Do the same for the new one with the same settings. Compare shows median, range and a verdict
per metric, and which requests were added, removed or changed.

**What does this third-party script cost?** Experiments, change one setting, "Block requests", enter its URL pattern.
Baseline and candidate runs alternate. Use a journey with checks, so a page that breaks without the script fails.

**Why does the page jump?** Capture mode Rendering with screenshots. Rendering lists each shift with the moved
elements outlined before and after. The moved element is the victim: look at what loaded just before, in the Inspector.

**Does memory grow?** Capture mode Memory. Take a snapshot, repeat the action several times, return to the same state,
take another. Memory compares both and shows what keeps the new objects alive.

**What is this page doing right now?** Open the debug browser from Elements, Console, Sources or Application. Change CSS,
run JavaScript, stop at a breakpoint in the original file, or read cookies and storage. Then close it and record.

**Keep a limit.** Define budgets, then run the [command line tool](cli.md) after each build and use its exit code.

**Hand over evidence.** Reports, format Lagball archive. The other person opens it in their Lagball. The privacy summary
lists what is inside before you save.
