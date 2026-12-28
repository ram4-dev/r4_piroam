import { PublicIcon } from "@earendil-works/pi-roam/v1/web";
import styles from "./web.module.css";

/** The site's own: what its owner wrote, or the globe. */
export const SiteIcon = ({ icon }: { readonly icon: string }) =>
	icon === "" ? (
		<PublicIcon />
	) : (
		<span aria-hidden="true" className={styles.icon} data-web-icon="">
			{icon}
		</span>
	);
