/**
 * Everything a settings window can do to the cats.
 *
 * The settings windows draw what is in here and pass the user's clicks on, so
 * the rules are the same on every platform and can be tested without a window:
 * who may move in or out, what a new cat looks like, what Undo brings back.
 */
import {
	CAT_NAMES,
	type CatRecord,
	MAX_CATS,
	NAME_MAX,
	normalizeCats,
} from "./cats.js";
import { FURS, TAILS } from "./coat.js";
import { ACCESSORIES, formatAccessory } from "./looks.js";
import { CHARACTERS } from "./temperament.js";

/** What can be changed about a cat directly. Names go through their field. */
export type CatPatch = Partial<Omit<CatRecord, "id" | "name">>;

/** Accessory colours that suit the art on every fur. */
const ACCESSORY_COLOURS = [
	"#c0392b",
	"#2e86ab",
	"#3f7a44",
	"#8e5ea2",
	"#e2bd3f",
] as const;

/** A name being typed, and what to put back if the field is left empty. */
interface NameEdit {
	id: string;
	before: string;
	/** Whether `before` was itself typed by the user. */
	typedBefore: boolean;
}

/** A surprise or a random name, and what it replaced. */
interface Roll {
	id: string;
	before: Partial<Omit<CatRecord, "id" | "size">>;
	/** Whether the user had chosen the new cat's name by then. */
	nameTyped: boolean;
}

export class CatEditor {
	private _cats: CatRecord[];
	private readonly _save: (cats: CatRecord[]) => void;
	private readonly _random: () => number;
	/** The cat just adopted, until its page is left. */
	private _fresh: {
		id: string;
		nameTyped: boolean;
		/** Whether the user chose its temperament. */
		temperamentPicked: boolean;
	} | null = null;
	private _naming: NameEdit | null = null;
	/** What can be taken back on the page that is open, latest last. */
	private _rolls: Roll[] = [];
	private _rehomed: { cat: CatRecord; index: number } | null = null;

	/** @param save is given the whole list after every change. */
	constructor(
		cats: readonly CatRecord[],
		save: (cats: CatRecord[]) => void,
		random: () => number = Math.random,
	) {
		this._cats = [...cats];
		this._save = save;
		this._random = random;
	}

	get cats(): readonly CatRecord[] {
		return this._cats;
	}

	get(id: string): CatRecord | null {
		return this._cats.find((cat) => cat.id === id) ?? null;
	}

	/** Take over cats that were changed elsewhere, or come back from saving. */
	load(cats: readonly CatRecord[]): void {
		this._cats = [...cats];
	}

	// -- moving in and out ----------------------------------------------------

	get canAdopt(): boolean {
		return this._cats.length < MAX_CATS;
	}

	get canRehome(): boolean {
		return this._cats.length > 1;
	}

	/** Take in a new cat. Null when there is no room for one. */
	adopt(): CatRecord | null {
		if (!this.canAdopt) return null;
		const cat: CatRecord = {
			id: this._newId(),
			coat: "",
			...this._roll(this._cats),
		};
		this._fresh = {
			id: cat.id,
			nameTyped: false,
			temperamentPicked: false,
		};
		this._rolls = [];
		this._rehomed = null;
		this._commit([...this._cats, cat]);
		return cat;
	}

	/** Let a cat go. Null for the last one, and for one that is gone already. */
	rehome(id: string): CatRecord | null {
		const cat = this.get(id);
		if (!cat || !this.canRehome) return null;
		this._rehomed = { cat, index: this._cats.indexOf(cat) };
		if (this._fresh?.id === id) this._fresh = null;
		if (this._naming?.id === id) this._naming = null;
		this._commit(this._cats.filter((other) => other !== cat));
		return cat;
	}

	/** The cat {@link undo} would bring back. */
	get rehomed(): CatRecord | null {
		return this._rehomed?.cat ?? null;
	}

	/** Bring back the cat that left last, to where it was in the list. */
	undo(): CatRecord | null {
		const rehomed = this._rehomed;
		this._rehomed = null;
		if (!rehomed || !this.canAdopt || this.get(rehomed.cat.id)) return null;
		const cats = [...this._cats];
		cats.splice(rehomed.index, 0, rehomed.cat);
		this._commit(cats);
		return rehomed.cat;
	}

	/** It is too late to undo. */
	forgetRehomed(): void {
		this._rehomed = null;
	}

	// -- shaping --------------------------------------------------------------

	update(id: string, patch: CatPatch): void {
		if (patch.temperament !== undefined) {
			if (this._fresh?.id === id) this._fresh.temperamentPicked = true;
			// One that was picked is not for an older surprise's Undo to replace.
			this._forget("temperament");
		}
		this._change(id, patch);
	}

	/**
	 * Give a cat other looks. One that was only just adopted becomes another cat
	 * altogether, so it gets another name and temperament too, except for what
	 * the user chose.
	 */
	surprise(id: string): void {
		const cat = this.get(id);
		if (!cat) return;
		const others = this._cats.filter((other) => other !== cat);
		const { name, temperament, fur, tail, accessory } = this._roll(others, cat);
		const rename = this._fresh?.id === id && !this._fresh.nameTyped;
		const retemper = this._fresh?.id === id && !this._fresh.temperamentPicked;
		this._remember(id, {
			fur: cat.fur,
			coat: cat.coat,
			tail: cat.tail,
			accessory: cat.accessory,
			...(rename && { name: cat.name }),
			...(retemper && { temperament: cat.temperament }),
		});
		this._change(id, {
			fur,
			tail,
			accessory,
			...(rename && { name }),
			...(retemper && { temperament }),
		});
	}

