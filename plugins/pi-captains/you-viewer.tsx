// The pictures of a piece as large as the window.

import { ImageViewer, type ImageViewerItem } from "@earendil-works/elanor-react";
import { useSheet } from "@earendil-works/pi-roam/v1/web";
import { useMemo } from "react";
import type { Piece } from "./you-contract.ts";
import type { Addresses } from "./you-file.ts";

/** The pictures of a piece as large as the window, over everything; Back closes it. */
export function useViewer(addresses: Addresses) {
	const sheet = useSheet();
	const handle = useMemo(() => ImageViewer.createHandle<ImageViewerItem>(), []);
	const show = (piece: Piece, at: number) => {
		const files = piece.files ?? [];
		void Promise.all(
			files.map(async ({ kept, label }): Promise<ImageViewerItem | undefined> => {
				if (kept === undefined) return undefined;
				const image = new Image();
				image.src = await addresses.of(kept);
				await image.decode();
				return {
					src: image.src,
					alt: label ?? piece.title ?? "",
					width: image.naturalWidth,
					height: image.naturalHeight,
				};
			}),
		).then(
			(all) => {
				const pictures = all.filter((each) => each !== undefined);
				const chosen = all[at];
				if (chosen !== undefined)
					handle.open({ pictures, index: pictures.indexOf(chosen) }, document.activeElement);
			},
			// One that can't be read says so where it stands.
			() => undefined,
		);
	};
	const element = (
		<ImageViewer.Root
			handle={handle}
			onOpenChange={(open) => (open ? sheet.open("viewer") : sheet.close())}
			open={sheet.isOpen("viewer")}
		>
			<ImageViewer.Popup>
				<ImageViewer.Picture />
				<ImageViewer.Count />
				<ImageViewer.Close />
				<ImageViewer.Previous />
				<ImageViewer.Next />
			</ImageViewer.Popup>
		</ImageViewer.Root>
	);
	return { show, element };
}
