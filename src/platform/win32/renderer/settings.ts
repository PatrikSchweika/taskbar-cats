/**
 * The settings window, built from the shared settings table.
 *
 * The cats come first, with a list and pages of their own. Every other row is
 * generated from INT_SETTINGS and BOOL_SETTINGS, so a new setting appears in
 * this window as soon as it exists in core/config.ts — the same property that
 * makes the GNOME prefs dialog and this one agree on ranges.
 */

import {
	AUTO_POSITION,
	BOOL_SETTINGS,
	CHOICE_SETTINGS,
	INT_SETTINGS,
	type SeasonChoice,
	type Settings,
} from "../../../core/config.js";
import {
	acceleratorFromKeyEvent,
	describeAccelerator,
	formatAccelerator,
	hasModifier,
	parseAccelerator,
} from "../../../core/hotkey.js";
import { currentSeason, SEASON_NAMES, SEASONS } from "../../../core/season.js";
import {
	GROUPS,
	type Group,
	groupOf,
	labelOf,
	positionsLabel,
	SEASONS_HINT,
	SEASONS_TITLE,
	seasonLabel,
} from "../../../core/settingsText.js";
import {
	previewAnimation,
	type SpriteManifest,
} from "../../../core/sprites.js";
import type { SettingsDescription } from "../ipc.js";
import { CatList } from "./catList.js";
import { dropDown, element, row } from "./dom.js";
import { SpritePreview } from "./preview.js";
import { WebSpriteSet } from "./sprites.js";
import { WINDOWS_WORDS } from "./words.js";

declare const cats: {
	onSettings(fn: (settings: Settings) => void): void;
	onArrange(fn: (on: boolean) => void): void;
	setArranging(on: boolean): void;
	apply(patch: Partial<Settings>): void;
	describe(): Promise<SettingsDescription>;
	manifest(): Promise<SpriteManifest>;
};

