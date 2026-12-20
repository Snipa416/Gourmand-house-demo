/* Update this file for each drop. Keep ordering closed until checkout and shared stock are verified. */
window.DROP = {
  orderingOpen: false,
  checkoutVerified: true,
  autoOpen: true,
  dropLabel: 'Drop 01',
  opensAt: '2026-12-20T09:00:00-05:00',
  opensLabel: 'Sunday, December 20 at 9:00 a.m.',
  announcement: 'Orders open until Thursday, Dec 24 at 8 p.m. · Pickup Saturday, Dec 26',
  closedMessage: 'Orders open Sunday, December 20 at 9:00 a.m. ET',
  // Orders close here (the dough needs a night in the fridge). Keep DROP_END in Cloudflare the same.
  closesAt: '2026-12-24T20:00:00-05:00',
  closesLabel: 'Thursday, December 24 at 8:00 p.m.',
  closedAfterMessage: 'This drop is now closed · Next drop is Sunday, January 3 at 9:00 a.m.',
  // Drops open at 9 a.m. the Sunday before the Saturday pickup and close at 8 p.m. the Thursday before it, every other week (Dec 20 to Dec 24, Jan 3 to Jan 7...). This is the drop AFTER the current one; update it each drop. Shown on the site once orders close.
  nextDrop: { label: 'Sunday, January 3 at 9:00 a.m.', short: 'Sun, Jan 3 · 9 a.m.', btn: 'Jan 3 · 9 a.m.', closes: 'Thursday, January 7 at 8:00 p.m.', pickupShort: 'Sat, Jan 9' },
  email: 'gourmandhouse@gmail.com',
  capacity: 200,
  // Cookies already promised elsewhere (for example other pre-orders). Subtracted from the live count.
  // Dec 26 drop: still holding 12, same as the Dec 12 drop (2 boxes of 6, 2 of every flavour).
  reserved: 12,
  // Early access: share site?early=CODE with your list. Set code and open:true to let that link order first.
  earlyAccess: { code: '', open: false, opensAt: '', opensLabel: '' },
  forms: {
    alerts: {
      action: 'https://docs.google.com/forms/d/e/1FAIpQLSeC8-ucDqSXh10K_1c0SZzheHdjwJYB7nO5Rizaa1J9wONx7A/formResponse',
      email: 'emailAddress',
      phone: 'entry.2146014405'
    },
    events: {
      action: 'https://docs.google.com/forms/d/e/1FAIpQLScLfkUnBPdW44dNTBBcXlOQSUQ8XT1F8wSz_MXih0jwSmiBfg/formResponse',
      email: 'emailAddress',
      name: 'entry.507100871',
      type: 'entry.1742158712',
      date: 'entry.2079151309',
      count: 'entry.1648258946',
      place: 'entry.1088506959',
      message: 'entry.1375096338'
    },
    // Leave-a-review form (Google Form). Until 'action' is filled in, the review form opens an email instead.
    reviews: {
      action: '',
      email: 'emailAddress',
      name: '',
      rating: '',
      review: '',
      consent: ''
    }
  },
  pickup: {
    date: '2026-12-26',
    dateLabel: 'Saturday, December 26',
    timeLabel: '3–8 p.m.',
    start: '15:00',
    end: '20:00',
    timeZone: 'America/Toronto',
    venue: '',
    // Pickup-only address (no walk-in sales). Shown quietly on the site and in the cart; kept out of the link preview text.
    address: '7 Jeremiah Lane, Scarborough, ON'
  },
  upcoming: [
    { date: 'Dec 26', title: 'Cookie drop pickup', place: 'Scarborough', href: '#drop' }
  ],
  prices: { one: 6, three: 17, six: 32 },
  // A public, sanitized stock endpoint. Never put a Square access token here.
  inventoryEndpoint: 'https://gourmandhouse-stock.gourmandhouse.workers.dev/stock',
  checkoutLinks: {
    chocolate: 'https://gourmandhouseco.square.site/s/order?item=DRMWBLZZCRJMIKTQ5ZEKVW5Z',
    maple: 'https://gourmandhouseco.square.site/s/order?item=4TNQNOQGJSZ7AA4GKZ66GOPD',
    butter: 'https://gourmandhouseco.square.site/s/order?item=53I4JJ34VBZESJE44U2ZQXVO',
    three: 'https://gourmandhouseco.square.site/s/order?item=TSF7D45E26FOKSCCIAAKHKHI',
    box: 'https://gourmandhouseco.square.site/s/order?item=F2WGFDLCLJZNH4SE24JYXA2L'
  }
};
