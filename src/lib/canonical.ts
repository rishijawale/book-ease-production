export const SITE_ORIGIN = "https://bookease.live";

export function canonical(path: `/${string}`) {
  return [{ rel: "canonical", href: SITE_ORIGIN + path }];
}
