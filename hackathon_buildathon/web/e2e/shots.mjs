// Screenshots of the real running app (uses installed Microsoft Edge). Usage: node e2e/shots.mjs <shipmentId>
import { chromium } from "playwright-core";

const base = process.env.BASE || "http://127.0.0.1:3000";
const out = process.env.OUT || "../reports/screens";
const id = process.argv[2];
const browser = await chromium.launch({ channel: "msedge" });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
await page.goto(`${base}/login`);
await page.fill("input[name=email]", "demo.importer@example.com");
await page.fill("input[name=password]", "demo-password-123");
await Promise.all([page.waitForURL("**/overview"), page.click("button.primary")]);
for (const [name, path] of [["overview", "/overview"], ["rules", "/rules"], ...(id ? [["shipment", `/shipments/${id}`]] : [])]) {
  await page.goto(base + path);
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${out}/${name}.png`, fullPage: name === "shipment" });
}
await browser.close();
console.log("saved to", out);
