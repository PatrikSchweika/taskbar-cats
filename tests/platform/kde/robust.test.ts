import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const SUPPORT = join(dirname(fileURLToPath(import.meta.url)), "../../support");
const LIMIT_MS = 30_000;

describe("the App on any settings and any desktop", () => {
	// In a process of its own, as nothing can stop a tick that never ends. In
	// KWin it would freeze the desktop, so this is what has to catch it.
	it("neither fails nor hangs", async () => {
		const args = [
			"--import",
			// As a URL: a Windows path starts with a drive, which Node would take
			// for the scheme of one.
			pathToFileURL(join(SUPPORT, "hooks.ts")).href,
			join(SUPPORT, "kde", "ordeal.ts"),
		];
		const problem = await new Promise<string | null>((resolve) => {
			execFile(
				process.execPath,
				args,
				{ timeout: LIMIT_MS, killSignal: "SIGKILL" },
				(error, stdout, stderr) =>
					resolve(
						error &&
							`${error.killed ? "it hung" : `exit code ${error.code}`} after ${stdout}\n${stderr}`,
					),
			);
		});
		assert.equal(problem, null);
	});
});
