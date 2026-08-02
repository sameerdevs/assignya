import { Helmet } from "react-helmet-async";

// Per-page title/description/canonical override, layered on top of
// index.html's site-wide defaults (og:image, JSON-LD, etc. stay as-is —
// only the few tags that should genuinely differ per page are overridden
// here). `noindex` is for pages that are only ever useful signed in
// (dashboard, generate, account, ...) — robots.txt already disallows
// crawling these outright; this is a second layer for anyone who reaches
// one via a followed link despite that.
export default function Seo({ title, description, path = "", noindex = false }) {
  const url = `https://www.assignya.com${path}`;
  return (
    <Helmet>
      {title && <title>{title}</title>}
      {description && <meta name="description" content={description} />}
      <link rel="canonical" href={url} />
      {title && <meta property="og:title" content={title} />}
      {description && <meta property="og:description" content={description} />}
      <meta property="og:url" content={url} />
      {noindex && <meta name="robots" content="noindex, nofollow" />}
    </Helmet>
  );
}
