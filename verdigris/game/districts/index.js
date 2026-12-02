// Lead-owned registry of district kits. Each district module registers its props on import.
const DISTRICTS = {};
const ids = ['A', 'B', 'C', 'D', 'E', 'F'];
await Promise.all(ids.map(async (id) => {
  try { DISTRICTS[id] = (await import(`./${id}.js`)).district; }
  catch (e) { console.error(`district ${id} failed to load:`, e); }
}));
export { DISTRICTS };