async function main(): Promise<void> {
	const form = document.getElementById("form");
	const footer = document.getElementById("footer");
	const home = document.getElementById("home");
	const stage = document.getElementById("stage");
	const notice = document.getElementById("notice");
	if (!form || !footer || !home || !stage || !notice)
		throw new Error("settings window markup is missing");

	// Main says whether arrange mode is on as soon as the page has loaded,
	// which can be before the awaits below finish, so listen first.
	const arrangeButton = element("button", undefined, "Arrange on screen…");
	arrangeButton.addEventListener("click", () => cats.setArranging(true));
	cats.onArrange((on) => {
		arrangeButton.disabled = on;
	});

	const description = await cats.describe();
	const manifest = await cats.manifest();
	let current = description.settings;

	/** Controls that need updating when settings change elsewhere. */
	const sync: ((settings: Settings) => void)[] = [];

	if (description.shellError) {
		const warning = element(
			"div",
			"warning",
			"The taskbar helper could not be loaded, so the cats cannot see your icons. They will still roam the bottom of the screen.",
		);
		form.appendChild(warning);
	}

	// -- the cats ----------------------------------------------------------
	// The previews need one animation, so they load only that.
	const { name: previewName, count } = previewAnimation(manifest);
	const sprites = await WebSpriteSet.load({
		...manifest,
		animations: { [previewName]: count },
		props: {},
	});
	const catList = new CatList({
		settings: current,
		home,
		stage,
		notice,
		makePreview: (size, still) =>
			new SpritePreview(sprites, previewName, size, still),
		wear: (looks) => sprites.wear(looks),
		save: (list) => cats.apply({ cats: list }),
	});
	form.appendChild(catList.element);
	sync.push((settings) => catList.load(settings));

	// -- everything else, under its heading --------------------------------
	const seasonsGroup = element("section", "group");
	seasonsGroup.appendChild(element("h2", undefined, SEASONS_TITLE));
	form.appendChild(seasonsGroup);
	const groups = new Map(
		GROUPS.map((title) => {
			const group = element("section", "group");
			group.appendChild(element("h2", undefined, title));
			form.appendChild(group);
			return [title, group];
		}),
	);
	const place = (title: Group, ...nodes: HTMLElement[]): void =>
		groups.get(title)?.append(...nodes);

	for (const [name, spec] of Object.entries(INT_SETTINGS)) {
		const label = labelOf(name, WINDOWS_WORDS);
		const input = element("input");
		input.type = "range";
		input.min = String(spec.min);
		input.max = String(spec.max);
		input.step = "1";
		input.value = String(current[name as keyof Settings] as number);

		const readout = element("span", "value", input.value);
		input.addEventListener("input", () => {
			readout.textContent = input.value;
			cats.apply({ [name]: Number(input.value) } as Partial<Settings>);
		});
		sync.push((settings) => {
			const value = String(settings[name as keyof Settings] as number);
			input.value = value;
			readout.textContent = value;
		});

		place(groupOf(name), row(label.title, label.hint, input, readout));
	}

	const boolRow = (
		name: string,
	): { wrapper: HTMLElement; input: HTMLInputElement } => {
		const label = labelOf(name, WINDOWS_WORDS);
		const input = element("input");
		input.type = "checkbox";
		input.checked = current[name as keyof Settings] as boolean;
		input.addEventListener("change", () => {
			cats.apply({ [name]: input.checked } as Partial<Settings>);
		});
		sync.push((settings) => {
			input.checked = settings[name as keyof Settings] as boolean;
		});
		return { wrapper: row(label.title, label.hint, input), input };
	};

	const seasonal = new Set<string>(
		SEASON_NAMES.flatMap((name) => SEASONS[name].settings),
	);
	for (const name of Object.keys(BOOL_SETTINGS)) {
		// Those of a season are with that season, below.
		if (seasonal.has(name)) continue;
		const { wrapper, input } = boolRow(name);
		// The GNOME backend shakes the real dock icon while a cat claws it.
		// Nothing outside explorer.exe can do that to a taskbar button, so the
		// setting is shown, explained and disabled rather than quietly missing.
		if (name === "wiggleIcons") {
			input.disabled = true;
			wrapper.classList.add("disabled");
		}
		place(groupOf(name), wrapper);
	}

	// -- seasons -----------------------------------------------------------
	// Which season the cats dress up for, then the settings of the one it is
	// right now, whether by the calendar or because it was picked.
	const seasons = (): void => {
		const section = element("div", "seasons");
		section.appendChild(element("div", "hint", SEASONS_HINT));
		seasonsGroup.appendChild(section);

		const { choices } = CHOICE_SETTINGS.season;
		const picker = dropDown(choices, seasonLabel);
		picker.addEventListener("change", () => {
			cats.apply({ season: picker.value as SeasonChoice });
		});
		const label = labelOf("season", WINDOWS_WORDS);
		section.appendChild(row(label.title, label.hint, picker));

		const blocks = SEASON_NAMES.map((name) => {
			const { title, dates, settings: own } = SEASONS[name];
			const block = element("div", "season");
			block.appendChild(element("div", "title", title));
			block.appendChild(element("div", "hint", dates));
			for (const setting of own) block.appendChild(boolRow(setting).wrapper);
			section.appendChild(block);
			return { name, block };
		});

		const render = (settings: Settings): void => {
			picker.value = settings.season;
			const now = currentSeason(settings.season, new Date());
			for (const { name, block } of blocks) block.hidden = name !== now;
		};
		render(current);
		sync.push(render);
	};
	seasons();

	// -- positions ---------------------------------------------------------
	// One slider per bed, post and bowl — a percentage of the floor from the left —
	// with an "Auto" box that hands the placement back to the cats. The rows
	// follow the count, so they are rebuilt whenever the settings change.
	const positions = (
		countName: "beds" | "scratchers" | "bowls",
		listName: "bedPositions" | "scratcherPositions" | "bowlPositions",
		noun: "Bed" | "Post" | "Bowl",
	): void => {
		const section = element("div", "positions");
		const label = positionsLabel(noun);
		section.appendChild(element("div", "title", label.title));
		section.appendChild(element("div", "hint", label.hint));
		const list = element("div", "list");
		section.appendChild(list);
		place("Furniture and toys", section);

		interface Controls {
			slider: HTMLInputElement;
			readout: HTMLElement;
			auto: HTMLInputElement;
			wrapper: HTMLElement;
		}
		let shownCount = -1;
		const controls: Controls[] = [];

		const commit = (): void => {
			const values = [...current[listName]];
			controls.forEach(({ slider, auto }, k) => {
				values[k] = auto.checked ? AUTO_POSITION : Number(slider.value);
			});
			for (let k = 0; k < values.length; k++)
				if (values[k] === undefined) values[k] = AUTO_POSITION;
			cats.apply({ [listName]: values } as Partial<Settings>);
		};

		const reflect = (c: Controls): void => {
			c.slider.disabled = c.auto.checked;
			c.readout.textContent = c.auto.checked ? "auto" : c.slider.value;
			c.wrapper.classList.toggle("disabled", c.auto.checked);
		};

		const render = (settings: Settings): void => {
			const count = settings[countName];
			section.hidden = count === 0;
			if (count !== shownCount) {
				shownCount = count;
				list.textContent = "";
				controls.length = 0;
				for (let i = 0; i < count; i++) {
					const slider = element("input");
					slider.type = "range";
					slider.min = "0";
					slider.max = "100";
					slider.step = "1";
					// A fresh row starts in the middle, so unticking Auto puts
					// the prop somewhere visible straight away.
					slider.value = "50";
					const readout = element("span", "value");
					const auto = element("input");
					auto.type = "checkbox";
					const autoLabel = element("label", "auto");
					autoLabel.appendChild(auto);
					autoLabel.appendChild(element("span", undefined, "Auto"));

					const side = element("div", "control");
					side.appendChild(readout);
					side.appendChild(slider);
					side.appendChild(autoLabel);
					const wrapper = element("div", "row");
					const text = element("div", "text");
					text.appendChild(element("div", "title", `${noun} ${i + 1}`));
					wrapper.appendChild(text);
					wrapper.appendChild(side);
					list.appendChild(wrapper);

					const c: Controls = { slider, readout, auto, wrapper };
					slider.addEventListener("input", () => {
						reflect(c);
						commit();
					});
					auto.addEventListener("change", () => {
						reflect(c);
						commit();
					});
					controls.push(c);
				}
			}
			controls.forEach((c, i) => {
				const value = settings[listName][i];
				const isAuto = value === undefined || value === AUTO_POSITION;
				c.auto.checked = isAuto;
				if (!isAuto) c.slider.value = String(value);
				reflect(c);
			});
		};
		render(current);
		sync.push(render);
	};
	// -- arranging on screen -----------------------------------------------
	// The easy way to place the furniture: drag it along the taskbar itself.
	// Disabled while that is already going on.
	const arrange = labelOf("arrange", WINDOWS_WORDS);
	place("Furniture and toys", row(arrange.title, arrange.hint, arrangeButton));

	positions("beds", "bedPositions", "Bed");
	positions("scratchers", "scratcherPositions", "Post");
	positions("bowls", "bowlPositions", "Bowl");

	// -- the hide hotkey ---------------------------------------------------
	const hotkeyRow = (): void => {
		const shown = element("span", "value");
		const button = element("button", undefined, "Change");
		const label = labelOf("hotkey", WINDOWS_WORDS);
		const wrapper = row(label.title, label.hint, button, shown);
		const status = element("div", "error");
		status.hidden = true;
		wrapper.querySelector(".text")?.appendChild(status);
		place("Behaviour", wrapper);

		const show = (settings: Settings): void => {
			const accel = settings.toggleHotkey[0]
				? parseAccelerator(settings.toggleHotkey[0])
				: null;
			shown.textContent = accel ? describeAccelerator(accel) : "Not set";
		};
		const showStatus = (error: string | null): void => {
			status.textContent = error ?? "";
			status.hidden = !error;
		};
		const refreshStatus = async (): Promise<void> => {
			showStatus((await cats.describe()).hotkeyError);
		};

		let capturing = false;
		const stop = (): void => {
			capturing = false;
			button.textContent = "Change";
			document.removeEventListener("keydown", onKey, true);
			show(current);
		};
		const onKey = (event: KeyboardEvent): void => {
			event.preventDefault();
			event.stopPropagation();
			if (event.key === "Escape") {
				stop();
				return;
			}
			const accel = acceleratorFromKeyEvent(event);
			if (event.key === "Backspace" && accel && !hasModifier(accel)) {
				cats.apply({ toggleHotkey: [] });
				stop();
				void refreshStatus();
				return;
			}
			if (!accel) return; // a modifier on its own: keep waiting
			if (!hasModifier(accel)) {
				shown.textContent = "Add Ctrl, Alt, Shift or Win";
				return;
			}
			cats.apply({ toggleHotkey: [formatAccelerator(accel)] });
			stop();
			void refreshStatus();
		};
		button.addEventListener("click", () => {
			if (capturing) {
				stop();
				return;
			}
			capturing = true;
			button.textContent = "Cancel";
			shown.textContent = "Press the new shortcut…";
			document.addEventListener("keydown", onKey, true);
		});

		show(current);
		sync.push((settings) => {
			if (!capturing) show(settings);
		});
		showStatus(description.hotkeyError);
	};
	hotkeyRow();

	footer.textContent = description.configPath;

	cats.onSettings((settings) => {
		current = settings;
		for (const update of sync) update(settings);
	});
}

void main().catch((e) => {
	const form = document.getElementById("form");
	if (form) form.textContent = `Could not load settings: ${e}`;
});
