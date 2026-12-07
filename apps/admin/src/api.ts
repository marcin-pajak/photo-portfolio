/** Typed client for the local content API (server/app.ts). */
import type {Gallery, Localized, Photo, Site, Taxonomy} from '@portfolio/content';

export interface Issue {
  path: string;
  message: string;
}

export class ApiError extends Error {
  constructor(message: string, public status: number, public issues: Issue[]) {
    super(message);
  }
}

/** Field path → message, ready for an input's `status` prop. */
export type FieldErrors = Record<string, string>;
export const toFieldErrors = (err: unknown): FieldErrors =>
  err instanceof ApiError ? Object.fromEntries(err.issues.map((i) => [i.path, i.message])) : {};
export const errorMessage = (err: unknown): string => (err instanceof Error ? err.message : 'Something went wrong.');

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const isForm = body instanceof FormData;
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers: body !== undefined && !isForm ? {'content-type': 'application/json'} : undefined,
      body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
    });
  } catch {
    throw new ApiError('The back panel server is not reachable. Is `pnpm admin` still running?', 0, []);
  }
  const data = (await res.json().catch(() => null)) as {message?: string; issues?: Issue[]} | null;
  if (!res.ok) throw new ApiError(data?.message ?? `Request failed (${res.status})`, res.status, data?.issues ?? []);
  return data as T;
}

const fileForm = (file: File) => {
  const form = new FormData();
  form.append('file', file);
  return form;
};

export interface UploadDefaults {
  types?: string[];
  country?: string;
  tags?: string[];
}

export interface FacetUsage {
  id: string;
  count: number;
  label: Localized;
}
export interface Facets {
  types: FacetUsage[];
  countries: FacetUsage[];
  tags: FacetUsage[];
  years: {year: number; count: number}[];
  regions: {region: string; count: number}[];
}

export const api = {
  photos: () => request<Photo[]>('GET', '/api/photos'),
  photo: (id: string) => request<Photo>('GET', `/api/photos/${id}`),
  /** `into` names a gallery: the photo is then numbered after it and added to it. `defaults` are details shared by a whole upload. */
  uploadPhoto: (file: File, opts: {gallery?: string; defaults?: UploadDefaults} = {}) => {
    const form = fileForm(file);
    if (opts.gallery) form.append('gallery', opts.gallery);
    if (opts.defaults && Object.keys(opts.defaults).length > 0) form.append('defaults', JSON.stringify(opts.defaults));
    return request<Photo>('POST', '/api/photos', form);
  },
  savePhoto: (photo: Photo) => request<Photo>('PUT', `/api/photos/${photo.id}`, photo),
  /** Changes a photo's address to match its title, or to `address`. Returns the photo under its new id. */
  changeAddress: (id: string, address?: string) => request<Photo>('POST', `/api/photos/${id}/address`, address ? {address} : {}),
  setFavorite: (id: string, favorite: boolean) => request<Photo>('POST', `/api/photos/${id}/favorite`, {favorite}),
  replaceImage: (id: string, file: File) => request<Photo>('POST', `/api/photos/${id}/image`, fileForm(file)),
  deletePhoto: (id: string) => request<{ok: true}>('DELETE', `/api/photos/${id}`),

  galleries: () => request<Gallery[]>('GET', '/api/galleries'),
  gallery: (slug: string) => request<Gallery>('GET', `/api/galleries/${slug}`),
  createGallery: (g: unknown) => request<Gallery>('POST', '/api/galleries', g),
  saveGallery: (slug: string, g: unknown) => request<Gallery>('PUT', `/api/galleries/${slug}`, g),
  /** Publishes the gallery and every hidden photo in it. */
  publishGallery: (slug: string, opts: {photosOnly?: boolean} = {}) => request<{gallery: Gallery; published: string[]}>('POST', `/api/galleries/${slug}/publish`, opts),
  deleteGallery: (slug: string) => request<{ok: true}>('DELETE', `/api/galleries/${slug}`),

  taxonomy: () => request<Taxonomy>('GET', '/api/taxonomy'),
  saveTaxonomy: (t: Taxonomy) => request<Taxonomy>('PUT', '/api/taxonomy', t),
  facets: () => request<Facets>('GET', '/api/facets'),
  site: () => request<Site>('GET', '/api/site'),
  saveSite: (s: Site) => request<Site>('PUT', '/api/site', s),
};
