/** What each temperament does that no other does, and what stops it. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { type Cat, State } from "../../src/core/cat.ts";
import {
	type HabitMove,
	type HabitScene,
	makeHabit,
} from "../../src/core/habits.ts";
import {
	TEMPERAMENTS,
	type Temperament,
	TRAITS,
} from "../../src/core/temperament.ts";
import {
	colonyOf,
	makeCats,
	makeIcon,
	makeMouse,
	pointerAt,
} from "../support/core/harness.ts";

const DT = 1 / 30;
const MINUTES = 60;
/** Out of every cat's notice, and never still: the user is working. */
const working = pointerAt(-5000, 0);
const others = (...own: Temperament[]) =>
	TEMPERAMENTS.filter((name) => !own.includes(name));

/** Collects how long each unbroken stretch of something lasted. */
function stretches() {
	const all: number[] = [];
	let on = false;
	return {
		all,
		/** @returns true on the first tick of a new one. */
		tick(now: boolean): boolean {
			const began = now && !on;
			if (began) all.push(0);
			if (now) all[all.length - 1] += DT;
			on = now;
			return began;
		},
	};
}

/** A cat that only does as it is told, for trying a habit on its own. */
function stage(x: number, over: Partial<HabitScene> = {}) {
	const self = {
		x,
		vx: 0,
		size: 40,
		state: State.IDLE,
		rooted: false,
		play: null,
		traits: TRAITS.easygoing,
	} as unknown as Cat;
	const scene: HabitScene = {
		x,
		size: 40,
		minX: 20,
		maxX: 2980,
		icons: [],
		bowls: [],
		neighbours: [self],
		self,
		pointer: { x: -5000, y: 0, idleTime: 0 },
		...over,
	};
	return { self, scene };
}

const statue = (x: number, vx = 0) =>
	({ x, vx, size: 40, state: vx ? State.WALK : State.SIT }) as unknown as Cat;

describe("going to bed", () => {
	for (const name of TEMPERAMENTS)
		it(`is what a sleepy ${name} cat does, even with the pointer near`, () => {
			const { colony, cats, run } = colonyOf([name], { beds: 1 });
			const [bed] = colony.beds;
			run(DT, working);
			const start = bed.x < 1500 ? bed.x + 300 : bed.x - 300;
			const parked = bed.x < 1500 ? bed.x + 600 : bed.x - 600;
			cats[0].x = start;
			const slept = run(
				TRAITS[name].napAfter + 20,
				(t) => ({ pointer: { x: parked, y: 800, idleTime: t } }),
				() => cats[0].soundAsleep,
			);
			assert.ok(slept, "never fell asleep");
			assert.equal(cats[0].bed, bed);
			assert.ok(Math.abs(cats[0].x - bed.x) < 20, `${cats[0].x - bed.x}`);
		});
});

