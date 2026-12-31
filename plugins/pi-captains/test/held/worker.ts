// A session as Pi's own backup leaves it while it copies it whole to a slow place: an export holds what is written down
// until it ends, so it takes no message. Here, as long as the file `CAPTAINS_TEST_HELD` is there as the session
// starts, but for those named in it. With `queued` in it, from a moment later: once the session could take a message, so
// that the one it is sent waits in Pi's own queue and is taken as soon as the export ends, whatever its sender does.
import { existsSync, readFileSync } from "node:fs";
import { BACKGROUND_CONTEXT, contribute, defineFacet, plugin, until } from "@earendil-works/pi-roam/v1";
import { WorkerRuntime } from "@earendil-works/pi-roam/v1/worker";
import { SessionHarness } from "@earendil-works/pi-roam/v1/worker/harness";

export default defineFacet((host) => {
	contribute(host, plugin("ram4.captains-test-held").id("export"), (self) => {
		const runtime = self.registry(WorkerRuntime);
		const harness = self.registry(SessionHarness);
		const file = process.env.CAPTAINS_TEST_HELD;
		const said = file !== undefined && existsSync(file) ? readFileSync(file, "utf8") : undefined;
		const isHeld = () => said !== undefined && !said.includes(runtime.value.session);
		const hold = async () => {
			const parts = runtime.value.store.export(BACKGROUND_CONTEXT);
			await parts.next();
			const end = () => {
				clearInterval(timer);
				void parts.return?.(undefined);
			};
			const timer = setInterval(() => {
				if (!existsSync(file!)) end();
			}, 50);
			return end;
		};
		self.open(
			async () => (isHeld() && !said!.includes("queued") ? hold() : undefined),
			(end) => end?.(),
		);
		self.onLive(async (ctx) => {
			if (!isHeld() || !said!.includes("queued")) return;
			const open = await until(harness, (value) => value !== undefined, ctx);
			await open!.ready(ctx);
			const end = await hold();
			ctx.abortSignal?.addEventListener("abort", end, { once: true });
		});
	});
});
