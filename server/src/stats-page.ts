import type { Env } from "./env";
import { escape, message, page } from "./pages";
import { DAILY, type Stats, stats } from "./stats";

// Written by hand: toLocaleString costs several ms of processor time here, and the free plan allows 10.
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const number = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, ",");
const plural = (n: number, word: string) => `${number(n)} ${word}${n === 1 ? "" : "s"}`;
const label = (name: string) => name.replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase());
const date = (day: string) => `${Number(day.slice(8))} ${MONTHS[Number(day.slice(5, 7)) - 1]}`;
const TOOLS: Record<string, string> = { search_documents: "Search", get_document: "Read a document", list_documents: "List documents" };

const STYLE = `
main{width:min(64rem,100%);background:none;border:0;padding:clamp(.5rem,3vw,2rem) 0}h2{font-size:1.5rem;line-height:1.1;font-weight:900;margin:0 0 .9rem}h1+p{max-width:38rem;margin-inline:auto}
section,.tiles{margin-top:1rem}section,.tile{background:var(--coat);border-radius:5px 14px 5px 14px;padding:1.3rem 1.4rem 1.4rem;min-width:0}
.state h2{display:flex;align-items:center;justify-content:center;gap:.7rem;font-size:1.9rem}.state ul{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;justify-content:center;gap:1rem}.state li{flex:0 1 10.5rem}.state li b{display:flex;align-items:center;justify-content:center;gap:.45rem;font-weight:800}.state li{line-height:1.15}
.sign{flex:none;width:1.25rem;height:1.25rem;fill:none;stroke:var(--blue);stroke-width:4;stroke-linecap:round;stroke-linejoin:round}.state h2 .sign{width:1.9rem;height:1.9rem}.sign.bad{stroke:var(--warm)}
.tiles,.pair{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:1rem}.pair{grid-template-columns:1fr 1fr}.tile{line-height:1.1}.tile b{display:block;font-size:3rem;line-height:1;font-weight:900;margin:.15rem 0 .35rem}.tile small,.note{font-size:1.1rem;color:var(--silver)}.note{margin:.9rem 0 0}
.chart{display:flex;align-items:flex-end;gap:2px;height:9rem;border-bottom:1px solid var(--line);margin-top:1.8rem;position:relative}.chart div{position:relative;flex:1;height:100%;display:flex;align-items:flex-end;justify-content:center}.chart i{display:block;width:100%;max-width:24px;background:var(--blue);border-radius:3px 3px 0 0;min-height:2px}.chart i.none{visibility:hidden}.chart div:hover i{background:var(--brick)}
.chart em{position:absolute;bottom:100%;margin-bottom:.15rem;font-style:normal;font-weight:800;font-size:1.05rem;line-height:1;white-space:nowrap}.chart div:hover::after{content:attr(data-tip);position:absolute;z-index:2;bottom:calc(100% + .2rem);left:50%;transform:translateX(-50%);padding:.25rem .6rem .35rem;background:var(--text);color:var(--night);border-radius:3px 8px 3px 8px;font-size:1.05rem;line-height:1.1;white-space:nowrap}.chart div:first-child:hover::after,.chart .l:hover::after{left:0;transform:none}.chart div:last-child:hover::after,.chart .r:hover::after{left:auto;right:0;transform:none}
.ticks{display:flex;justify-content:space-between;font-size:1.05rem;color:var(--silver);margin-top:.25rem}
.rows{display:grid;gap:.65rem;margin:0;padding:0;list-style:none;text-align:left}.rows li{display:grid;grid-template-columns:1fr auto;gap:.1rem 1rem;line-height:1.15}.rows b{font-weight:800}.rows i{grid-column:1/-1;height:9px;min-width:3px;background:var(--blue);border-radius:0 4px 4px 0}
.meter{display:flex;gap:2px;grid-column:1/-1;height:12px;background:color-mix(in srgb,var(--blue) 18%,transparent);border-radius:4px;overflow:hidden}.meter i{min-width:0;height:100%;border-radius:0}.meter i+i{background:var(--silver)}
.key{display:flex;flex-wrap:wrap;justify-content:center;gap:1.4rem;font-size:1.1rem;margin:0 0 .8rem}.key span{white-space:nowrap}.key span::before{content:"";display:inline-block;width:.8rem;height:.8rem;margin-right:.45rem;background:var(--blue);border-radius:2px}.key span+span::before{background:var(--silver)}
details{margin-top:1rem}summary{cursor:pointer;font-weight:800}table{width:100%;border-collapse:collapse;margin-top:.8rem;font-variant-numeric:tabular-nums}th,td{padding:.3rem .5rem;border-top:1px solid var(--line);font-weight:600}
@media(min-width:761px){.state ul:has(li:nth-child(6)) li{flex-basis:30%}}
@media(max-width:760px){.tiles{grid-template-columns:1fr 1fr}.pair{grid-template-columns:minmax(0,1fr);gap:0}.chart{gap:1px}}`;