describe("the lazy cat's naps", () => {
	/** A lazy cat that has just nodded off with its user at work. */
	const napping = (
		over: Parameters<typeof colonyOf>[1] = {},
		company: Temperament[] = [],
	) => {
		const scene = colonyOf(["lazy", ...company], over);
		const dozed = scene.run(
			10 * MINUTES,
			working,
			() => scene.cats[0].state === State.SLEEP,
		);
		assert.ok(dozed, "never napped");
		assert.equal(scene.cats[0].napping, true);
		return scene;
	};

	it("come every few minutes while you work, for a minute or so", () => {
		const { cats, run } = colonyOf(["lazy"]);
		const naps = stretches();
		run(30 * MINUTES, working, () => {
			naps.tick(cats[0].state === State.SLEEP);
		});
		assert.ok(naps.all.length >= 6 && naps.all.length <= 14, `${naps.all}`);
		for (const s of naps.all.slice(0, -1)) assert.ok(s > 44 && s < 91, `${s}`);
	});

	it("are for lazy cats only", () => {
		const { cats, run } = colonyOf(others("lazy"));
		run(30 * MINUTES, working, () => {
			for (const cat of cats) assert.notEqual(cat.state, State.SLEEP);
		});
	});

	it("are in a bed if there is one, and else where it stands", () => {
		const { colony, cats } = napping({ beds: 1 });
		assert.equal(cats[0].bed, colony.beds[0]);
		assert.ok(Math.abs(cats[0].x - colony.beds[0].x) < 20);
		assert.equal(napping().cats[0].bed, null);
	});

	it("go on while the pointer passes by", () => {
		const { cats, run } = napping({ beds: 1 });
		const { x } = cats[0];
		run(
			5,
			(t) => pointerAt(x - 500 + t * 200, 100)(),
			() => {
				assert.equal(cats[0].state, State.SLEEP);
			},
		);
	});

	const ends: Record<string, (s: ReturnType<typeof napping>) => unknown> = {
		"a mouse": ({ colony, cats }) => {
			colony.mouse = makeMouse(cats[0].x + 400);
		},
		petting: ({ cats }) => cats[0].pet(),
		hunger: ({ cats }) => {
			cats[0].hunger = 1;
		},
		"the pointer on it": () => {},
	};
	for (const [what, happen] of Object.entries(ends))
		it(`end with ${what}`, () => {
			const scene = napping({ beds: 1, bowls: 1 });
			const { colony, cats, run } = scene;
			const { x } = cats[0];
			happen(scene);
			run(0.2, what === "the pointer on it" ? pointerAt(x, 15) : working);
			assert.notEqual(cats[0].state, State.SLEEP);
			assert.equal(cats[0].napping, false);
			assert.equal(cats[0].bed, null);
			assert.equal(colony.beds[0].occupant, null);
		});

	it("and games keep out of each other's way", () => {
		const { cats, run } = colonyOf(["lazy", "playful"], {}, { width: 400 });
		let naps = 0;
		let games = 0;
		run(60 * MINUTES, working, () => {
			if (cats[0].napping) naps++;
			if (cats[0].play) games++;
			assert.ok(!(cats[0].napping && cats[0].play));
		});
		assert.ok(naps > 0 && games > 0, `${naps} ${games}`);
	});

	it("do not stop the snow, nor slow the app down", () => {
		const { host, colony, cats, run } = napping({ season: "christmas" });
		run(5, working, () => assert.equal(colony.allAsleep(), false));
		assert.ok(host.flakes.some((f) => !f.destroyed));
		// Then the user leaves: the nap becomes its sleep, without getting up.
		run(
			60,
			(t) => ({ pointer: { x: -5000, y: 0, idleTime: t } }),
			() => {
				assert.equal(cats[0].state, State.SLEEP);
			},
		);
		assert.equal(cats[0].soundAsleep, true);
		assert.equal(colony.allAsleep(), true);
	});

	it("end when the cat is no longer lazy", () => {
		const { colony, cats, run, sync } = napping({ beds: 1 });
		sync({ cats: makeCats(1, [{ temperament: "playful" }]) });
		run(DT, working);
		assert.notEqual(cats[0].state, State.SLEEP);
		assert.equal(colony.beds[0].occupant, null);
	});

	it("survive the bed being taken away", () => {
		const { cats, run, sync } = napping({ beds: 1 });
		sync({ beds: 0 });
		run(5, working);
		assert.equal(cats[0].bed, null);
		assert.equal(cats[0].state, State.SLEEP);
	});
});

