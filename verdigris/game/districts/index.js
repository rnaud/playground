// Lead-owned registry of district kits. Each district module registers its props on import.
const DISTRICTS = {};
const ids = ['A', 'B', 'C', 'D', 'E', 'F'];
await Promise.all(ids.map(async (id) => {
  try { DISTRICTS[id] = (await import(`./${id}.js`)).district; }
  catch (e) { if (!String(e.message).includes('Failed to fetch')) console.error(`district ${id}:`, e); }
}));
export { DISTRICTS };
