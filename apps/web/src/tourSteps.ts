import type { DriveStep } from 'driver.js';
export { driver } from 'driver.js';
export function steps() {
  const result: DriveStep[] = [];
  function add(selector: string, title: string, description: string) {
    const element = document.querySelector(selector);
    if (element && element.getClientRects().length)
      result.push({ element, popover: { title, description } });
  }
  add(
    'nav a[href="/"]',
    'Explore events',
    'Start here to discover upcoming events. Open a listing to check the venue, dates and seats left.',
  );
  add(
    '[data-tour="search"]',
    'Find an event',
    'Search by event name or venue. Clear the search box to see the full list again.',
  );
  add(
    '[data-tour="categories"]',
    'Choose a category',
    'Narrow the list to music, workshops or another interest. Choose All events to reset the filter.',
  );
  add(
    '[data-tour="listing"]',
    'Reserve your place',
    'Open an event and sign in to reserve a ticket. If it’s full, join the waitlist while registration is open.',
  );
  add(
    '.tools a[href="/signup"]',
    'Create your account',
    'Choose Get started to register, or Sign in if you already have an account. Verify your email to open private invitations.',
  );
  add(
    'nav a[href="/tickets"]',
    'My tickets',
    'Find your QR passes, waitlist positions and promotion alerts here. Keep your ticket code private.',
  );
  add(
    '.pass .stub',
    'At the entrance',
    'Use the gate shown on your pass. Show the QR code to the volunteer, or download a PDF before leaving home.',
  );
  add(
    'nav a[href="/scanner"]',
    'Helping at the gate?',
    'Organisers and assigned volunteers can scan tickets here. If you’re attending, show your pass instead.',
  );
  add(
    'nav a[href="/organise"]',
    'Manage your events',
    'Create an event, assign volunteers and monitor check-ins. Set up your gates before accepting bookings.',
  );
  add(
    'nav a[href="/admin"]',
    'Review platform activity',
    'Check platform totals, review reported events and manage accounts with your administrator access.',
  );
  add(
    '.tourTrigger',
    'You’re ready',
    'Use Take tour whenever you need a refresher. Try it on Explore or My tickets for tips specific to that page.',
  );
  return result;
}
