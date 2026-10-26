import type { BrowserContext, Page } from '@playwright/test';

import { admin, expect, test } from './support';

// The installable app and browser notifications.

/** Wait until the service worker is active and controls the page. */
const serviceWorkerReady = (page: Page) =>
  expect
    .poll(
      () =>
        page.evaluate(async () => {
          const registration = await navigator.serviceWorker.getRegistration();
          return !!registration?.active && !!navigator.serviceWorker.controller;
        }),
      { timeout: 30_000 },
    )
    .toBe(true);

test('Quire is installable: manifest, icons and service worker', async ({ page, request }) => {
  const manifest = await (await request.get('/manifest.webmanifest')).json();
  expect(manifest).toMatchObject({
    name: 'Quire',
    short_name: 'Quire',
    display: 'standalone',
    start_url: '/',
  });
  const sizes = manifest.icons.map(
    (icon: { sizes: string; purpose: string }) => `${icon.sizes}:${icon.purpose}`,
  );
  expect(sizes).toEqual(expect.arrayContaining(['192x192:any', '512x512:any', '512x512:maskable']));
  for (const icon of manifest.icons as Array<{ src: string }>) {
    const response = await request.get(icon.src);
    expect(response.status(), icon.src).toBe(200);
    expect(response.headers()['content-type']).toBe('image/png');
  }

  const worker = await request.get('/sw.js');
  expect(worker.headers()['content-type']).toContain('javascript');
  expect(worker.headers()['cache-control']).toContain('no-cache');

  await page.goto('/');
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
    'href',
    '/manifest.webmanifest',
  );
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveCount(1);
  await expect(page.locator('meta[name="theme-color"]')).toHaveCount(2);
  await serviceWorkerReady(page);
  expect(
    await page.evaluate(
      async () => (await navigator.serviceWorker.getRegistration())?.active?.scriptURL,
    ),
  ).toMatch(/\/sw\.js$/);
});

test('without a connection, pages show the offline page', async ({ page, context }) => {
  await page.goto('/');
  await serviceWorkerReady(page);
  await context.setOffline(true);
  await page.goto('/explore');
  await expect(page.getByRole('heading', { name: 'You’re offline' })).toBeVisible();
  await context.setOffline(false);
});

test('a push shows a notification that opens the right page', async ({
  page,
  context,
  baseURL,
}) => {
  const origin = new URL(baseURL!).origin;
  await context.grantPermissions(['notifications'], { origin });
  await page.goto('/');
  await serviceWorkerReady(page);

  // Deliver pushes to the service worker the way a push service would (Chrome DevTools Protocol).
  const cdp = await context.newCDPSession(page);
  const registrationId = new Promise<string>((resolve) => {
    cdp.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => {
      const match = registrations.find(
        (registration) => registration.scopeURL.startsWith(origin) && !registration.isDeleted,
      );
      if (match) resolve(match.registrationId);
    });
  });
  await cdp.send('ServiceWorker.enable');
  const id = await registrationId;
  const push = (message: object) =>
    cdp.send('ServiceWorker.deliverPushMessage', {
      origin,
      registrationId: id,
      data: JSON.stringify(message),
    });
  // What the worker asks the browser to show. (Whether the browser then lists it depends on the
  // machine's notification settings, which aren't what this tests.)
  const worker = context.serviceWorkers().find((sw) => sw.url().startsWith(origin))!;
  await worker.evaluate(() => {
    type Options = { body?: string; tag?: string; data?: { url: string } };
    type Registration = { showNotification: (title: string, options?: Options) => Promise<void> };
    const scope = self as unknown as { registration: Registration; shown: object[] };
    scope.shown = [];
    const show = scope.registration.showNotification.bind(scope.registration);
    scope.registration.showNotification = (title: string, options: Options = {}) => {
      scope.shown.push({
        title,
        body: options.body,
        tag: options.tag,
        url: options.data?.url,
      });
      return show(title, options);
    };
  });
  const shown = () =>
    worker.evaluate(
      () =>
        (
          self as unknown as {
            shown: Array<{ title: string; body: string; tag: string; url: string }>;
          }
        ).shown,
    );

  await push({
    title: 'Tomás Reyes',
    body: 'replied to your comment',
    url: '/@mira/river#c_7',
    tag: 'reply:7',
  });
  await expect.poll(shown).toContainEqual({
    title: 'Tomás Reyes',
    body: 'replied to your comment',
    tag: 'reply:7',
    url: '/@mira/river#c_7',
  });

  // Whatever a message claims, a notification only ever opens a page on this site.
  await push({ title: 'Quire', body: 'Click me', url: 'https://evil.example/steal', tag: 'evil' });
  await expect
    .poll(async () => (await shown()).find((notification) => notification.tag === 'evil')?.url)
    .toBe('/notifications');

  // A message that isn't even JSON still shows something sensible.
  await cdp.send('ServiceWorker.deliverPushMessage', {
    origin,
    registrationId: id,
    data: 'not json',
  });
  await expect
    .poll(async () =>
      (await shown()).some(
        (notification) => notification.title === 'Quire' && notification.body === '',
      ),
    )
    .toBe(true);
});

