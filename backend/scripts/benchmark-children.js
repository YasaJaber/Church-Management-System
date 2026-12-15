// Always use a disposable local MongoDB. Never load the project's environment file.
const assert = require('node:assert/strict');
const { MongoMemoryServer } = require('mongodb-memory-server-core');
const mongoose = require('mongoose');
const { gzipSync } = require('node:zlib');
const Child = require('../models/Child');
const { childPage, pageQuery } = require('../utils/childQueries');

async function benchmark() {
  const server = await MongoMemoryServer.create();
  try {
    await mongoose.connect(server.getUri());
    await Child.init();
    const groups = Array.from({ length: 50 }, () => new mongoose.Types.ObjectId());
    const user = { role: 'admin' };
    let inserted = 0;
    for (const size of [10000, 50000]) {
      while (inserted < size) {
        const docs = Array.from({ length: 1000 }, () => {
          const i = inserted++;
          return { name: 'طفل ' + String(Math.floor(i / 3)).padStart(5, '0'), class: groups[i % 50],
            phone: '01000000000', notes: 'بيانات تجريبية', isActive: true };
        });
        for (const doc of docs) doc.nameTrigrams = Child.trigrams(doc.name);
        await Child.insertMany(docs, { lean: true });
      }
      const concurrentStart = performance.now();
      const burst = await Promise.all(Array.from({ length: 50 }, (_, i) =>
        childPage(user, { classId: String(groups[i]) })));
      assert.ok(burst.every(page => page.data.length === 30));
      console.log({ size, parallelReads: burst.length, elapsedMs: (performance.now() - concurrentStart).toFixed(2) });
      const term = '02345';
      const search = await pageQuery(null, term).limit(31).explain('executionStats');
      const stats = search.executionStats;
      console.log({ size, substring: term, examined: stats.totalKeysExamined, matches: stats.nReturned });
      assert.equal(stats.nReturned, 3);
      assert.ok(stats.totalKeysExamined < size / 10);
      for (const scope of [null, groups[0]]) {
        const filter = scope ? { class: scope } : {};
        const middle = await Child.findOne(filter).sort({ name: 1, _id: 1 })
          .skip(size / (scope ? 100 : 2)).select('name').lean();
        const cursor = Buffer.from(JSON.stringify(middle)).toString('base64url');
        for (const after of ['', cursor]) {
          const plan = await pageQuery(scope, '', after).limit(31).explain('executionStats');
          const { totalDocsExamined, totalKeysExamined, nReturned } = plan.executionStats;
          const ms = [];
          let page;
          for (let i = 0; i < 30; i++) {
            const start = performance.now();
            page = await childPage(user, { classId: scope?.toString(), cursor: after });
            JSON.stringify(page);
            ms.push(performance.now() - start);
          }
          ms.sort((a, b) => a - b);
          console.log({ size, scope: scope ? 'class' : 'all', page: after ? 'middle' : 'first',
            nReturned, totalDocsExamined, totalKeysExamined, p95ms: ms[28].toFixed(2),
            gzipBytes: gzipSync(JSON.stringify(page)).length });
          assert.equal(page.data.length, 30);
          assert.equal(nReturned, 31);
          assert.ok(totalDocsExamined <= 35 && totalKeysExamined <= 40);
        }
      }
    }
  } finally {
    await mongoose.disconnect();
    await server.stop();
  }
}

process.env.READ_CACHE = 'off';
benchmark().catch(error => { console.error(error); process.exitCode = 1; });
