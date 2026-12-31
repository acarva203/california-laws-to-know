// Keep the form on the Worker and the public directory on Vercel.
import {serve} from './proxy.mjs';
import {startReview} from './source-clock.mjs';
import {correctionPage} from './corrections.mjs';
export {CorrectionInbox} from './inbox.mjs';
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
    await startReview(controller.scheduledTime, env.SOURCE_DISPATCH_TOKEN);
  },
  fetch(request, env) {
    if (new URL(request.url).pathname === '/corrections') {
      return correctionPage(request, env.CORRECTIONS, env.REPORT_LIMIT);
    }
    return serve(request, files);
  },
};
