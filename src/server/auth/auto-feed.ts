import { createHash, timingSafeEqual } from "node:crypto";
export function authorizedFeed(headers: Headers) {
  const expected = process.env.AUTO_FEED_TOKEN_SHA256;
  const token = /^Bearer ([\w-]{43,128})$/.exec(headers.get("authorization") ?? "")?.[1];
  const timestamp = Number(headers.get("x-feed-time"));
  return !!(
    expected &&
    /^[a-f0-9]{64}$/i.test(expected) &&
    token &&
    Math.abs(Date.now() - timestamp) <= 300000 &&
    timingSafeEqual(createHash("sha256").update(token).digest(), Buffer.from(expected, "hex"))
  );
}
let start = 0,
  count = 0;
export function limited() {
  if (Date.now() - start >= 60000) {
    start = Date.now();
    count = 0;
  }
  return ++count > 10;
}
