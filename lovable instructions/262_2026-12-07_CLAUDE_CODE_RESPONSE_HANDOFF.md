# Prompt for Claude Code — Read Lovable's implementation response

Whenever I tell you that Lovable has implemented a prompt, use this process to find and read Lovable's response. Do not ask me to paste Lovable's chat reply.

## 1. Get the latest project changes

From the root of this project's local Git repository, run:

```bash
git status --short
git pull --ff-only
```

If the pull cannot complete safely, stop and tell me why. Do not discard or overwrite local work.

## 2. Find the prompt and its response

Use the three-digit prompt number `<NNN>` from my message. The paths are:

```text
Original prompt:  lovable instructions/<NNN>_<DATE>_<NAME>.md
Response log:     lovable instructions/responses/<NNN>_response.md
```

For example, prompt 261 is logged at:

```text
lovable instructions/responses/261_response.md
```

Read both the original prompt and the complete response log. If I did not give you a prompt number, ask me which prompt to read rather than assuming the newest one is intended.

If the response is missing after a successful pull, check whether the file exists anywhere in the repository, then tell me the exact path you expected. Do not invent a response or treat Lovable's chat summary as a substitute.

## 3. Report and continue accurately

Summarize for me:

- the prompt number and response path;
- whether the status is applied, partially applied, or aborted;
- the files, database objects, and deployed functions changed;
- which verification steps passed, failed, or were not run;
- any errors, warnings, compatibility notes, or follow-up actions.

Treat the response log as the record of what Lovable did, but do not claim unchecked work passed. Distinguish Lovable's checks from checks you perform yourself.

Only then continue with work I have requested on the master/Python/diary side. Do not repeat or reverse Lovable's completed changes unless I explicitly ask. If the response identifies master-side follow-ups, use the original prompt and response together to implement them consistently.

The standing response-capture protocol is in:

```text
lovable instructions/128_2026-05-07_RESPONSE_CAPTURE_PROTOCOL.md
```
