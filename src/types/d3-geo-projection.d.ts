// d3-geo-projection ships no types and has no @types package; only what the map uses is declared.
declare module 'd3-geo-projection' {
  import type { GeoProjection } from 'd3-geo';
  export function geoMiller(): GeoProjection;
}
