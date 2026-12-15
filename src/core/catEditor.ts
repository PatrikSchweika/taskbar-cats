/**
 * Everything a settings window can do to the cats.
 *
 * Both windows draw what is in here and pass the user's clicks on, so the rules
 * are the same on both platforms and can be tested without a window: who may
 * move in or out, what a new cat looks like, what Undo brings back.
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

export class CatEditor {
	private _cats: CatRecord[];
	private readonly _save: (cats: CatRecord[]) => void;
	private readonly _random: () => number;
	/** The cat just adopted, until its page is left. */
	private _fresh: { id: string; nameTyped: boolean } | null = null;
	private _naming: NameEdit | null = null;
	/** The name field is empty right now. */
	private _blank = false;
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
		this._fresh = { id: cat.id, nameTyped: false };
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
		this._change(id, patch);
	}

	/** Whether this cat is so new that it may still turn out quite different. */
	canSurprise(id: string): boolean {
		return this._fresh?.id === id && this.get(id) !== null;
	}

	/** Make a new cat another one, keeping a name the user gave it. */
	surprise(id: string): void {
		const cat = this.get(id);
		if (!cat || !this.canSurprise(id)) return;
		const others = this._cats.filter((other) => other !== cat);
		const { name, ...look } = this._roll(others, cat.name);
		this._change(id, this._fresh?.nameTyped ? look : { name, ...look });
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

	/** The name field changed. A blank one is on its way to something else. */
	typeName(id: string, text: string): void {
		const name = Array.from(text.trim()).slice(0, NAME_MAX).join("").trim();
		this._blank = !name;
		if (!name || !this.get(id)) return;
		if (this._fresh?.id === id) this._fresh.nameTyped = true;
		this._change(id, { name });
	}

	/**
	 * The name field lost the focus. Left empty, it gets back the name it was
	 * entered with, not the last letter standing before it was empty.
	 * @returns what the field should show.
	 */
	endName(id: string): string {
		const edit = this._naming;
		const blank = this._blank;
		this._naming = null;
		this._blank = false;
		if (blank && edit?.id === id) {
			if (this._fresh?.id === id) this._fresh.nameTyped = edit.typedBefore;
			this._change(id, { name: edit.before });
		}
		return this.get(id)?.name ?? "";
	}

	/** The cat's page was left: a new cat is now one of the others. */
	leavePage(): void {
		if (this._naming) this.endName(this._naming.id);
		this._fresh = null;
	}

	// -- inside ---------------------------------------------------------------

	private _change(id: string, patch: Partial<Omit<CatRecord, "id">>): void {
		const cat = this.get(id);
		if (!cat) return;
		const next = { ...cat, ...patch };
		this._commit(this._cats.map((other) => (other === cat ? next : other)));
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

	/** Who a new cat turns out to be. @param avoid a name it must not get. */
	private _roll(
		others: readonly CatRecord[],
		avoid = "",
	): Omit<CatRecord, "id" | "coat"> {
		const names = new Set([...others.map((cat) => cat.name), avoid]);
		const worn = new Set(others.map((cat) => cat.fur));
		const unworn = FURS.filter((fur) => !worn.has(fur));
		return {
			name: this._pick(CAT_NAMES.filter((name) => !names.has(name))),
			fur: this._pick(unworn.length ? unworn : FURS),
			tail: this._random() < 1 / 2 ? "" : this._pick(TAILS),
			accessory:
				this._random() < 1 / 3
					? formatAccessory({
							name: this._pick(ACCESSORIES),
							colour: this._pick(ACCESSORY_COLOURS),
						})
					: "",
			size: "normal",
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
