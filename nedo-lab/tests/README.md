# Browser regression check

Start the repository's static server on port 8765. With Node and Chrome installed:

```sh
npm install --prefix /tmp/nedo-test-tools playwright
PLAYWRIGHT_MODULE=/tmp/nedo-test-tools/node_modules/playwright node nedo-lab/tests/smoke.cjs
```

`NEDO_URL` optionally overrides the demo URL. The test runs hardware WebGPU in headless Chrome, exercises real GPU simulation, pause/step, resolution changes, all three keyboard-driven deliveries, both benchmarks, a narrow viewport, and the no-WebGPU error screen. It writes screenshots and JSON into a newly created temporary directory. WebGPU hardware support is required; the fallback check intentionally hides the API in a separate page.

Timing and physics results can vary by device. This is an integration smoke check, not a deterministic solver correctness proof. A typical local run takes about a minute.
