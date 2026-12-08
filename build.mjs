import { readFile, writeFile } from "node:fs/promises"

const read = (path) => readFile(new URL(path, import.meta.url), "utf8")
const [desktop, browser, demo, demoUI] = await Promise.all([
  read("./desktop.cjs"), read("./browser.mjs"), read("./demo.html"), read("./demo-ui.mjs"),
])
const bundle = desktop
  .replace('"__BROWSER_SOURCE__"', () => JSON.stringify(browser))
  .replace('"__DEMO_HTML__"', () => JSON.stringify(demo.replace("import { mountDemo } from './demo-ui.mjs';", demoUI.replaceAll("export ", ""))))
await writeFile(new URL("./plugin/gui-experimental.cjs", import.meta.url), bundle)
