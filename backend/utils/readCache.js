// Process-local only. Disable on multiple replicas without shared invalidation.
const entries = new Map();

async function cached(group, key, seconds, load) {
  if (!seconds || process.env.READ_CACHE === 'off') return load();
  const id = group + ':' + JSON.stringify(key);
  const hit = entries.get(id);
  if (hit && hit.until > Date.now()) return hit.task;
  if (entries.size >= 256) entries.delete(entries.keys().next().value);
  const task = Promise.resolve().then(load);
  entries.set(id, { task, until: Date.now() + seconds * 1000 });
  const discard = () => {
    if (entries.get(id)?.task === task) entries.delete(id);
  };
  try {
    const value = await task;
    if (Buffer.byteLength(JSON.stringify(value)) > 128 * 1024) discard();
    return value;
  } catch (error) {
    discard();
    throw error;
  }
}

function invalidate(...groups) {
  for (const id of entries.keys()) {
    if (groups.includes(id.split(':', 1)[0])) entries.delete(id);
  }
}

function invalidateOnWrite(schema, ...groups) {
  for (const event of ['save', 'insertMany', 'findOneAndUpdate', 'findOneAndDelete',
    'updateOne', 'updateMany', 'deleteOne', 'deleteMany']) {
    schema.post(event, () => invalidate(...groups));
  }
}

module.exports = { cached, invalidate, invalidateOnWrite };
