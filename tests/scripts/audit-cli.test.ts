import {it,expect} from 'vitest';
import {spawnSync} from 'node:child_process';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Miniflare} from 'miniflare';
it('runs read-only by default on real local persisted D1/R2; requires explicit repair',async()=>{
 const state=await mkdtemp(join(tmpdir(),'phase7-audit-'));
 try{
 const mf=new Miniflare({modules:true,script:'export default {fetch(){return new Response()}}',compatibilityDate:'2026-08-01',d1Databases:{DB:'audit'},r2Buckets:{BUCKET:'assets'},d1Persist:join(state,'d1'),r2Persist:join(state,'r2')});
 const db=await mf.getD1Database('DB');const migration=await readFile('migrations/0001_init.sql','utf8');for(const sql of migration.split(';').map(s=>s.trim()).filter(Boolean))await db.prepare(sql).run();
 await db.prepare('INSERT INTO users VALUES (?,?,?,?,?,?,?)').bind('owner','o@example.com','Owner','h','s',1,1).run();
 await db.prepare('INSERT INTO maps (id,owner_id,title,doc,created_at,updated_at) VALUES (?,?,?,?,?,?)').bind('legacy','owner','Secret title','{"secret":"Never print this"}',1,1).run();await mf.dispose();
 const args=['scripts/audit-documents.ts','--state',state,'--database','audit','--bucket','assets','--owner','owner'];
 const result=spawnSync('bun',args,{encoding:'utf8'});expect(result.status,result.stderr).toBe(0);const report=JSON.parse(result.stdout);expect(report[0].id).toBe('legacy');expect(report[0].issues.length).toBeGreaterThan(0);expect(result.stdout).not.toContain('Never print this');expect(result.stdout).not.toContain('Secret title');
 const unsafe=spawnSync('bun',[...args,'--repair'],{encoding:'utf8'});expect(unsafe.status).toBe(1);
 }finally{await rm(state,{recursive:true,force:true});}
},30000);
