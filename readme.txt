dumb.ts
=======

Tiny id-addressed store for plain js/ts.
Zero runtime dependencies. No framework.

API
---
get(id)
need(id)
set(id, valueOrFn)
update(id, valueOrFn)
del(id)
clear(prefix?)
sub(id, listener, immediate?)
watch(id, render)
ask(id, asyncWorker, optimistic?)
resource(data?)
ids(prefix?)
snapshot()
restore(values)

RUN
---
npm install          # install dependencies
npm run build        # build library and demos
npm test             # run unit tests
npm run e2e          # run e2e browser tests on both demos
npm run check        # typecheck all source files

npm start            # run server for both demos
npm run demo:jquery  # run server for jquery demo
npm run demo:preact  # run server for preact/primereact demo
