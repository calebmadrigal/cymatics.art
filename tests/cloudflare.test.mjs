import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import worker from '../cloudflare/worker.mjs';

const origin = 'https://cymatics.test';
const path = '/?config=' + encodeURIComponent(JSON.stringify({ app:'Cymatics.art', version:2, mode:'particles', continuous:{}, particles:{} }));

function fixture(t, seed = () => {}) {
    const sqlite = new DatabaseSync(':memory:');
    t.after(() => sqlite.close());
    const migrate = name => sqlite.exec(readFileSync(new URL(`../cloudflare/migrations/${name}.sql`, import.meta.url), 'utf8'));
    migrate('0001_short_links');
    seed(sqlite);
    migrate('0002_short_link_metadata');

    const statement = (sql, values = []) => ({
        bind: (...args) => statement(sql, args),
        all: () => ({ results: sqlite.prepare(sql).all(...values) }),
        first: () => sqlite.prepare(sql).get(...values),
    });
    const cymatics_db = {
        prepare: statement,
        batch(statements) {
            sqlite.exec('BEGIN');
            try {
                const results = statements.map(item => item.all());
                sqlite.exec('COMMIT');
                return results;
            } catch (error) {
                sqlite.exec('ROLLBACK');
                throw error;
            }
        },
    };
    const request = (pathname, options) => worker.fetch(new Request(origin + pathname, options), { cymatics_db });
    const create = headers => request('/api/links', {
        method: 'POST',
        headers: { Origin: origin, 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ path }),
    });
    return { sqlite, request, create };
}

test('short links privately record creation metadata once', async t => {
    const { sqlite, request, create } = fixture(t);
    const first = await create({ 'CF-Connecting-IP': '2001:db8::1' });
    assert.equal(first.status, 201);
    const body = await first.json();
    assert.deepEqual(Object.keys(body), ['url']);
    const { url } = body;
    assert.match(url, /^\/s\/[0-9a-f]{12}$/);
    const read = sqlite.prepare('SELECT creator_ip, created_at FROM short_links');
    const firstRow = read.get();
    assert.equal(firstRow.creator_ip, '2001:db8::1');
    assert.equal(new Date(firstRow.created_at).toISOString(), firstRow.created_at);

    const earlierDate = '2026-01-01T00:00:00.000Z';
    sqlite.prepare('UPDATE short_links SET created_at = ?').run(earlierDate);
    assert.deepEqual(await (await create({ 'CF-Connecting-IP': '192.0.2.2' })).json(), { url });
    assert.deepEqual(read.all().map(row => ({ ...row })), [{ creator_ip: '2001:db8::1', created_at: earlierDate }]);

    const redirect = await request(url);
    assert.equal(redirect.status, 302);
    assert.deepEqual(Object.fromEntries(redirect.headers), { 'cache-control': 'no-store', location: path });
    assert.equal(await redirect.text(), '');
});

test('legacy links remain usable and missing client IPs stay null', async t => {
    const { sqlite, request, create } = fixture(t, old => {
        old.prepare('INSERT INTO short_links (id, path) VALUES (?, ?)').run('000000000001', path.replace('particles','continuous'));
    });
    assert.deepEqual({ ...sqlite.prepare('SELECT creator_ip, created_at FROM short_links').get() }, {
        creator_ip: null, created_at: null,
    });
    assert.equal((await request('/s/000000000001')).status, 302);

    const response = await create({ 'X-Forwarded-For': '192.0.2.2' });
    assert.equal(response.status, 201);
    const row = sqlite.prepare('SELECT creator_ip, created_at FROM short_links WHERE path = ?').get(path);
    assert.equal(row.creator_ip, null);
    assert.equal(new Date(row.created_at).toISOString(), row.created_at);
});

test('only same-origin Cymatics.art share destinations are accepted', async t => {
    const { request } = fixture(t);
    const post = (value, headers = {}) => request('/api/links', { method:'POST', headers:{ Origin:origin, 'Content-Type':'application/json', ...headers }, body:JSON.stringify({ path:value }) });
    for (const value of ['https://evil.test/', '//evil.test/', '/s/000000000001', '/?config=oops', path+'#fragment', path+'&download=1', '/?config='+encodeURIComponent(JSON.stringify({app:'FuzzyGraph',version:2}))]) assert.equal((await post(value)).status,400,value);
    assert.equal((await post(path,{Origin:'https://elsewhere.test'})).status,403);
    assert.equal((await post(path,{'Content-Type':'text/plain'})).status,400);
    assert.equal((await post(path,{'Content-Length':'20000'})).status,413);
    assert.equal((await request('/api/links')).status,405);
    assert.equal((await request('/api/unknown')).status,404);
    assert.equal((await request('/s/000000000099')).status,404);
});

test('short-link resolution supports HEAD and keeps metadata private', async t => {
    const { request, create } = fixture(t);
    const { url } = await (await create({'CF-Connecting-IP':'192.0.2.10'})).json();
    const response=await request(url,{method:'HEAD'});
    assert.equal(response.status,302);assert.equal(response.headers.get('Location'),path);assert.equal(await response.text(),'');
    assert.equal((await request(url,{method:'POST'})).status,405);
});
