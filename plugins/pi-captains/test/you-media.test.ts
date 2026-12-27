// Which files a piece may show: known by what is in them, whatever they are called.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MOST_BYTES, readMedia, typeOf } from "../you-media.ts";

const bytes = (text: string) => Buffer.from(text, "latin1");
/** The first box of an MP4's kind of file, that says what it is and what else it can be read as. */
const box = (main: string, ...more: string[]) =>
	bytes(`\0\0\0${String.fromCharCode(16 + 4 * more.length)}ftyp${main}\0\0\x02\0${more.join("")}\0\0\0\x08mdat`);

describe("a file", () => {
	it("is what its first bytes say", () => {
		const types = {
			"image/png": bytes("\x89PNG\r\n\x1a\n\0\0\0\rIHDR"),
			"image/jpeg": bytes("\xff\xd8\xff\xe0\0\x10JFIF"),
			"image/gif": bytes("GIF89a\x01\0"),
			"image/webp": bytes("RIFF\x24\0\0\0WEBPVP8 "),
			"image/avif": box("avif", "mif1", "miaf"),
			"video/mp4": box("isom", "isom", "iso2", "avc1", "mp41"),
			"video/webm": bytes("\x1a\x45\xdf\xa3\x9f\x42\x86\x81\x01\x42\x82\x84webm\x42\x87\x81\x04"),
		};
		for (const [type, head] of Object.entries(types)) assert.equal(typeOf(head), type);
		assert.equal(typeOf(box("mif1", "avif")), "image/avif");
		assert.equal(typeOf(box("M4V ", "mp42")), "video/mp4");
		// A part of a larger buffer reads as itself.
		assert.equal(typeOf(Buffer.concat([bytes("???"), types["video/mp4"]]).subarray(3)), "video/mp4");
	});

	it("is none that can run, nor one browsers don't all show", () => {
		const none = [
			"",
			"<!doctype html><script>alert(1)</script>",
			"<svg xmlns='http://www.w3.org/2000/svg'><script/></svg>",
			"%PDF-1.7",
			"RIFF\x24\0\0\0WAVEfmt ",
			"\x1a\x45\xdf\xa3\x93\x42\x82\x88matroska",
			" \x89PNG\r\n\x1a\n",
		];
		for (const text of none) assert.equal(typeOf(bytes(text)), undefined, text);
		assert.equal(typeOf(box("qt  ", "mp42")), undefined);
		assert.equal(typeOf(box("heic", "mif1", "heic")), undefined);
	});

	it("is refused with what to do about it", () => {
		const png = bytes("\x89PNG\r\n\x1a\n");
		const wrong = (...args: Parameters<typeof readMedia>) => {
			const read = readMedia(...args);
			return "wrong" in read ? read.wrong : undefined;
		};
		assert.deepEqual(readMedia("image", png, MOST_BYTES.image), { type: "image/png" });
		assert.match(wrong("image", png, MOST_BYTES.image + 1)!, /^9 MB, and at most 8 MB fit; send it smaller/);
		assert.match(wrong("video", box("isom"), 90 * 1024 * 1024)!, /^90 MB, and at most 40 MB fit; send it shorter/);
		assert.match(wrong("video", png, 10)!, /^not a video .* MP4 or WebM$/);
		assert.match(wrong("image", bytes("<html>"), 10)!, /^not an image .* PNG, JPEG, WebP, GIF or AVIF$/);
	});
});
