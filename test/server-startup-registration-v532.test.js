'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

// Reproduce Node's actual module-evaluation / Express route-registration phase
// without connecting to Render, Neon, Telegram, payment providers or the internet.
// This guards against regressions where a const middleware is used before it is
// initialized (the v5.31 Render startup crash at server.js:1815).
test('HostNova server module registers routes without startup ReferenceError', () => {
  const registered = [];
  const app = {};
  for (const method of ['get','post','put','patch','delete']) {
    app[method] = (route, ...middleware) => {
      assert.equal(typeof route, 'string');
      for (const fn of middleware) assert.equal(typeof fn, 'function', `${method.toUpperCase()} ${route} middleware must be initialized before registration`);
      registered.push([method,route]);
      return app;
    };
  }
  app.disable = () => app;
  app.set = () => app;
  app.use = () => app;
  const pass = (req,res,next) => next?.();
  function fakeExpress() { return app; }
  fakeExpress.json = () => pass;
  fakeExpress.static = () => pass;
  const originals = Module._load;
  Module._load = function(request,parent,isMain) {
    if (request === 'express') return fakeExpress;
    if (request === 'dotenv') return {config:()=>({})};
    if (request === 'helmet') return () => pass;
    if (request === 'express-rate-limit') return () => pass;
    if (request === 'pg') return {Pool:class Pool {}};
    return originals.apply(this, arguments);
  };
  try {
    const server = require('../server');
    assert.equal(server.app, app);
    assert.equal(typeof server.start, 'function');
    assert.ok(registered.some(([verb,url]) => verb==='post' && url==='/api/admin/test-activity-telegram'));
    assert.ok(registered.some(([verb,url]) => verb==='get' && url==='/api/admin/users'));
    assert.ok(registered.length>80, `Expected production routes, got ${registered.length}`);
  } finally {
    Module._load = originals;
    delete require.cache[require.resolve('../server')];
  }
});
