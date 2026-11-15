import 'fake-indexeddb/auto';
import { it, expect } from 'vitest';
import { createDraftRepository } from '../../src/features/editor/persist/draftRepository';
import { richDoc } from '../fixtures/documents';
it('orders writes, isolates tabs/accounts and acknowledges only the sent revision', async () => {
 const r = createDraftRepository(`test-${crypto.randomUUID()}`);
 const d = {userId:'a',mapId:'m',tabId:'t',revision:1,baseVersion:1,doc:richDoc(),updatedAt:1};
 await Promise.all([r.put(d),r.put({...d,revision:2}),r.put({...d,tabId:'other'}),r.put({...d,userId:'b'})]);
 await r.acknowledge(d,1,2);
 expect((await r.list('a','m')).find(x=>x.tabId==='t')).toMatchObject({revision:2,baseVersion:2});
 await r.acknowledge(d,2,3); expect((await r.list('a','m')).length).toBe(1);
 await r.clearUser('a'); expect(await r.list('a','m')).toEqual([]); expect((await r.list('b','m')).length).toBe(1);
});