test('turn notifications on and off in Settings, and choose what to get', async ({
  browser,
  people,
  baseURL,
}) => {
  const person = await people.create('pwa-pusher');
  const context = await browser.newContext();
  await context.grantPermissions(['notifications'], { origin: new URL(baseURL!).origin });
  await people.signIn(context, person);
  const endpoint = `https://fcm.googleapis.com/fcm/send/e2e-${Date.now().toString(36)}`;
  // The browser's push service is stood in for (tests never contact Google).
  await context.addInitScript((fakeEndpoint) => {
    let current: PushSubscription | null = null;
    const subscription = {
      endpoint: fakeEndpoint,
      expirationTime: null,
      options: {},
      toJSON: () => ({
        endpoint: fakeEndpoint,
        expirationTime: null,
        keys: { p256dh: 'BPxk0123456789abcdefghijklmnopqrstuvwxyz', auth: 'auth-0123456789' },
      }),
      unsubscribe: async () => {
        current = null;
        return true;
      },
    } as unknown as PushSubscription;
    PushManager.prototype.subscribe = async () => (current = subscription);
    PushManager.prototype.getSubscription = async () => current;
  }, endpoint);
  const page = await context.newPage();
  await page.goto('/settings/notifications');

  const toggle = page.getByRole('radiogroup', { name: 'Push notifications on this device' });
  await expect(toggle.getByRole('radio', { name: 'Off' })).toHaveAttribute('aria-checked', 'true');
  await toggle.getByRole('radio', { name: 'On' }).click();
  await expect(toggle.getByRole('radio', { name: 'On' })).toHaveAttribute('aria-checked', 'true');
  const stored = async () =>
    (
      await admin().from('push_subscriptions').select('endpoint').eq('user_id', person.id)
    ).data?.map((row) => row.endpoint) ?? [];
  await expect.poll(stored).toEqual([endpoint]);

  await page.getByRole('checkbox', { name: 'Recommendations: push' }).uncheck();
  await expect
    .poll(
      async () =>
        (await admin().from('profiles').select('push_kinds').eq('id', person.id).single()).data
          ?.push_kinds,
    )
    .not.toContain('repost');
  await expect(page.getByRole('checkbox', { name: 'Reactions and likes: push' })).not.toBeChecked();
  // Followers have no email, so that cell is a dash.
  await expect(
    page.getByRole('img', { name: 'New followers and friend requests: no email' }),
  ).toBeVisible();

  await toggle.getByRole('radio', { name: 'Off' }).click();
  await expect(toggle.getByRole('radio', { name: 'On' })).toHaveAttribute('aria-checked', 'false');
  await expect.poll(stored).toEqual([]);
  await context.close();
});

test('soon after signing in, Quire asks once whether to turn on push here', async ({
  browser,
  people,
}) => {
  const person = await people.create('pwa-asked');
  const endpoint = `https://fcm.googleapis.com/fcm/send/e2e-ask-${Date.now().toString(36)}`;
  const context = await browser.newContext();
  await people.signIn(context, person);
  // As a person's browser: not automated, not yet asked, and its push service stood in for.
  await context.addInitScript((fakeEndpoint) => {
    Object.defineProperty(navigator, 'webdriver', { get: () => false });
    let permission: NotificationPermission = 'default';
    Object.defineProperty(Notification, 'permission', { get: () => permission });
    Notification.requestPermission = async () => (permission = 'granted');
    let current: PushSubscription | null = null;
    const subscription = {
      endpoint: fakeEndpoint,
      expirationTime: null,
      options: {},
      toJSON: () => ({
        endpoint: fakeEndpoint,
        expirationTime: null,
        keys: { p256dh: 'BPxk0123456789abcdefghijklmnopqrstuvwxyz', auth: 'auth-0123456789' },
      }),
      unsubscribe: async () => {
        current = null;
        return true;
      },
    } as unknown as PushSubscription;
    PushManager.prototype.subscribe = async () => (current = subscription);
    PushManager.prototype.getSubscription = async () => current;
  }, endpoint);

  // "Not now": gone, and not asked again on this device.
  const page = await context.newPage();
  await page.goto('/');
  const ask = page.getByRole('dialog', { name: 'Turn on push notifications on this device?' });
  await expect(ask).toBeVisible();
  await ask.getByRole('button', { name: 'Not now' }).click();
  await expect(ask).toHaveCount(0);
  await page.reload();
  await page.waitForTimeout(2500);
  await expect(ask).toHaveCount(0);

  // On a device not asked yet, "Turn on": the browser asks, and this device is set up.
  await page.evaluate(() => localStorage.removeItem('quire-push-asked'));
  await page.reload();
  await expect(ask).toBeVisible();
  await ask.getByRole('button', { name: 'Turn on' }).click();
  await expect(ask).toHaveCount(0);
  await expect
    .poll(
      async () =>
        (
          await admin().from('push_subscriptions').select('endpoint').eq('user_id', person.id)
        ).data?.map((row) => row.endpoint) ?? [],
    )
    .toEqual([endpoint]);
  await context.close();
});

