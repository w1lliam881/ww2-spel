/** Names of the map build outputs in data/scenarios/<id>/map/ (kept free of heavy imports). */
export const TOPOLOGY_FILE = 'regions.topo.json';
export const REGIONS_FILE = 'regions.json';
export const REPORT_FILE = 'validation-report.json';
export const MAP_OUTPUT_FILES = [TOPOLOGY_FILE, REGIONS_FILE, REPORT_FILE] as const;
export type MapOutputFile = (typeof MAP_OUTPUT_FILES)[number];

/** The one TopoJSON object in regions.topo.json; feature ids are region ids. */
export const TOPOLOGY_OBJECT = 'regions';
