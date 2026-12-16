/** What the numbers of each temperament do to a cat, habits aside. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { type Cat, State } from "../../src/core/cat.ts";
import type { Settings } from "../../src/core/config.ts";
import type { Temperament } from "../../src/core/temperament.ts";
import { TEMPERAMENTS, TRAITS } from "../../src/core/temperament.ts";
import {
	pointerAt as at,
	colonyOf,
	makeCats,
	makeMouse,
	makeSettings,
	viewOf,
} from "../support/core/harness.ts";

const DT = 1 / 30;

describe("top speed", () => {
	for (const scale of [1, 2])
		it(`is each cat's own, at a scale of ${scale}`, () => {
			const fastest = (temperament: Temperament): number => {
				const { colony, cats, run } = colonyOf([temperament]);
				viewOf(cats[0]).scale = scale;
				cats[0].x = 100;
				colony.mouse = makeMouse(2900);
				colony.mouse.update = () => {};
				let top = 0;
				run(5, at(-5000, 0), () => {
					top = Math.max(top, Math.abs(cats[0].vx));
				});
				return top / scale;
			};
			for (const name of TEMPERAMENTS) {
				const top = fastest(name);
				assert.ok(top <= TRAITS[name].topSpeed + 0.01, `${name} ran at ${top}`);
				assert.ok(top > TRAITS[name].topSpeed * 0.95, `${name} only ${top}`);
			}
		});

	it("is not held back by a slower cat ahead", () => {
		/** How far ahead of another going the same way a cat is after 3 s. */
		const gets = (behind: Temperament, ahead: Temperament): number => {
			const { colony, cats, run } = colonyOf([behind, ahead]);
			cats[0].x = 500;
			cats[1].x = 560;
			colony.mouse = makeMouse(2900);
			colony.mouse.update = () => {};
			run(3, at(-5000, 0));
			return cats[0].x - cats[1].x;
		};
		assert.ok(gets("hunter", "easygoing") > 100);
		assert.ok(gets("playful", "glutton") > 80);
		// Cats about as fast as each other still queue, rather than stack.
		assert.ok(gets("easygoing", "easygoing") < -15);
	});

	it("leaves a lazy cat walking where others trot", () => {
		const gaits = (temperament: Temperament) => {
			const { cats, run } = colonyOf([temperament]);
			const seen = new Set<string>();
			run(120, at(-5000, 0), () => {
				seen.add(cats[0].state);
			});
			return seen;
		};
		assert.ok(gaits("lazy").has(State.WALK));
		assert.ok(!gaits("lazy").has(State.RUN), "a lazy cat ran for nothing");
		assert.ok(gaits("easygoing").has(State.RUN));
	});
});

describe("the pointer", () => {
	/** Whether a cat comes 1000 px to a pointer `up` above the floor, and stays. */
	const comes = (
		temperament: Temperament,
		up: number,
		over: Partial<Settings> = {},
	): boolean => {
		const { cats, run } = colonyOf([temperament], over);
		cats[0].x = 1000;
		run(25, at(2000, up));
		let near = 0;
		let awake = 0;
		run(600, at(2000, up), () => {
			// A lazy cat may nod off even so.
			if (cats[0].napping) return;
			awake++;
			if (Math.abs(cats[0].x - 2000) < 250) near++;
		});
		return near / awake > 0.8;
	};

	it("is noticed from as far as each cat does", () => {
		assert.deepEqual(
			TEMPERAMENTS.filter((name) => comes(name, 400)),
			["hunter"],
		);
		assert.deepEqual(
			TEMPERAMENTS.filter((name) => comes(name, 200)),
			["easygoing", "playful", "hunter", "glutton"],
		);
		assert.deepEqual(
			TEMPERAMENTS.filter((name) => !comes(name, 100)),
			["aloof"],
		);
	});

	it("is left alone by all when following is off", () => {
		for (const name of TEMPERAMENTS) {
			const { cats, run } = colonyOf([name], { followPointer: false });
			cats[0].x = 1000;
			// Wandering there by chance is not heading for it.
			let heading = 0;
			run(60, at(2000, 100), () => {
				if (Math.abs(cats[0].target - 2000) < 30) heading++;
			});
			assert.ok(heading * DT < 15, `${name} headed for it ${heading} ticks`);
		}
	});

	it("still holds a cat and is no match for a mouse when following is off", () => {
		for (const name of TEMPERAMENTS) {
			const { colony, cats, run } = colonyOf([name], { followPointer: false });
			const { x } = cats[0];
			run(1, () => at(cats[0].x, 10)());
			assert.equal(cats[0].hovered, true);
			assert.ok(Math.abs(cats[0].x - x) < 5, name);
			colony.mouse = makeMouse(cats[0].x + 300);
			run(0.5, at(-5000, 0));
			assert.ok(cats[0].x > x + 5, `${name} ignored the mouse`);
		}
	});
});

