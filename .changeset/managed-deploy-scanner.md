---
"@geekmidas/cli": patch
---

Scaffold thin callers for the Toolbox CI and deploy workflows. Toolbox detects the project's package manager, gates CI on lint, build, typecheck and tests, and plans and deploys stages from the same commit. Deploy uses Blacksmith's persistent builder on Blacksmith runners and GitHub Actions BuildKit caching on other runners. Toolbox provisions Trivy automatically on Linux and macOS, with independent opt-outs for caching and image scanning in the deployment workflow.
