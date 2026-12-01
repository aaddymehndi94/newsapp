// After a deploy: tell IndexNow search engines (Bing, Yandex, Seznam, Naver) about the new
// edition's pages. Never fails the run: a ping that doesn't go through only means a slower crawl.
//   node site/indexnow.ts [--data data/editions]

import { loadEditions } from "./build.ts";
import { INDEXNOW_KEY, indexNowUrls } from "./feed.ts";
import { SITE_ORIGIN } from "./templates/layout.ts";

const dataDir = process.argv.includes("--data") ? process.argv[process.argv.indexOf("--data") + 1] : "data/editions";
try {
  const editions = await loadEditions(dataDir, () => {});
  const urlList = indexNowUrls(editions);
  const host = new URL(SITE_ORIGIN).host;
  const res = await fetch("https://api.indexnow.org/indexnow", {
    method: "POST",
    headers: { "content-type": "application/json; charset=utf-8" },
    body: JSON.stringify({ host, key: INDEXNOW_KEY, keyLocation: `${SITE_ORIGIN}/${INDEXNOW_KEY}.txt`, urlList }),
    signal: AbortSignal.timeout(20_000),
  });
  console.log(`IndexNow: ${urlList.length} addresses, HTTP ${res.status}`);
} catch (e) {
  console.log(`IndexNow ping skipped: ${(e as Error).message}`);
}
