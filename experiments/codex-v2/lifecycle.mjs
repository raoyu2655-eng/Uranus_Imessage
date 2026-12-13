// No credentials or conversation data are retained here.
const handlers=new Set()
export function onReset(fn){handlers.add(fn);return ()=>handlers.delete(fn)}
export function resetSessions(){for(const fn of handlers)fn()}
