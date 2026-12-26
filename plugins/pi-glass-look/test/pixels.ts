// What a picture of the page has in it, to compare colors: a PNG as the browser gives it, read with no package.
import { readFile } from "node:fs/promises";
import { inflateSync } from "node:zlib";
import type { Rgb } from "./contrast.ts";

export type Picture = { readonly width: number; readonly height: number; at(x: number, y: number): Rgb };
export type Box = readonly [x: number, y: number, width: number, height: number];

export async function picture(path: string): Promise<Picture> {
	const file = await readFile(path);
	const [width, height, depth, kind] = [file.readUInt32BE(16), file.readUInt32BE(20), file[24], file[25]];
	if (depth !== 8 || (kind !== 2 && kind !== 6)) throw new Error(`PNG: ${depth} bits, kind ${kind}`);
	const each = kind === 6 ? 4 : 3;
	const parts: Buffer[] = [];
	for (let at = 8; at < file.length; ) {
		const size = file.readUInt32BE(at);
		if (file.toString("latin1", at + 4, at + 8) === "IDAT") parts.push(file.subarray(at + 8, at + 8 + size));
		at += size + 12;
	}
	const raw = inflateSync(Buffer.concat(parts));
	const row = width * each;
	const out = Buffer.alloc(row * height);
	for (let y = 0; y < height; y += 1) {
		const filter = raw[y * (row + 1)];
		for (let x = 0; x < row; x += 1) {
			const left = x >= each ? (out[y * row + x - each] ?? 0) : 0;
			const up = y > 0 ? (out[(y - 1) * row + x] ?? 0) : 0;
			const corner = x >= each && y > 0 ? (out[(y - 1) * row + x - each] ?? 0) : 0;
			const guess = left + up - corner;
			const [a, b, c] = [Math.abs(guess - left), Math.abs(guess - up), Math.abs(guess - corner)];
			const paeth = a <= b && a <= c ? left : b <= c ? up : corner;
			const add = [0, left, up, (left + up) >> 1, paeth][filter ?? 0] ?? 0;
			out[y * row + x] = ((raw[y * (row + 1) + 1 + x] ?? 0) + add) & 255;
		}
	}
	return {
		width,
		height,
		at: (x, y) => {
			const at = y * row + x * each;
			return [out[at] ?? 0, out[at + 1] ?? 0, out[at + 2] ?? 0];
		},
	};
}

/** The color most of a box is of, channel by channel: its words and its rim don't count. `scale`: pixels to one of CSS. */
export function mostly({ width, height, at }: Picture, [x, y, w, h]: Box, scale: number): Rgb {
	const channels: [number[], number[], number[]] = [[], [], []];
	const until = (from: number, size: number, most: number) => Math.min(most, Math.round((from + size) * scale));
	for (let py = Math.max(0, Math.round(y * scale)); py < until(y, h, height); py += 1)
		for (let px = Math.max(0, Math.round(x * scale)); px < until(x, w, width); px += 1)
			for (const [n, value] of at(px, py).entries()) channels[n]?.push(value);
	return channels.map((each) => each.sort((a, b) => a - b)[each.length >> 1] ?? 0) as unknown as Rgb;
}
