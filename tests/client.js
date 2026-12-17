import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { chromium } from "playwright-core";
export async function connect(port = "4173") {
  const client = new Client({ name: "phase-check", version: "1" });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: ["mcp.js"],
      env: { ...process.env, PHASE_PORT: port },
    }),
  );
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
    args: ["--no-sandbox"],
  });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 940 },
  });
  page.on("pageerror", console.error);
  await page.goto("http://127.0.0.1:" + port);
  const call = async (name, args = {}) => {
    const r = await client.callTool({ name, arguments: args });
    if (r.isError) throw Error(r.content[0].text);
    return JSON.parse(r.content[0].text);
  };
  return {
    page,
    client,
    browser,
    call,
    close: async () => {
      await browser.close();
      await client.close();
    },
  };
}
