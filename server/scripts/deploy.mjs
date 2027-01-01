// npm run deploy: tests, then puts a new version online, checks it live, and goes back to the old one if it is broken.
// Students stay connected: their sign-ins are in the database, which a deploy does not touch.
import { spawnSync } from "node:child_process";
import { ADDRESSES, check } from "./smoke.mjs";

process.chdir(new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
const env = { ...process.env, WRANGLER_SEND_METRICS: "false", WRANGLER_HIDE_BANNER: "true" };
const stop = (message) => { console.error(`\n${message}`); process.exit(1); };
function run(title, command, args, { quiet } = {}) {
  console.log(`> ${title}`);
  const done = spawnSync(command, args, { env, encoding: "utf8", stdio: quiet ? "pipe" : "inherit" });
  if (done.status !== 0) stop(`${title}: failed. ${quiet ? `\n${done.stdout}\n${done.stderr}` : ""}`);
  return done.stdout;
}
const wrangler = (title, args, options) => run(title, process.execPath, ["node_modules/wrangler/bin/wrangler.js", ...args], options);

run("Types", process.execPath, ["node_modules/typescript/bin/tsc", "--noEmit"]);
wrangler("Local database", ["d1", "migrations", "apply", "DB", "--local"], { quiet: true });
run("Tests", process.execPath, ["--test", "--test-timeout=40000", "test/e2e.test.mjs"], { quiet: true });

const live = JSON.parse(wrangler("Version online now", ["deployments", "status", "--json"], { quiet: true })).versions[0].version_id;
// Migrations only add things, so the old version keeps working with the new database, also after going back.
wrangler("Live database", ["d1", "migrations", "apply", "DB", "--remote"], { quiet: true });
const version = wrangler("New version", ["deploy"], { quiet: true }).match(/Current Version ID: ([\w-]+)/)?.[1];

console.log("> Live check");
const [relay, worker] = ADDRESSES;
let wrong = version ? await check([worker], { version, tries: 8, pause: 5000 }) : ["the new version has no id"];
if (wrong.length) {
  wrangler("Going back to the old version", ["rollback", live, "--yes", "--message", "The live check failed"], { quiet: true });
  stop(`The new version did not work, so the old one is online again:\n${wrong.join("\n")}`);
}
run("Website and relay", process.execPath, ["relay/build.mjs"], { quiet: true });
wrangler("Website and relay, online", ["pages", "deploy", "--cwd", "relay", "--branch", "main", "--commit-dirty=true"], { quiet: true });
wrong = await check([relay], { version, tries: 8, pause: 5000 });
if (wrong.length) stop(`The server works, but not through the main address. In the Cloudflare dashboard, open the Pages project estin-mcp and roll back:\n${wrong.join("\n")}`);
console.log(`\nOnline and working: ${version}\nTo go back: npx wrangler rollback ${live}`);
