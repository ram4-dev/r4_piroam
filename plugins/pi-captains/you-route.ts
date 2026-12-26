// The files of an owner's chat over HTTP, for the `img` and `video` of its page: at an address signed for one person,
// one file and one day (`You.address`), which stops working as their sign-in ends. Whoever it signs in must read that
// chat still. Anything else is a 404 that says nothing.

import {
	contribute,
	type FacetHost,
	isChordError,
	type PiRoamPrincipal,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { fileResponse, Http, HttpFailure, type HttpResponse } from "@earendil-works/pi-roam/v1/server";
import type { LogbookId } from "./contract.ts";
import { captainsPlugin } from "./plugin.ts";
import { You, YouStore } from "./you-contract.ts";

const PATH = captainsPlugin.route("you");
export const filePath = (workspace: WorkspaceId, thing: LogbookId, kept: string) =>
	[PATH, ...[workspace, thing, kept].map(encodeURIComponent)].join("/");

const NONE: HttpResponse = { kind: "error", status: 404 };
/** What nobody but the page itself may do with it; and the file at an address never changes. */
const HEADERS = {
	"Cache-Control": "private, max-age=86400, immutable",
	"Content-Security-Policy": "default-src 'none'",
};

export function serveYouRoute(host: FacetHost<PiRoamPrincipal>): void {
	contribute(host, captainsPlugin.id("you-route"), (self) => {
		const store = self.get(YouStore, {});
		self.contribute(Http, {
			routes: {
				[`GET ${PATH}/:workspace/:thing/:kept`]: {
					// Whom nothing signs in gets the same 404 as the rest, not a 401.
					public: true,
					handler: async ({ params }, ctx) => {
						if (ctx.principal?.kind !== "person") return NONE;
						const { workspace, thing, kept } = params as {
							workspace: WorkspaceId;
							thing: LogbookId;
							kept: string;
						};
						try {
							// Held as them: it is refused to who may not read it now.
							await ctx.get(You, { workspace, thing });
							const file = await store.file({ logbook: thing, kept }, ctx);
							if (file === null) return NONE;
							const answer = await fileResponse(file.path, { mime: file.type, inline: true, ranges: true });
							return { ...answer, headers: HEADERS };
						} catch (error) {
							const none = isChordError(error, "forbidden") || isChordError(error, "invalid");
							// A `HttpFailure`: the file is gone from the disk.
							if (none || error instanceof HttpFailure) return NONE;
							throw error;
						}
					},
				},
			},
			csp: { "media-src": ["'self'"] },
		});
	});
}
