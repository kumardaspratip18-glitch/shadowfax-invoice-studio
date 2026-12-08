# Shadowfax Invoice Studio

A client-side invoice generator built with HTML, CSS and JavaScript. No backend, installation or build step is required.

## Run locally

Serve this folder with a static server, then open its local URL. For example:

```sh
python -m http.server 8080
```

Open http://localhost:8080/ in a modern browser.

## Create an invoice

1. Add a reusable company profile.
2. Select the invoice date and click **Start new**. For example, the first number for 8 December is `SF/08/12/00001`.
3. Add customer details, quantities, unit costs and an optional note.
4. Review the invoice and download the A4 PDF.

The app stores profiles, invoices and numbering in the current browser. It does not sync across browsers, devices or site URLs. Export regular backups. Restore a backup before switching copies to continue the numbering series. Use only one copy to issue invoices so numbers are not duplicated.

Customer records, company details entered in the app, invoices, backups and credentials are not part of this repository. The Shadowfax mark is included as a branding asset; no ownership of the mark is claimed.
