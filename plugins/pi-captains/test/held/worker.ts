// A session as Pi's own backup leaves it while it copies it whole to a slow place: an export holds what is written down
// until it ends, so it takes no message. Here, as long as the file `CAPTAINS_TEST_HELD` is there as the session
// starts, but for those named in it.
import { existsSync, readFileSync } from "node:fs";
import { BACKGROUND_CONTEXT, contribute, defineFacet, plugin } from "@earendil-works/pi-roam/v1";
import { WorkerRuntime } from "@earendil-works/pi-roam/v1/worker";

export default defineFacet((host) => {
	contribute(host, plugin("ram4.captains-test-held").id("export"), (self) => {
		const runtime = self.registry(WorkerRuntime);
		self.open(
			async () => {
				const file = process.env.CAPTAINS_TEST_HELD;
				if (file === undefined || !existsSync(file)) return undefined;
				if (readFileSync(file, "utf8").includes(runtime.value.session)) return undefined;
				const parts = runtime.value.store.export(BACKGROUND_CONTEXT);
				await parts.next();
				const timer = setInterval(() => {
					if (existsSync(file)) return;
					clearInterval(timer);
					void parts.return?.(undefined);
				}, 50);
				return () => {
					clearInterval(timer);
					void parts.return?.(undefined);
				};
			},
			(stop) => stop?.(),
		);
	});
});
