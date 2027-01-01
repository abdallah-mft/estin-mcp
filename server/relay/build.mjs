// Puts the website and the relay together in dist/. The website's files are served by Pages itself,
// so they do not use the daily requests of the free plan. Every other path goes through the relay.
import { copyFileSync, cpSync, readdirSync, rmSync, writeFileSync } from "node:fs";

process.chdir(import.meta.dirname);
rmSync("dist", { recursive: true, force: true });
cpSync("../public", "dist", { recursive: true });
copyFileSync("_worker.js", "dist/_worker.js");
const files = readdirSync("../public", { withFileTypes: true }).filter((entry) => entry.name !== "_headers");
const exclude = ["/", ...files.map((entry) => `/${entry.name}${entry.isDirectory() ? "/*" : ""}`)];
writeFileSync("dist/_routes.json", JSON.stringify({ version: 1, include: ["/*"], exclude }, null, 2));