describe("napping once the pointer is still", () => {
	it("comes after each cat's own delay", () => {
		for (const name of TEMPERAMENTS) {
			const { cats, run } = colonyOf([name]);
			let asleep = Number.NaN;
			run(
				120,
				(t) => ({ pointer: { x: -5000, y: 0, idleTime: t } }),
				(t) => {
					asleep = t;
					return cats[0].soundAsleep;
				},
			);
			const { napAfter } = TRAITS[name];
			assert.ok(
				asleep >= napAfter && asleep < napAfter + 15,
				`${name} ${asleep}`,
			);
		}
	});

	it("also comes to a cat the pointer was left on", () => {
		for (const name of TEMPERAMENTS) {
			const { cats, run } = colonyOf([name]);
			const { x } = cats[0];
			const { napAfter } = TRAITS[name];
			const parked = (t: number) => ({ pointer: { x, y: 890, idleTime: t } });
			run(napAfter - 1, parked);
			assert.equal(cats[0].hovered, true, name);
			run(15, (t) => parked(napAfter + t));
			assert.equal(cats[0].hovered, false, name);
			assert.equal(cats[0].soundAsleep, true, name);
		}
	});

	it("comes with the pointer left near either end of the screen", () => {
		const groups: Temperament[][] = [
			["playful", "lazy", "hunter"],
			["hunter", "hunter"],
			["easygoing", "easygoing", "easygoing"],
			["easygoing", "hunter", "glutton", "aloof"],
		];
		for (const group of groups)
			for (const [x, up] of [
				[5, 50],
				[1900, 50],
				[1900, 400],
			])
				for (const seed of [1, 2, 3]) {
					const { colony, run } = colonyOf(group, {}, { width: 1920, seed });
					run(90, (t) => ({ pointer: { x, y: 900 - up, idleTime: t } }));
					assert.ok(colony.allAsleep(), `${group} at ${x}, ${up} up, ${seed}`);
				}
	});

	it("puts the colony to sleep with its last cat", () => {
		const { colony, cats, run } = colonyOf(["lazy", "playful"]);
		const still = (t: number) => ({ pointer: { x: -5000, y: 0, idleTime: t } });
		assert.ok(run(25, still, () => cats[0].soundAsleep));
		assert.equal(cats[1].soundAsleep, false);
		assert.equal(colony.allAsleep(), false);
		run(30, (t) => still(25 + t));
		assert.equal(colony.allAsleep(), true);
	});
});

describe("hunger", () => {
	it("comes to a glutton twice as often", () => {
		const meals = (temperament: Temperament): number => {
			const { cats, colony, run } = colonyOf([temperament], { bowls: 1 });
			cats[0].hunger = 0;
			let eating = false;
			let count = 0;
			run(7500, at(-5000, 0), () => {
				colony.bowls[0].food = 3;
				const now = cats[0].state === State.EAT;
				if (now && !eating) count++;
				eating = now;
			});
			return count;
		};
		assert.equal(meals("easygoing"), 4);
		assert.equal(meals("glutton"), 8);
	});
});

describe("changing a cat's temperament", () => {
	it("takes effect at once and leaves the rest of the cat alone", () => {
		const { colony, cats } = colonyOf(["lazy", "aloof"]);
		const before: Cat[] = [...cats];
		cats[0].hunger = 0.7;
		const settings = makeSettings({
			cats: makeCats(2, [{ temperament: "hunter" }, { temperament: "aloof" }]),
		});
		colony.sync(settings, [], { roam: { min: 0, max: 3000 }, floorY: 900 });
		assert.deepEqual([...cats], before);
		assert.equal(cats[0].traits, TRAITS.hunter);
		assert.equal(cats[0].hunger, 0.7);
	});
});
