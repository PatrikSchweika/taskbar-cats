import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { CatRecord } from "../../src/core/cats.ts";
import {
	ACCESSORY_LABELS,
	describeCat,
	FUR_LABELS,
	PATTERN_LABELS,
	TAIL_LABELS,
} from "../../src/core/catText.ts";
import { FURS, PATTERNS, TAILS } from "../../src/core/coat.ts";
import { ACCESSORIES } from "../../src/core/looks.ts";

const COAT = "stripes #112233 #445566 #778899";
const cat: CatRecord = {
	id: "x1",
	name: "Miso",
	fur: "black",
	coat: "",
	tail: "",
	accessory: "",
	size: "normal",
	temperament: "easygoing",
};

describe("catText", () => {
	it("describes a cat in one line", () => {
		const d = (over: Partial<CatRecord>) => describeCat({ ...cat, ...over });
		assert.equal(d({ fur: "grey-tabby" }), "Easygoing grey tabby");
		assert.equal(
			d({
				temperament: "lazy",
				fur: "calico",
				tail: "fluffy",
				accessory: "bell #c0392b",
			}),
			"Lazy calico, fluffy tail, bell",
		);
		assert.equal(
			d({ temperament: "hunter", fur: "grey-tabby", tail: "bobtail" }),
			"Hunter, grey tabby, bobtail",
		);
		assert.equal(
			d({
				temperament: "lazy",
				fur: "custom",
				coat: COAT,
				accessory: "bow #c0392b",
			}),
			"Lazy, own colours, bow tie",
		);
	});
	it("has a label for every fur, tail, accessory and pattern", () => {
		for (const fur of [...FURS, "custom"]) assert.ok(FUR_LABELS[fur]);
		for (const tail of ["", ...TAILS]) assert.ok(TAIL_LABELS[tail]);
		for (const name of ["", ...ACCESSORIES]) assert.ok(ACCESSORY_LABELS[name]);
		for (const pattern of PATTERNS) assert.ok(PATTERN_LABELS[pattern]);
	});
});