const sign = (good: boolean) =>
  good
    ? '<svg class="sign" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 13 9.500 19.500 21 5"/></svg>'
    : '<svg class="sign bad" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3V14M12 20.500V20.600"/></svg>';

/** Columns from left to right. Only the highest one wears its number: the others show it under the mouse, and in the table. */
function columns(items: { n: number; tip: string }[], ticks: string[]) {
  const max = Math.max(1, ...items.map((item) => item.n));
  const best = items.findIndex((item) => item.n === max);
  const bars = items.map(({ n, tip }, i) => {
    const side = i < items.length / 4 ? ' class="l"' : i > (items.length * 3) / 4 ? ' class="r"' : "";
    return `<div${side} data-tip="${escape(tip)}"><i${n ? "" : ' class="none"'} style="height:${((100 * n) / max).toFixed(1)}%">${i === best && n ? `<em style="bottom:100%;left:50%;transform:translateX(-50%)">${number(n)}</em>` : ""}</i></div>`;
  });
  return `<div class="chart" aria-hidden="true">${bars.join("")}</div><div class="ticks" aria-hidden="true">${ticks.map((tick) => `<span>${tick}</span>`).join("")}</div>`;
}

function rows(items: { name: string; n: number }[]) {
  if (!items.length) return "<p>Nothing yet.</p>";
  const max = Math.max(...items.map((item) => item.n));
  return `<ul class="rows">${items.map(({ name, n }) => `<li><span>${escape(name)}</span><b>${number(n)}</b><i style="width:${((100 * n) / max).toFixed(1)}%"></i></li>`).join("")}</ul>`;
}

const tile = (name: string, value: string, detail: string) => `<div class="tile">${name}<b>${value}</b><small>${detail}</small></div>`;

function meter(name: string, [ours, others]: [number, number], limit: number) {
  const width = (n: number) => `${Math.min(100, (100 * n) / limit).toFixed(2)}%`;
  return `<li><span>${name}</span><span><b>${number(ours + others)}</b> of ${number(limit)}</span><div class="meter"><i style="width:${width(ours)}"></i><i style="width:${width(others)}"></i></div></li>`;
}

function checks(s: Stats, ms: number, env: Env): [string, boolean, string][] {
  const hours = s.cleanup === null ? 0 : (Date.now() / 1000 - s.cleanup) / 3600;
  const list: [string, boolean, string][] = [
    ["Database", ms < 1500, `Answered in ${number(ms)} ms`],
    ["Courses", s.library.documents > 0 && s.library.found > 0, s.library.found ? `${number(s.library.documents)} documents, search works` : "Search finds nothing"],
    ["Sign-in", Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET), env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET ? "Google is set up" : "Google is not set up"],
    ["Errors", s.failures === 0, s.failures ? `${plural(s.failures, "failed answer")} in 24 hours` : "None in 24 hours"],
    ["Nightly cleanup", hours < 26, s.cleanup === null ? "Runs tonight" : hours < 1 ? "Ran within the hour" : `Ran ${plural(Math.floor(hours), "hour")} ago`],
  ];
  if (s.plan) {
    const used = Math.max((s.plan.requests[0] + s.plan.requests[1]) / 1e5, (s.plan.reads[0] + s.plan.reads[1]) / 5e6, (s.plan.writes[0] + s.plan.writes[1]) / 1e5);
    list.push(["Free plan", used < 0.7, `${used < 0.01 ? "Under 1" : Math.round(used * 100)}% used today`]);
  }
  return list;
}

