// Every test run: the machine's real credentials (~/.config/hollr/secrets.json) stay out – a developer's stored
// JIRA access would otherwise turn up as `--env` arguments in the herdr calls the tests compare.
import { tmpdir } from "node:os";
import { join } from "node:path";

Bun.env.HOLLR_SECRETS_FILE ??= join(tmpdir(), `hollr-test-secrets-${process.pid}`, "secrets.json");

// the log (log.ts, read once at import) goes to a temp folder: tests never append to the machine's real
// ~/.local/state/hollr/hollr.log – their lines („herdr: server was not running – started“, removed worktrees) read
// like the real thing there. Always set: a developer's own XDG_STATE_HOME holds the real log too.
Bun.env.XDG_STATE_HOME = join(tmpdir(), `hollr-test-state-${process.pid}`);

// git commits only with a configured identity, as on the CI runner: a Mac guesses one from the hostname, so a test
// whose temp HOME has no ~/.gitconfig passed locally and failed in CI
Bun.env.GIT_CONFIG_COUNT = "1";
Bun.env.GIT_CONFIG_KEY_0 = "user.useConfigOnly";
Bun.env.GIT_CONFIG_VALUE_0 = "true";