describe("the playful cat's zoomies", () => {
	const fast = (cat: Cat) =>
		Math.abs(cat.vx) > cat.traits.topSpeed * 0.9 && cat.state === State.RUN;

	for (const width of [1200, 3000])
		it(`are a dash to the far end of a floor of ${width} px`, () => {
			const { cats, run } = colonyOf(["playful"], { social: false }, { width });
			const dashes = stretches();
			let total = 0;
			run(30 * MINUTES, working, () => {
				const { x, target } = cats[0];
				assert.ok(x >= 20 && x <= width - 20);
				if (!dashes.tick(fast(cats[0]))) return;
				total++;
				// By the time it is at full speed it may have crossed the middle.
				if (Math.abs(x - width / 2) < 150) return;
				const far = x < width / 2 ? width - 20 : 20;
				assert.ok(Math.abs(target - far) < 1, `${x} to ${target}`);
			});
			assert.ok(total >= 10 && total <= 20, `${total}`);
			for (const s of dashes.all) assert.ok(s <= 10.1, `${s} s`);
		});

	it("are for playful cats only", () => {
		const { cats, run } = colonyOf(others("playful"), { social: false });
		const dashes = cats.map(() => stretches());
		run(30 * MINUTES, working, () => {
			for (const [i, cat] of cats.entries()) dashes[i].tick(fast(cat));
		});
		// Others are only ever that fast while shoved out of someone's way.
		for (const { all } of dashes) assert.ok(Math.max(0, ...all) < 2, `${all}`);
	});

	it("give way to the pointer, a game and a mouse", () => {
		const dashing = () => {
			const scene = colonyOf(["playful", "easygoing"], { social: false });
			const { cats, run } = scene;
			assert.ok(run(5 * MINUTES, working, () => fast(cats[0])));
			return scene;
		};
		{
			const { cats, run } = dashing();
			const to = cats[0].target > 1500 ? 800 : 2200;
			run(1, pointerAt(to, 100));
			assert.ok(Math.abs(cats[0].target - to) < 50);
			run(5 * MINUTES, pointerAt(to, 100), () => assert.ok(!fast(cats[0])));
		}
		{
			const { cats, run } = dashing();
			const [a, b] = cats;
			a.play = { kind: "tussle", partner: b, lead: true };
			run(1, working);
			assert.ok(Math.abs(a.target - b.x) < 80, `${a.target} ${b.x}`);
		}
		{
			const { colony, cats, run } = dashing();
			colony.mouse = makeMouse(cats[0].target > 1500 ? 300 : 2700);
			colony.mouse.update = () => {};
			run(0.1, working);
			assert.equal(cats[0].target, colony.mouse?.x);
		}
	});
});

describe("the aloof cat's distance", () => {
	/** Step the habit alone, walking the cat where it says. */
	const live = (
		seconds: number,
		{ self, scene }: ReturnType<typeof stage>,
		each?: (t: number, move: HabitMove | null) => void,
		during?: (t: number) => void,
	) => {
		const habit = makeHabit("distance");
		assert.ok(habit);
		for (let t = 0; t < seconds; t += DT) {
			during?.(t);
			const move = habit.step(DT, scene, true);
			const gap = move ? move.target - self.x : 0;
			self.x += Math.sign(gap) * Math.min(Math.abs(gap), 80 * DT);
			scene.x = self.x;
			each?.(t, move);
		}
	};

	it("is kept from a cat that settles beside it", () => {
		const it = stage(1000);
		it.scene.neighbours = [it.self, statue(1040), statue(1300)];
		let left = 0;
		live(20, it, (t, move) => {
			if (move && !left) left = t;
		});
		assert.ok(left > 1.9 && left < 3, `left after ${left} s`);
		for (const other of it.scene.neighbours.slice(1))
			assert.ok(Math.abs(it.self.x - other.x) >= 160, `${it.self.x}`);
	});

	it("is not minded by one that only walks past", () => {
		const it = stage(1000);
		const passer = statue(900, 40);
		it.scene.neighbours = [it.self, passer];
		live(
			6,
			it,
			(_t, move) => assert.equal(move, null),
			() => {
				passer.x += 40 * DT;
			},
		);
	});

	it("does not keep it pacing in a crowd", () => {
		const it = stage(250, { maxX: 480 });
		it.scene.neighbours = [
			it.self,
			...[30, 95, 160, 225, 290, 355, 420].map((x) => statue(x)),
		];
		const at: number[] = [];
		let target = Number.NaN;
		live(5 * MINUTES, it, (t, move) => {
			if (!move || move.target === target) return;
			target = move.target;
			at.push(t);
			assert.ok(target >= 20 && target <= 480);
		});
		for (let i = 1; i < at.length; i++) assert.ok(at[i] - at[i - 1] >= 10);
	});

	it("is where it stays for a while", () => {
		const it = stage(1000);
		it.scene.neighbours = [it.self, statue(1040)];
		let there = 0;
		live(30, it, (_t, move) => {
			if (move && Math.abs(move.target - it.self.x) < 1) there += DT;
		});
		assert.ok(there > 9.5 && there < 11, `stayed ${there} s`);
	});

	it("matters on a real floor, to it and nobody else", () => {
		/** The longest it sat beside one of the cats that never move. */
		const longest = (name: Temperament): number => {
			const { cats, run } = colonyOf(
				[name, "easygoing", "easygoing", "easygoing"],
				{ social: false },
				{ width: 1600 },
			);
			const [cat, ...rest] = cats;
			rest.forEach((other, i) => {
				other.update = () => {};
				other.state = State.SIT;
				other.x = 300 + i * 500;
			});
			const beside = stretches();
			run(30 * MINUTES, working, () => {
				beside.tick(
					rest.some((other) => Math.abs(other.x - cat.x) < 60) &&
						Math.abs(cat.vx) <= 6,
				);
			});
			return Math.max(0, ...beside.all);
		};
		assert.ok(longest("aloof") < 3, `${longest("aloof")} s`);
		assert.ok(longest("easygoing") > 3, `${longest("easygoing")} s`);
	});

	it("is not worth waking up for", () => {
		const { cats, run } = colonyOf(["aloof", "easygoing"]);
		cats[0].x = 1500;
		cats[1].x = 1545;
		const away = (t: number) => ({ pointer: { x: -5000, y: 0, idleTime: t } });
		run(40, away);
		const { x } = cats[0];
		cats[1].x = x + 45;
		run(
			30,
			(t) => away(40 + t),
			() => {
				assert.equal(cats[0].soundAsleep, true);
			},
		);
		assert.ok(Math.abs(cats[0].x - x) < 5);
	});

	it("lets eight cats on a short floor settle", () => {
		const still = (first: Temperament): number => {
			const { cats, run } = colonyOf(
				[first, ...Array<Temperament>(7).fill("easygoing")],
				{ social: false },
				{ width: 500 },
			);
			let s = 0;
			run(5 * MINUTES, working, () => {
				assert.ok(cats[0].x >= 20 && cats[0].x <= 480);
				if (Math.abs(cats[0].vx) <= 6) s += DT;
			});
			return s;
		};
		// It is no more restless there than anyone else is.
		assert.ok(still("aloof") > still("easygoing") * 0.7);
	});
});