	/** Give a cat a name out of the hat, which counts as one the user chose. */
	randomName(id: string): void {
		const cat = this.get(id);
		if (!cat) return;
		this._remember(id, { name: cat.name });
		if (this._fresh?.id === id) this._fresh.nameTyped = true;
		const others = this._cats.filter((other) => other !== cat);
		this._change(id, { name: this._freeName(others, cat.name) });
	}

	/** Whether {@link undoRoll} has anything to take back. */
	canUndoRoll(id: string): boolean {
		return this._rolls.at(-1)?.id === id && this.get(id) !== null;
	}

	/** Take back the latest surprise or random name, and then the one before. */
	undoRoll(id: string): void {
		if (!this.canUndoRoll(id)) return;
		const roll = this._rolls.pop();
		if (!roll) return;
		if (roll.before.name !== undefined && this._fresh?.id === id)
			this._fresh.nameTyped = roll.nameTyped;
		this._change(id, roll.before);
	}

	/** The name field got the focus. */
	beginName(id: string): void {
		const cat = this.get(id);
		if (!cat) return;
		this._naming = {
			id,
			before: cat.name,
			typedBefore: this._fresh?.id === id && this._fresh.nameTyped,
		};
	}

	/**
	 * The name field changed. While it is empty the cat has the name the field
	 * was entered with, not the last letter standing before it was empty. That
	 * is saved at once, since a closing window may never leave the field.
	 */
	typeName(id: string, text: string): void {
		const name = Array.from(text.trim()).slice(0, NAME_MAX).join("").trim();
		const edit = this._naming?.id === id ? this._naming : null;
		if (!name && !edit) return;
		if (this._fresh?.id === id)
			this._fresh.nameTyped = name ? true : (edit?.typedBefore ?? false);
		// A typed name is not for an Undo of something older to replace.
		if (name) this._forget("name");
		this._change(id, { name: name || edit?.before });
	}

	/**
	 * The name field lost the focus.
	 * @returns what the field should show.
	 */
	endName(id: string): string {
		this._naming = null;
		return this.get(id)?.name ?? "";
	}

	/** The cat's page was left: a new cat is now one of the others. */
	leavePage(): void {
		this._naming = null;
		this._fresh = null;
		this._rolls = [];
	}

	// -- inside ---------------------------------------------------------------

	private _change(id: string, patch: Partial<Omit<CatRecord, "id">>): void {
		const cat = this.get(id);
		if (!cat) return;
		const next = { ...cat, ...patch };
		this._commit(this._cats.map((other) => (other === cat ? next : other)));
	}

	private _remember(id: string, before: Roll["before"]): void {
		const nameTyped = this._fresh?.id === id && this._fresh.nameTyped;
		this._rolls.push({ id, before, nameTyped });
	}

	/** Leave one thing out of everything that can still be undone. */
	private _forget(what: "name" | "temperament"): void {
		this._rolls = this._rolls.flatMap((roll) => {
			const { [what]: _, ...before } = roll.before;
			return Object.keys(before).length ? [{ ...roll, before }] : [];
		});
	}

	private _commit(cats: CatRecord[]): void {
		// The same checks a stored cat gets, so what is shown is what is saved.
		this._cats = normalizeCats(cats);
		this._save([...this._cats]);
	}

	private _pick<T>(from: readonly T[]): T {
		const at = Math.floor(this._random() * from.length);
		return from[Math.min(at, from.length - 1)] as T;
	}

	private _freeName(others: readonly CatRecord[], avoid = ""): string {
		const taken = new Set([...others.map((cat) => cat.name), avoid]);
		return this._pick(CAT_NAMES.filter((name) => !taken.has(name)));
	}

	/** Who a new cat turns out to be. @param avoid whom it must differ from. */
	private _roll(
		others: readonly CatRecord[],
		avoid?: CatRecord,
	): Omit<CatRecord, "id" | "coat"> {
		const worn = new Set(others.map((cat) => cat.fur));
		const furs = FURS.filter((fur) => fur !== avoid?.fur);
		const unworn = furs.filter((fur) => !worn.has(fur));
		const here = new Set(others.map((cat) => cat.temperament));
		const characters = CHARACTERS.filter((c) => c !== avoid?.temperament);
		const missing = characters.filter((c) => !here.has(c));
		return {
			name: this._freeName(others, avoid?.name),
			fur: this._pick(unworn.length ? unworn : furs),
			tail: this._random() < 1 / 2 ? "" : this._pick(TAILS),
			accessory:
				this._random() < 1 / 3
					? formatAccessory({
							name: this._pick(ACCESSORIES),
							colour: this._pick(ACCESSORY_COLOURS),
						})
					: "",
			size: "normal",
			temperament: this._pick(missing.length ? missing : characters),
		};
	}

	private _newId(): string {
		for (;;) {
			let id = "c";
			while (id.length < 9) id += Math.floor(this._random() * 36).toString(36);
			if (!this.get(id) && this._rehomed?.cat.id !== id) return id;
		}
	}
}
