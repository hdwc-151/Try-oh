# Try-oh plugins 0.1.1

Each package is built and versioned independently. Install only the capability your app needs.

| Package | Runtime | What it does |
| --- | --- | --- |
| `@hdwc-151/camera-exposure` | Browser or Node.js, JavaScript ESM | Classifies an RGBA sample as dark, bright or balanced. It does not access a camera or upload pixels. |
| `@hdwc-151/reference-image-encoder` | Node.js 24+, Sharp | Rotates, resizes and caches authorized reference images as WebP before a provider call. |
| `@hdwc-151/wardrobe-insights` | Browser or Node.js, JavaScript ESM | Summarizes already-loaded, account-scoped wardrobe, outfit and color rows. |

## Install

Run the command for the package you need from your project directory:

~~~sh
npm install https://raw.githubusercontent.com/hdwc-151/Try-oh/codex/sync-fitsy-allnew-20261226/releases/plugins/v0.1.1/hdwc-151-camera-exposure-0.1.1.tgz
npm install https://raw.githubusercontent.com/hdwc-151/Try-oh/codex/sync-fitsy-allnew-20261226/releases/plugins/v0.1.1/hdwc-151-reference-image-encoder-0.1.1.tgz
npm install https://raw.githubusercontent.com/hdwc-151/Try-oh/codex/sync-fitsy-allnew-20261226/releases/plugins/v0.1.1/hdwc-151-wardrobe-insights-0.1.1.tgz
~~~

Package APIs and build notes:

- [Camera exposure](https://github.com/hdwc-151/Try-oh/tree/codex/sync-fitsy-allnew-20261226/src/plugins/camera-exposure)
- [Reference image encoder](https://github.com/hdwc-151/Try-oh/tree/codex/sync-fitsy-allnew-20261226/server/plugins/reference-image-encoder)
- [Wardrobe insights](https://github.com/hdwc-151/Try-oh/tree/codex/sync-fitsy-allnew-20261226/mobile/src/plugins/wardrobe-insights)

## Verify downloads

Download the package files and `SHA256SUMS.txt` into one folder. On Windows, run `Get-FileHash *.tgz -Algorithm SHA256` in PowerShell and compare the values. On Linux, run:

~~~sh
sha256sum -c SHA256SUMS.txt
~~~

## Rebuild from the repository

From the Try-oh repository root, run `npm run test:plugins` to build and test each package, then `npm run pack:plugins` to create the tarballs and checksums in this release directory. The old 0.1.0 packages remain available for existing consumers.
