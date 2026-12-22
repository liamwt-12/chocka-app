/**
 * Writes stellar-site/index.html: the home page, describing only what exists today.
 * No "free", no promise of photos, results or replies to every review.
 *   npx tsx scripts/build-stellar-home.ts
 */
import { writeFileSync } from 'node:fs';
import { sitePage } from './build-stellar-legal';

const body = `    <p class="eyebrow">A brand by Tarkett</p>
    <h1>Stellar Local</h1>
    <p class="lead">Stellar Local looks after the Google listings of retailers in the Tarkett network: the panel customers see when they search for a shop on Google or Google Maps.</p>
    <h2>What it does</h2>
    <ul>
      <li>Suggests improvements to a shop's listing, such as a description, services and opening hours. Only the ones the shop ticks are made, and each is checked on Google.</li>
      <li>Puts a short post on the listing each week, written to sound like the shop. Each one waits for the shop's yes, unless the shop chooses otherwise.</li>
      <li>Replies to 4 and 5 star reviews. A reply to a lower rating is left to the shop unless it chooses otherwise.</li>
      <li>Sends the shop a report each month.</li>
      <li>Keeps a record of every change, which the shop can undo itself.</li>
    </ul>
    <h2>The retailer stays in control</h2>
    <p>The retailer stays the owner of its Google listing. Stellar Local acts only with the permission the retailer gives when it signs in with Google, and that permission can be removed at any time in Google.</p>
    <p>Stellar Local is by invitation. If you are a Tarkett retailer and would like to know more, ask your Tarkett rep or write to <a href="mailto:hello@stellarlocal.co.uk">hello@stellarlocal.co.uk</a>.</p>
    <p class="muted">How we handle information is set out in our <a href="/privacy/">privacy notice</a>.</p>
    <img class="end" src="/assets/star-black.svg" alt="">`;

writeFileSync('stellar-site/index.html', sitePage('Stellar Local', body, 'Stellar Local looks after the Google listings of retailers in the Tarkett network.').replace('<title>Stellar Local | Stellar Local</title>', '<title>Stellar Local</title>'));
console.log('wrote stellar-site/index.html');
