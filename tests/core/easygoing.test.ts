/**
 * Easygoing cats must move exactly as every cat did before there were
 * temperaments. The fixture was recorded on the code from before them.
 *
 * Run with UPDATE_FIXTURES=1 to record it again, which is only right when all
 * cats are meant to move differently from now on.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { Colony } from "../../src/core/colony.ts";
import type { Settings } from "../../src/core/config.ts";
import {
	fakeHost,
	makeBounds,
	makeCats,
	makeIcon,
	makeSettings,
	makeWorld,
	seeded,
} from "../support/core/harness.ts";

const FIXTURE = join(
	dirname(fileURLToPath(import.meta.url)),
	"..",
	"fixtures",
	"easygoing.json",
);
const DT = 1 / 30;
const SECONDS = 300;

interface Recording {
	/** Every cat's place and state, every five seconds. */
	samples: string[];
	/** The same for every tick, in one hash. */
	digest: string;
}

interface Scene {
	settings: Partial<Settings>;
	/** Where the pointer is after `t` seconds. */
	pointer: (t: number) => { x: number; y: number };
	hunger?: number;
}

const scenes: Record<string, Scene> = {
	"a bare dock": {
		settings: {},
		pointer: (t) => {
			if (t < 60) return { x: 200 + t * 12, y: 800 };
			if (t < 100) return { x: 920, y: 800 };
			if (t < 160) return { x: 920 - (t - 100) * 10, y: 300 };
			return { x: 320, y: 300 };
		},
	},
	// The pointer stays far up: near the dock, a sleepy cat used to be kept
	// from its bed, which is the one thing that was changed on purpose.
	"a furnished one": {
		settings: { beds: 1, scratchers: 1, bowls: 1 },
		pointer: (t) => ({ x: t < 200 ? 200 + t * 4 : 1000, y: 300 }),
		hunger: 0.95,
	},
};

function record({ settings: over, pointer, hunger }: Scene): Recording {
	const real = Math.random;
	Math.random = seeded(1);
	try {
		const settings = makeSettings({ cats: makeCats(3), ...over });
		const icons = Array.from({ length: 6 }, (_, i) => makeIcon(420 + i * 60));
		const colony = new Colony(fakeHost());
		colony.sync(settings, icons, makeBounds());
		if (hunger !== undefined)
			for (const cat of colony.cats) cat.hunger = hunger;
		const samples: string[] = [];
		const hash = createHash("sha256");
		let last = { x: 0, y: 0 };
		let idleTime = 0;
		for (let tick = 0; tick < SECONDS / DT; tick++) {
			const at = pointer(tick * DT);
			idleTime = at.x === last.x && at.y === last.y ? idleTime + DT : 0;
			last = at;
			colony.update(
				DT,
				makeWorld({ icons, pointer: { ...at, idleTime } }),
				settings,
			);
			const now = colony.cats
				.map((cat) => `${cat.x.toFixed(2)} ${cat.state}`)
				.join(", ");
			hash.update(now);
			if (tick % 150 === 0) samples.push(now);
		}
		return { samples, digest: hash.digest("hex") };
	} finally {
		Math.random = real;
	}
}

describe("easygoing cats move as cats always have", () => {
	const recorded = Object.fromEntries(
		Object.entries(scenes).map(([name, scene]) => [name, record(scene)]),
	);
	if (process.env.UPDATE_FIXTURES)
		writeFileSync(FIXTURE, `${JSON.stringify(recorded, null, "\t")}\n`);
	const fixture = JSON.parse(readFileSync(FIXTURE, "utf8")) as Record<
		string,
		Recording
	>;
	for (const name of Object.keys(scenes))
		it(`on ${name}`, () => {
			assert.deepEqual(recorded[name]?.samples, fixture[name]?.samples);
			assert.equal(recorded[name]?.digest, fixture[name]?.digest);
		});
});
