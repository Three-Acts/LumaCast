/**
 * Where this website puts the pages of each collection. Client sites can change
 * them alongside getStaticPaths, without changing Source or the platform API.
 */
export const detailRoutes: ReadonlyMap<string, string> = new Map([
  ["custom-guides", "/docs/"],
  ["articles", "/blog/"],
  ["authors", "/authors/"],
  ["article-categories", "/blog/category/"],
  ["products", "/shop/"],
  ["product-categories", "/shop/category/"]
]);
