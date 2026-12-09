// Adapt local SQLite statements to the subset of the D1 API used by the app.
export function sqliteBinding(openDatabase) {
  let database;
  return {
    prepare(sql) {
      let args = [];
      async function statement() {
        database ??= Promise.resolve().then(openDatabase).catch((error) => {
          database = undefined;
          throw error;
        });
        return (await database).prepare(sql);
      }
      return {
        bind(...values) { args = values; return this; },
        async first() { return (await statement()).get(...args) ?? null; },
        async all() { return { results: (await statement()).all(...args) }; },
        async run() { return { meta: (await statement()).run(...args) }; },
      };
    },
  };
}
