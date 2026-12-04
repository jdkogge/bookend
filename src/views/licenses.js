// Licenses: Bookended's own (MIT) and the libraries it includes, whose
// licenses ask for their notices to travel with every copy of the app.
// The texts come straight from the license files, so they stay exact.

import bookendLicense from "../../LICENSE?raw";
import pdfjsLicense from "../../node_modules/pdfjs-dist/LICENSE?raw";
import idbLicense from "../../node_modules/idb/LICENSE?raw";
import { h } from "../ui/dom.js";

const LICENSES = [
  { name: "Bookended", what: "this app", license: "MIT License", text: bookendLicense },
  { name: "pdf.js", what: "shows PDFs (Mozilla, mozilla.github.io/pdf.js)", license: "Apache License 2.0", text: pdfjsLicense },
  { name: "idb", what: "saves data in the browser (Jake Archibald, github.com/jakearchibald/idb)", license: "ISC License", text: idbLicense },
];

export const COPYRIGHT = "© 2026 Jesse Kogge";

export const licensesPage = {
  path: "licenses",
  title: "Licenses",
  actions: [],
  render: () => ({
    main: h(
      "div",
      { class: "licenses-page" },
      h("h1", {}, "Licenses"),
      h("p", {}, "Bookended is free and open source. It includes two open-source libraries. Here are the licenses for all three."),
      LICENSES.map((l) =>
        h(
          "section",
          { class: "license", "aria-label": l.name },
          h("h2", { class: "label" }, `${l.name} · ${l.license}`),
          h("p", { class: "muted small" }, l.what),
          h("pre", { class: "license-text" }, l.text.trim()),
        ),
      ),
      h("p", {}, h("a", { href: "#/about" }, "Back to About")),
    ),
  }),
};
