import { Hono } from 'hono';
import { z } from 'zod';
import type { AppContext } from '../env';
import { requireUser } from '../middleware/auth';
import { ApiError, parseBody } from './http';
import { all, first } from './db';
import { newId } from './ids';
import type { Tag } from '../../shared/workspace';
import type { MapRow } from './maps';

export function normalizeOrganizationName(value: string) {
 const name = value.normalize('NFKC').trim();
 if ([...name].length < 1 || [...name].length > 60)
  throw new ApiError(400, 'INVALID_NAME', 'Use a name between 1 and 60 characters');
 return { name, normalizedName: name.toLowerCase() };
}
export function organizationRoutes(kind: 'folders' | 'tags') {
 const routes = new Hono<AppContext>();
 const singular = kind === 'folders' ? 'folder' : 'tag';
 routes.use('*', requireUser);
 routes.get('/', async c => c.json({ [kind]: await all(c.env.DB,
  `SELECT id,name FROM ${kind} WHERE owner_id=? ORDER BY normalized_name,id`, c.get('user').id) }));
 async function write(c: import('hono').Context<AppContext>, id?: string) {
  const data = await parseBody(c, z.strictObject({ name: z.string() }));
  const { name, normalizedName } = normalizeOrganizationName(data.name);
  const owner = c.get('user').id;
  if(id && !await first(c.env.DB, `SELECT id FROM ${kind} WHERE id=? AND owner_id=?`, id, owner))
   throw new ApiError(404, 'METADATA_NOT_FOUND', 'Folder or tag not found');
  const target = id ?? newId(singular);
  try {
   if(id) await c.env.DB.prepare(`UPDATE ${kind} SET name=?,normalized_name=? WHERE id=? AND owner_id=?`).bind(name,normalizedName,id,owner).run();
   else await c.env.DB.prepare(`INSERT INTO ${kind}(id,owner_id,name,normalized_name,created_at) VALUES(?,?,?,?,?)`).bind(target,owner,name,normalizedName,Date.now()).run();
  } catch(error) {
   if(String(error).includes('UNIQUE constraint failed')) throw new ApiError(409, 'DUPLICATE_NAME', 'This name is already in use');
   throw error;
  }
  return c.json({ [singular]: {id: target,name} }, id ? 200 : 201);
 }
 routes.post('/', c => write(c));
 routes.patch('/:id', c => write(c,c.req.param('id')));
 routes.delete('/:id', async c => {
  const result = await c.env.DB.prepare(`DELETE FROM ${kind} WHERE id=? AND owner_id=?`).bind(c.req.param('id'),c.get('user').id).run();
  if(!result.meta.changes) throw new ApiError(404,'METADATA_NOT_FOUND','Folder or tag not found');
  return c.body(null,204);
 });
 return routes;
}
// One metadata query for the complete page, with owner checks on both sides of the junction.
export async function withMapTags<T extends MapRow>(db: D1Database, ownerId: string, rows: T[]): Promise<(T & { tags: Tag[] })[]> {
 if(!rows.length) return [];
 const tags = await all<Tag & {map_id: string}>(db,
  `SELECT mt.map_id,t.id,t.name FROM map_tags mt JOIN tags t ON t.id=mt.tag_id JOIN maps m ON m.id=mt.map_id
   WHERE m.owner_id=? AND t.owner_id=? AND mt.map_id IN (${rows.map(()=>'?').join(',')}) ORDER BY t.normalized_name,t.id`,
  ownerId,ownerId,...rows.map(r=>r.id));
 return rows.map(row=>({...row,tags: tags.filter(t=>t.map_id===row.id).map(({id,name})=>({id,name}))}));
}
