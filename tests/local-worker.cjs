// Run the Wrangler bundle against local bindings and controlled upstream responses.
const {createRequire} = require('node:module');
const {Miniflare,convertV4MiniflareOptions} = createRequire(require.resolve('../cloudflare/package.json'))('miniflare');
const fs = require('node:fs'), path = require('node:path');
const config = JSON.parse(fs.readFileSync('wrangler.jsonc','utf8'));

function localWorker(bundle, outboundService, resourcePersistencePath) {
  const folder = path.resolve(bundle);
  const durableObjects = Object.fromEntries(config.durable_objects.bindings.map(({name, class_name}) =>
    [name, {className:class_name, useSQLite:config.exports[class_name].storage === 'sqlite'}]));
  const ratelimits = Object.fromEntries(config.ratelimits.map(({name, ...options}) => [name, options]));
  const modules = ['worker.js',...fs.readdirSync(folder).filter(x=>/\.(pdf|html)$/.test(x))].map(file => ({
    type:file.endsWith('.pdf')?'Data':file.endsWith('.html')?'Text':'ESModule', path:path.join(folder,file),
  }));
  return new Miniflare(convertV4MiniflareOptions({
    host:'127.0.0.1', cf:false, resourcePersistencePath,
    workers:[{
      name:config.name, compatibilityDate:config.compatibility_date, modulesRoot:folder,
      bindings:{SOURCE_DISPATCH_TOKEN:'fixture-only'}, modules, durableObjects, ratelimits, outboundService,
    }],
  }));
}
module.exports = {localWorker,config};
