# Prompt for Claude Code — Get Lovable's responses from GitHub

You generate the numbered prompts for Lovable, so you already know each prompt's three-digit number `<NNN>`. Use that number automatically; do not ask me for it.

After Lovable has implemented a prompt, its response is committed to this project's **GitHub repository**, on the **`main` branch**, at:

```text
lovable instructions/responses/<NNN>_response.md
```

For example, if you generated prompt 261, read:

```text
lovable instructions/responses/261_response.md
```

## What to do after each implemented prompt

From the root of your local clone of the project's GitHub repository, run:

```bash
git status --short
git pull origin main
cat "lovable instructions/responses/<NNN>_response.md"
```

Replace `<NNN>` in the command with the prompt number you generated.

- Confirm that `origin` is this project's GitHub remote with `git remote -v` if you are unsure which repository you are in.
- Always pull GitHub before reading the response so you are not using a stale local copy.
- Read the complete response before doing any related work.
- Treat the response as Lovable's record of changes, verification, failures, and unfinished checks. Do not claim that checks marked "not run" or "not checked" have passed.
- Do not ask me to paste Lovable's chat reply; the GitHub response file is the handoff.

If the expected response is absent after a successful pull, report that it is missing from GitHub's `main` branch and stop rather than guessing what Lovable did.

The protocol Lovable follows when writing these responses is also in the GitHub repository at:

```text
lovable instructions/128_2026-05-07_RESPONSE_CAPTURE_PROTOCOL.md
```