describe("the glutton's hopes", () => {
	const icons = [1400, 1460, 1520].map((x) => makeIcon(x));
	const withIcons = () => ({ ...working(), icons });

	it("take it to a bowl about every other time", () => {
		const { colony } = colonyOf(["glutton"], { bowls: 2 });
		const { scene } = stage(1000, { bowls: colony.bowls });
		const habit = makeHabit("food");
		let there = 0;
		for (let i = 0; i < 2000; i++) {
			const spot = habit?.wander?.(scene) ?? null;
			if (spot === null) continue;
			there++;
			assert.ok(colony.bowls.some((b) => Math.abs(b.x - spot) === 40));
		}
		assert.ok(there > 850 && there < 1150, `${there} of 2000`);
	});

	it("make it sit there a while, without keeping the bowl", () => {
		const { colony, cats, run } = colonyOf(["glutton"], { bowls: 1 });
		const [bowl] = colony.bowls;
		const sits = stretches();
		run(30 * MINUTES, working, () => {
			cats[0].hunger = 0;
			assert.equal(bowl.eater, null);
			sits.tick(
				Math.abs(cats[0].x - bowl.x) < 60 && cats[0].state === State.SIT,
			);
		});
		assert.ok(sits.all.length > 15, `${sits.all}`);
		// One visit can follow another.
		assert.ok(sits.all.filter((t) => t > 9.5).length > 15, `${sits.all}`);
	});

	it("leave room for another cat to eat", () => {
		const { colony, cats, run } = colonyOf(["glutton", "easygoing"], {
			bowls: 1,
		});
		const [bowl] = colony.bowls;
		const waits = () =>
			cats[0].state === State.SIT && Math.abs(cats[0].x - bowl.x) < 60;
		assert.ok(run(10 * MINUTES, working, waits));
		cats[1].x = bowl.x + Math.sign(cats[0].x - bowl.x) * 200;
		cats[1].hunger = 1;
		assert.ok(run(9, working, () => cats[1].state === State.EAT));
	});

	it("make it beg at the end of the icons when there is no bowl", () => {
		const { cats, run } = colonyOf(["glutton"]);
		cats[0].hunger = 0;
		const begs = stretches();
		run(30 * MINUTES, withIcons, () => {
			if (!begs.tick(cats[0].state === State.ALERT)) return;
			const { x } = cats[0];
			const last = icons[2].x + icons[2].w;
			const off = Math.min(Math.abs(x - icons[0].x), Math.abs(x - last));
			assert.ok(off <= cats[0].size, `begged ${off} px from the icons`);
			const middle = (icons[0].x + icons[icons.length - 1].x) / 2;
			assert.equal(cats[0].facing, Math.sign(middle - cats[0].x));
		});
		assert.ok(begs.all.length >= 7 && begs.all.length <= 16, `${begs.all}`);
		for (const s of begs.all.slice(0, -1))
			assert.ok(s > 4.5 && s < 5.5, `${s}`);
		assert.equal(cats[0].hunger, 0);
	});

	it("make it beg where it is with no icons either", () => {
		const { scene } = stage(1000);
		const habit = makeHabit("food");
		let move: HabitMove | null = null;
		for (let t = 0; t < 5 * MINUTES && !move; t += DT)
			move = habit?.step(DT, scene, true) ?? null;
		assert.equal(move?.target, 1000);
		assert.equal(move?.pose, State.ALERT);
	});

	it("are for gluttons only", () => {
		const { cats, run } = colonyOf(others("glutton"), { social: false });
		run(20 * MINUTES, withIcons, () => {
			for (const cat of cats) assert.notEqual(cat.state, State.ALERT);
		});
	});

	it("survive the bowl, or the icons, going away", () => {
		const first = colonyOf(["glutton"], { bowls: 1 });
		const [bowl] = first.colony.bowls;
		const waits = () =>
			first.cats[0].state === State.SIT &&
			Math.abs(first.cats[0].x - bowl.x) < 60;
		assert.ok(first.run(10 * MINUTES, working, waits));
		first.sync({ bowls: 0 });
		const { target } = first.cats[0];
		assert.ok(
			first.run(40, working, () => first.cats[0].target !== target),
			"never went anywhere else",
		);

		const second = colonyOf(["glutton"]);
		const begs = () => second.cats[0].state === State.ALERT;
		assert.ok(second.run(5 * MINUTES, withIcons, begs));
		assert.ok(second.run(8, working, () => !begs()));
	});
});

