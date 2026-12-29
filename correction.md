# correction

A correction acts on friction that has already recurred: a mistake, a detour or an explanation the repository made necessary twice or more. It finds the cause in how the code is arranged, removes it at the highest level that works, and proves the removal by replaying a real past instance — so the next contributor cannot repeat it. The aim is a repository where a change that looks right from the one file it is made in is right for the whole. Tidying is its ground only with a recurrence behind it: one instance is a bug for an ordinary task, and an improvement nobody tripped over is polish. Most sessions never need it.

## When it runs

On the user's word: by name, or when the task as stated is to stop something that keeps going wrong or to make the repository easier for agents to work in. Otherwise it is offered, not started: when a session meets the same thing a second time, bring the batch in hand to a verified state and name the candidate in the report; the user says whether it gets a pass. A correction is never folded into another task's work: its batches and commits are its own, so one revert undoes one fix.

Outside its ground:

- **A choice still open.** Where the cause can only be removed by a shape nobody has picked — a new layer, dependency, tool or pattern; a pick between two ways where the repository favours neither; a change to something one-way, such as stored data or a public address or format — name it to the user as a pending decision. Apply the best fix available without it, and move on. When that decision is later settled and built, the class closes here: replay, leftovers, ledger.
- **A settled decision.** A settled decision is a fact. A correction may enforce it — contributors breaking a decided shape are a class like any other — and never contradicts it: where the instances trace to the decided shape itself, show them to the user; reopening is theirs.
- **Not the repository's.** Friction in a reference tree, or caused by this file itself, is reported, not fixed here.

## Find the classes

Assume every contributor is an agent that sees only the files it opened, copies the nearest example and stops at the first thing that works. Friction is wherever that reader was led wrong, and it leaves records. Gather them as locators and verbatim text, marked observed or inferred:

- **Version control**: reverts; fix commits that follow a change to the same files; the same lines edited again and again.
- **Correction records**: earlier correction ledgers — a fixed class with a new instance, a single waiting for its second; notes that had to be repeated because the code does not show it.
- **The repository's own warnings**: agent instruction files; comments that explain a workaround or say "keep in sync", "also change", "do not touch".
- **The user's account** of what they keep correcting, verbatim.
- **This session**: what the user corrected; what you rejected while integrating, and why; where you looked first and where the thing was; the copy you edited that was not the live one.
- **A cold run**, where the user asked for the pass and the records are thin: give a fresh sub-agent the wording of a few real past changes — commit subjects, without their diffs — and record where it looks first and what it would copy, against where the change was made. A miss is an observed instance, labelled cold.

A class is two or more instances with one cause. Count by cause, not symptom: two different bugs from one hand-synced list are one class; one symptom from unrelated causes is none. A written warning that was broken anyway counts as two: the writing records the first. A class an earlier ledger marks fixed that shows a new instance goes to the top, and one level higher than before. The user may name a class themselves: their word stands in for the count and is labelled as theirs. Your own grouping is an assumption until the diagnosis.

An empty list is a result: say so and stop. What the user still wants changed is then an ordinary task.

## The levels

Fix each class at the highest level that works with what the repository already has. A lower level is taken only with a line saying why each one above it does not work.

1. **Remove** — arrange the code so the mistake cannot be expressed. One owner for each piece of state; one supported way for each task; what must change together put in one place, or derived from one source; the old way, the dead code and the stale copy deleted, because what stays gets copied; internals out of reach, so the wrong call fails; names and places the obvious search finds. The way that survives is the one the repository already favours — by count and by its recent commits together — or one a user decision has named; where count and recency disagree, the pick is open. A correction converges on a way; it never introduces one.
2. **Refuse** — the mistake can still be written but does not pass: a type, where the language has them; otherwise a check inside a gate that already runs, whose failure message names the file or function to use instead. Where more old uses stand than the batch can clear, the check pins their count and fails on additions.
3. **Test** — a test of the behaviour through its interface that fails on the past mistake. A test that passed while the mistake went through, or that fails when only internals change, is fixed or deleted with the class.
4. **Tell** — one line for what is truly a judgment call: a comment at the place the wrong move starts, where the next reader will be; else in the agent instruction file. Last, because nothing fails when it is skipped.

A check or test that nothing runs is a note. Where the repository has no gate or no tests, that level is closed; starting one is the user's call, named as a next step.

## Diagnose

Before it reaches the user, confirm each class against disk: every instance is where it is cited; the cause is in the code as described; the counts hold; the level claimed is open — the gate exists and runs, the type can be expressed, the tool does what you say of it, tried in a scratch copy; the fix touches no caller it leaves unaffected; and what it deletes is dead — nothing reaches it by name, by string, or from configuration, routes, templates or scheduled jobs. Record what held, what did not, and what you could not check; what cannot be shown dead stays, and the list says so. A pending decision is confirmed the same way and then left alone.

Then put the list to the user, short: each class in a line — instances, cause, level, what the fix deletes or moves — then the pending decisions, and your own view, labelled as yours. The user says which classes are fixed now; the rest are next steps. Nothing outside the named classes is touched.

## Fix and prove

One class, one batch, one commit the user can make, with nothing else in it.

- **How.** A deletion, move, rename, derivation, or one settled rewrite repeated over many places can be done directly. Nothing holding the user's uncommitted changes is moved or deleted without their word.
- **Whole.** The batch takes with it the instances still standing in the tree and the leftovers, and leaves the tree working. Where the same cause stands elsewhere, not yet sprung, the fix covers it or the ledger says where it remains.
- **Same behaviour.** A correction changes how the code is arranged and checked, not what it does for its users; stored data, public addresses and formats stay as they are. A standing instance that is a live bug is fixed with the class and named in the report.
- **Exceptions.** A place that must break the new rule carries the exception on its own line, with the reason. Granting it is the user's.
- **Proof.** Before closing, run the replay on a real past instance in a scratch copy outside the tree, and record the command and what happened: impossible, sufficient or refused. A detour is replayed cold: a fresh sub-agent, the original task, no hint; it finds the place first. A check or test is shown both ways: failing on the replay, passing on the fixed tree. A Tell fix proves nothing: the ledger says `unenforced`. A replay that goes through is not a fix: go a level higher, or report it. A replay you cannot run leaves the class `unproved`, with the command for the user to run — never `fixed`.
- **Instruction file.** Where the repository keeps one, the batch edits it: a rule the fix now enforces is deleted, since the code now says it. The file shrinks as the repository improves. Where there is none, do not start one unasked.

## Record it

`corrections.md` in the repository (compact; append, never rewrite an old entry). It names the repository, then per class: id and name; instances by locator; cause; level, and why not higher; the fix in a line, with paths; the proof — instance replayed, command, result; leftovers removed; exceptions standing; state — `fixed`, `unproved`, `unenforced` (a Tell), interim (a lower level standing in until a named decision), waiting on a decision, next step, declined. Then singles: instances that made no class, a line each — the next one completes it. It points into commits; it never quotes chat. A class that returns is a new entry naming the earlier one.

## Report

To the user: the classes found, a line each with their evidence; which were fixed, at what level, and the proof result; what was deleted or moved; the pending decisions; the classes left as next steps; exceptions granted; proofs you could not run.
