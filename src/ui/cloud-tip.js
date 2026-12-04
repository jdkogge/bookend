// The advice to keep backups and scans in a cloud folder: a folder on this
// computer that syncs, like Google Drive (with the free Google Drive for
// desktop app), OneDrive, or Dropbox. The app itself never talks to these
// services; it only saves and opens files, and the sync app does the rest.
// Shown where files come and go: Getting started, Backup, the backup
// reminder, and Add scans.

import { h } from "./dom.js";

export const CLOUD_EXAMPLES = "Google Drive (with the free Google Drive for desktop app), OneDrive, or Dropbox";

// The full explanation (Getting started, Settings → Backup).
// (Where a heading already names it, leave out the "Recommended" lead.)
export const cloudFolderTip = ({ lead = true } = {}) =>
  h(
    "p",
    { class: "small cloud-tip" },
    lead ? [h("strong", {}, "Recommended: "), "a cloud folder. "] : null,
    `Keep backups and scanned student work in a folder that syncs, like ${CLOUD_EXAMPLES}. `,
    "They’re then safe even if this browser clears its data, and they open on your other computers. ",
    "Use an account your school approves for student information.",
  );
