const groupOf = (path: string): string | undefined => /^\/group\/([^/?#]+)/.exec(path)?.[1];

/** Whether a notification leading to `url` is old news on this page: the page itself, or anything in the same group. */
export function isSeenAt(url: string, pathname: string): boolean {
  const group = groupOf(url);
  return group ? group === groupOf(pathname) : url.split(/[?#]/)[0] === pathname;
}
