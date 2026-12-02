// Every test run: the machine's real credentials (~/.config/hollr/secrets.json) stay out – a developer's stored
// JIRA access would otherwise turn up as `--env` arguments in the herdr calls the tests compare.
import { tmpdir } from "node:os";
import { join } from "node:path";

Bun.env.HOLLR_SECRETS_FILE ??= join(tmpdir(), `hollr-test-secrets-${process.pid}`, "secrets.json");