describe("the hunter's stalk", () => {
	const jitter = (x: number, up: number) => (t: number) =>
		pointerAt(x + (Math.round(t / DT) % 2), up)();
	const icons = [1940, 2000].map((x) => makeIcon(x));

	for (const up of [100, 10])
		it(`runs, creeps, watches and leaps at a pointer ${up} px up`, () => {
			const { cats, run } = colonyOf(["hunter"]);
			const [cat] = cats;
			cat.x = 1000;
			const gap = () => Math.abs(cat.x - 2000) / cat.size;
			const seen: { state: string; gap: number; x: number }[] = [];
			const done = run(
				30,
				(t) => ({ ...jitter(2000, up)(t), icons }),
				() => {
					if (seen.at(-1)?.state !== cat.state)
						seen.push({ state: cat.state, gap: gap(), x: cat.x });
					return seen.at(-2)?.state === State.POUNCE;
				},
			);
			assert.ok(done, "never pounced");
			const from = seen.findIndex((s) => s.state === State.RUN);
			const [, creep, watch, leap, after] = seen.slice(from);
			assert.deepEqual(
				seen.slice(from, from + 4).map((s) => s.state),
				[State.RUN, State.WALK, State.ALERT, State.POUNCE],
			);
			assert.ok(creep.gap > 4.5 && creep.gap <= 6.1, `crept at ${creep.gap}`);
			assert.ok(watch.gap > 1 && watch.gap <= 1.6, `watched at ${watch.gap}`);
			assert.ok(leap.gap > 1 && leap.gap <= 1.6, `leapt at ${leap.gap}`);
			assert.ok((after.x - leap.x) / cat.size > 0.8, "pounced on the spot");
			assert.ok(after.gap < 0.45, `landed ${after.gap} away`);
			run(2, jitter(2000, up));
			assert.equal(cat.hovered, up === 10);
			assert.equal(cat.state, State.ALERT);
		});

	it("is not tried at a pointer close by", () => {
		const { cats, run } = colonyOf(["hunter"]);
		cats[0].x = 1000;
		run(MINUTES, jitter(1100, 100), () => {
			assert.notEqual(cats[0].state, State.POUNCE);
		});
	});

	it("is not repeated until the pointer moves", () => {
		const { cats, run } = colonyOf(["hunter"]);
		cats[0].x = 1000;
		const leaps = stretches();
		const count = () => {
			leaps.tick(cats[0].state === State.POUNCE);
		};
		run(MINUTES, jitter(2000, 100), count);
		assert.equal(leaps.all.length, 1);
		// Even when it was moved away itself, as in a crowd.
		cats[0].x = 1000;
		run(MINUTES, jitter(2000, 100), count);
		assert.equal(leaps.all.length, 1);
		run(MINUTES, jitter(1000, 100), count);
		assert.equal(leaps.all.length, 2);
	});

	it("starts over when the pointer gets away", () => {
		const { cats, run } = colonyOf(["hunter"]);
		cats[0].x = 1000;
		assert.ok(
			run(20, jitter(1600, 100), () => cats[0].state === State.WALK),
			"never crept",
		);
		assert.ok(
			run(1, jitter(2100, 100), () => cats[0].state === State.RUN),
			"did not run after it",
		);
	});

	it("is not held up for ever by cats in the way", () => {
		const { cats, run } = colonyOf([
			"hunter",
			"easygoing",
			"easygoing",
			"easygoing",
		]);
		const [hunter, ...rest] = cats;
		rest.forEach((cat, i) => {
			cat.update = () => {};
			cat.state = State.SIT;
			cat.x = 1890 + i * 38;
		});
		hunter.x = 1000;
		const creeps = stretches();
		let leaps = 0;
		run(MINUTES, jitter(2000, 100), () => {
			creeps.tick(hunter.state === State.WALK);
			if (hunter.state === State.POUNCE) leaps++;
		});
		for (const s of creeps.all) assert.ok(s <= 10, `crept for ${s} s`);
		assert.ok(leaps > 0 || Math.abs(hunter.vx) <= 6);
	});

	it("gives way to a mouse, petting and hunger", () => {
		const stalking = () => {
			const scene = colonyOf(["hunter"], { bowls: 1 });
			scene.cats[0].x = 1500;
			scene.run(0.5, jitter(2100, 100));
			assert.ok(Math.abs(scene.cats[0].target - 2100) < 2);
			return scene;
		};
		{
			const { colony, cats, run } = stalking();
			colony.mouse = makeMouse(500);
			colony.mouse.update = () => {};
			run(0.2, jitter(2100, 100));
			assert.equal(cats[0].target, 500);
		}
		{
			const { cats, run } = stalking();
			cats[0].pet();
			run(0.2, jitter(2100, 100));
			assert.equal(cats[0].state, State.PURR);
		}
		{
			const { colony, cats, run } = stalking();
			cats[0].hunger = 1;
			run(0.2, jitter(2100, 100));
			assert.ok(Math.abs(cats[0].target - colony.bowls[0].x) < 40);
		}
	});

	it("never starts with following off, nor once it is sleepy", () => {
		const off = colonyOf(["hunter"], { followPointer: false });
		off.cats[0].x = 1000;
		off.run(
			3 * MINUTES,
			(t) => pointerAt(1000 + 900 * Math.sin(t / 9), 100)(),
			() => assert.notEqual(off.cats[0].state, State.POUNCE),
		);
		const late = colonyOf(["hunter"]);
		late.cats[0].x = 1000;
		late.run(
			40,
			(t) => ({ pointer: { x: 2000, y: 800, idleTime: 31 + t } }),
			() => assert.notEqual(late.cats[0].state, State.POUNCE),
		);
		assert.equal(late.cats[0].soundAsleep, true);
	});

	it("is for hunters only", () => {
		const { cats, run } = colonyOf(others("hunter"), { social: false });
		run(
			5 * MINUTES,
			(t) => pointerAt(1500 + 1400 * Math.sin(t / 9), 100)(),
			() => {
				for (const cat of cats) assert.notEqual(cat.state, State.POUNCE);
			},
		);
	});

	it("leaves the pounce on a mouse as it is", () => {
		const { colony, cats, run } = colonyOf(["hunter"]);
		cats[0].x = 1000;
		colony.mouse = makeMouse(1300);
		colony.mouse.update = () => {};
		assert.ok(run(5, working, () => cats[0].state === State.POUNCE));
		const { x } = cats[0];
		run(0.8, working);
		assert.equal(cats[0].state, State.POUNCE);
		assert.ok(Math.abs(cats[0].x - x) < 40);
	});
});
