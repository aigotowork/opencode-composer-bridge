import { readFile, writeFile } from "node:fs/promises"

const read = (path) => readFile(new URL(path, import.meta.url), "utf8")
const [desktop, browser, demo, demoUI, contract] = await Promise.all([
  read("./desktop.cjs"), read("./browser.mjs"), read("./demo.html"), read("./demo-ui.mjs"), read("./contract.mjs"),
])
const bundle = desktop
  .replace("/* __CONTRACT__ */", () => contract.replaceAll("export ", ""))
  .replace('"__CONTRACT_SOURCE__"', () => JSON.stringify(contract))
  .replace('"__BROWSER_SOURCE__"', () => JSON.stringify(browser))
  .replace('"__DEMO_HTML__"', () => JSON.stringify(demo.replace("import { mountDemo } from './demo-ui.mjs';", demoUI.replaceAll("export ", ""))))
await writeFile(new URL("./plugin/gui-experimental.cjs", import.meta.url), bundle)
