/** Data the shelf room receives from the page, built at compile time from the content files. */
export interface ShelfRelease {
  version: string;
  date: string;
  platform: string;
  notes?: string;
  href: string | null;
}

export interface ShelfProject {
  id: string;
  title: string;
  category: string;
  categoryName: string;
  summary: string;
  body: string;
  stack: string[];
  url: string | null;
  spine: string;
  ink: string;
  /** Spine width and height in meters */
  t: number;
  h: number;
  releases: ShelfRelease[];
  shots: { src: string; caption?: string }[];
  log: { date: string; title: string }[];
}

export interface ShelfData {
  categories: { id: string; name: string }[];
  projects: ShelfProject[];
}
