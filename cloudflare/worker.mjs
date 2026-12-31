// Wrangler packages only these public files. The interactive guide stays on Vercel.
import {serve} from './proxy.mjs';
import {startReview} from './source-clock.mjs';
import missing from '../dist/404.html';
import application from '../dist/500.html';
import gateway from '../dist/502.html';
import unavailable from '../dist/503.html';
import timeout from '../dist/504.html';
import offline from '../dist/offline.html';
import unknownLaw from '../dist/law-not-found.html';
import directory from '../dist/laws.html';
import help from '../dist/help.pdf';

const files = new Map([
  ['/404.html', missing], ['/500.html', application], ['/502.html', gateway],
  ['/503.html', unavailable], ['/504.html', timeout], ['/offline.html', offline],
  ['/law-not-found.html', unknownLaw], ['/laws.html', directory], ['/help.pdf', help],
]);

export default {
  async scheduled(controller, env) {
    // A short commissioning window for this deployment only.
    if (controller.cron !== '17 15,18 * * MON' &&
        controller.scheduledTime >= Date.parse('2026-12-31T02:00:00Z')) return;
    await startReview(controller.scheduledTime, env.SOURCE_DISPATCH_TOKEN);
  },
  fetch(request) {
    return serve(request, files);
  },
};
