import { emptyLabels } from '../../../packages/cad-import/src/label';

export async function api(path: string, init?: RequestInit): Promise<Response> {
  const r = await fetch(`/api/${path}`, init);
  if (!r.ok) throw new Error((await r.text()) || 'The labelling tool stopped. Start it again.');
  return r;
}

export const blank = (id: string) => emptyLabels(id, id.replace(/-/g, ' '));