/** As a person's browser that offers to install Quire: the offer, and whether it was used. */
async function offersInstall(context: BrowserContext) {
  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => false });
    // No push card in the way (it has its own test).
    Object.defineProperty(Notification, 'permission', { get: () => 'denied' });
    // Offered again every so often, as a browser may: on a cold development server the page
    // can hydrate (and start listening) well after it loads.
    window.addEventListener('load', () => {
      let tries = 0;
      const timer = setInterval(() => {
        const asked = (window as unknown as { installAsked?: boolean }).installAsked;
        if (asked || ++tries > 60) return clearInterval(timer);
        const offer = new Event('beforeinstallprompt') as Event & Record<string, unknown>;
        offer.prompt = async () => {
          (window as unknown as { installAsked: boolean }).installAsked = true;
        };
        offer.userChoice = Promise.resolve({ outcome: 'accepted' });
        window.dispatchEvent(offer);
      }, 250);
    });
  });
}

test('Install Quire: in the Settings menu where the browser offers it, as steps on an iPhone', async ({
  browser,
  people,
}) => {
  const person = await people.create('pwa-installer');
  // Without an offer (as in this test browser), there's nothing to show.
  const plain = await browser.newContext();
  await people.signIn(plain, person);
  const plainPage = await plain.newPage();
  await plainPage.goto('/settings/profile');
  await expect(plainPage.getByRole('navigation', { name: 'Settings' })).toBeVisible();
  await expect(plainPage.getByRole('button', { name: 'Install Quire' })).toHaveCount(0);
  await plain.close();

  // Where the browser offers it: one click opens its dialog.
  const chrome = await browser.newContext();
  await offersInstall(chrome);
  await people.signIn(chrome, person);
  const page = await chrome.newPage();
  await page.goto('/settings/profile');
  await page.getByRole('button', { name: 'Install Quire' }).click();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { installAsked?: boolean }).installAsked))
    .toBe(true);
  await chrome.close();

  // On an iPhone, the steps.
  const iphone = await browser.newContext({
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  });
  await people.signIn(iphone, person);
  const phone = await iphone.newPage();
  await phone.goto('/settings/profile');
  await phone.getByRole('button', { name: 'Install Quire' }).click();
  const steps = phone.getByRole('dialog', { name: 'Add Quire to your Home Screen' });
  await expect(steps.getByText('Choose “Add to Home Screen”.')).toBeVisible();
  await iphone.close();
});

test('on a phone, from the third visit, Quire suggests installing once', async ({
  browser,
  people,
}) => {
  const person = await people.create('pwa-suggested');
  const context = await browser.newContext({ viewport: { width: 390, height: 800 } });
  await offersInstall(context);
  await people.signIn(context, person);
  const page = await context.newPage();
  const ask = page.getByRole('dialog', { name: 'Install Quire on this device?' });

  // First visit: not yet.
  await page.goto('/');
  await page.waitForTimeout(2600);
  await expect(ask).toHaveCount(0);

  // A third visit (a visit is a browser session; two earlier ones are counted already).
  await page.evaluate(() => {
    localStorage.setItem('quire-visits', '2');
    sessionStorage.clear();
  });
  await page.reload();
  await expect(ask).toBeVisible();
  await ask.getByRole('button', { name: 'Install' }).click();
  await expect(ask).toHaveCount(0);
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { installAsked?: boolean }).installAsked))
    .toBe(true);

  // Answered: not again.
  await page.evaluate(() => sessionStorage.clear());
  await page.reload();
  await page.waitForTimeout(2600);
  await expect(ask).toHaveCount(0);
  await context.close();
});
