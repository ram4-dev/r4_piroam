// Paths of a machine, as text: macOS and Linux alone.

/** A full path with nothing in it to resolve: no `.`, no `..`, no empty part, no slash at its end. */
export const isFull = (path: string): boolean =>
	path === "/" ||
	(path.startsWith("/") &&
		path
			.slice(1)
			.split("/")
			.every((part) => part !== "" && part !== "." && part !== ".."));

export const baseOf = (path: string): string => path.slice(path.lastIndexOf("/") + 1);
export const parentOf = (path: string): string => path.slice(0, path.lastIndexOf("/")) || "/";

/** Whether `path` is `folder` or inside it. */
export const isIn = (path: string, folder: string): boolean =>
	path === folder || path.startsWith(folder === "/" ? "/" : `${folder}/`);
