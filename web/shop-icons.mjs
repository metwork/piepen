// The icons of merchants and payment services in web/shops/. Piepen.html has no server to load
// them from, so scripts/build.mjs replaces this module with the icons of the example data.
export { shopFiles } from './shop-files.mjs'
export const shopIcon = (slug) => '/shops/' + slug + '.png'
