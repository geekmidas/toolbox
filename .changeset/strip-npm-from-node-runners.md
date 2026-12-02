---
'@geekmidas/cli': patch
---

Remove bundled npm and npx from generated final images that start directly with Node. Build stages still use the project’s package manager, and generic SSR images keep npm for their start script.
