// Node-only half of instrumentation.js: loads the in-memory fake services. The path is built at run time
// so the bundler never pulls the fakes (or the test helpers they use) into a production build.
import { createRequire } from 'node:module';
import { join } from 'node:path';

createRequire(join(process.cwd(), 'package.json'))(join(process.cwd(), 'scripts', 'fake-world.js')).installFake();