export async function statsPage(env: Env) {
  const headers = new Headers({ "X-Robots-Tag": "noindex, nofollow" });
  let found: Awaited<ReturnType<typeof stats>>;
  try {
    found = await stats(env);
  } catch (error) {
    console.error("diagnostics failed:", error);
    return message("The database does not answer", "Students cannot use the server right now. Try again in a minute, then look at the Cloudflare dashboard.", 503, headers);
  }
  const { stats: s, ms } = found;
  const state = checks(s, ms, env);
  const good = state.every(([, ok]) => ok);
  const time = new Date(s.at + 3600_000).toISOString().slice(11, 16);
  const searches = Object.values(s.results).reduce((sum, n) => sum + n, 0);
  const month = s.days.reduce((sum, day) => sum + day.n, 0);
  const days = [date(s.days[0].day), date(s.days[15].day), "Today"];
  const body = `<h1>Diagnostics</h1>
<p>Updated at ${time}, Algeria time, every five minutes. It only counts: no names, no addresses and no questions.</p>
<section class="state"><h2>${sign(good)}${good ? "Everything works" : "Something needs attention"}</h2><ul>${state.map(([name, ok, text]) => `<li><b>${sign(ok)}${name}</b>${text}</li>`).join("")}</ul></section>
<div class="tiles">${tile("Students today", number(s.days[29].students), `${number(s.connected)} connected in total`)}${tile("Requests today", number(s.today.n), `${number(month)} in 30 days`)}${tile("Average answer", s.today.n ? `${number(s.today.ms / s.today.n)} ms` : "-", s.today.n ? `slowest today: ${number(s.today.slowest)} ms` : "no request yet today")}${tile("Found nothing", searches ? `${number((100 * (s.results.empty ?? 0)) / searches)}%` : "-", `of ${plural(searches, "search").replace("searchs", "searches")} in 30 days`)}</div>
<section><h2>Requests a day</h2>${columns(s.days.map((d) => ({ n: d.n, tip: `${date(d.day)}: ${plural(d.n, "request")}` })), days)}
<p class="note">A request is one search, list or read by an AI. One question often needs two or three. Each student can make ${DAILY} a day, and the busiest one made ${number(s.most ?? 0)} today.${s.since ? ` Counting started on ${date(s.since)}.` : ""}</p></section>
<div class="pair"><section><h2>Students a day</h2>${columns(s.days.map((d) => ({ n: d.students, tip: `${date(d.day)}: ${plural(d.students, "student")}` })), days)}</section>
<section><h2>When they study</h2>${columns(s.byHour.map((n, hour) => ({ n, tip: `${hour}:00 to ${hour + 1}:00: ${plural(n, "request")}` })), ["0:00", "6:00", "12:00", "18:00", "24:00"])}</section></div>
<div class="pair"><section><h2>Apps</h2>${rows(s.apps)}</section><section><h2>Modules</h2>${rows(s.subjects.map(({ name, n }) => ({ name: label(name), n })))}</section></div>
<div class="pair"><section><h2>Most opened documents</h2>${rows(s.documents)}</section><section><h2>What the AI does</h2>${rows(s.tools.map(({ name, n }) => ({ name: TOOLS[name] ?? name, n })))}
<h2 style="margin-top:1.6rem">Last 30 days</h2><ul class="rows"><li><span>Sign-ins</span><b>${number(s.signIns.ok ?? 0)}</b></li><li><span>Refused, not an @estin.dz account</span><b>${number(s.signIns.refused ?? 0)}</b></li><li><span>Calls stopped by the daily limit</span><b>${number(s.limited ?? 0)}</b></li><li><span>Feedback messages</span><b>${number(s.feedback)}</b></li></ul></section></div>
${s.plan ? `<section><h2>Free plan today</h2><p class="key"><span>This server</span><span>Other websites of the account</span></p><ul class="rows">${meter("Requests", s.plan.requests, 1e5)}${meter("Database rows read", s.plan.reads, 5e6)}${meter("Database rows written", s.plan.writes, 1e5)}</ul>
<p class="note">Resets at 1:00. Processor time: 99 in 100 requests need less than ${s.plan.cpu.toFixed(1)} ms, and the plan allows 10. Server errors today: ${number(s.plan.errors)}.</p></section>` : ""}
<details><summary>The days as a table</summary><table><thead><tr><th>Day</th><th>Requests</th><th>Students</th></tr></thead><tbody>${[...s.days].reverse().map((d) => `<tr><td>${date(d.day)}</td><td>${number(d.n)}</td><td>${number(d.students)}</td></tr>`).join("")}</tbody></table></details>`;
  return page("Diagnostics", body, { headers, style: STYLE, head: '<meta http-equiv="refresh" content="300">' });
}
