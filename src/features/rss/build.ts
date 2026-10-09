export type RssItem = {
  title: string;
  link: string;
  pubDate: string;
  description: string;
  /** Full post HTML, sent as content:encoded. */
  html: string;
};

export type RssChannel = {
  title: string;
  link: string;
  selfLink: string;
  description: string;
  items: RssItem[];
};

const escapeXml = (text: string) =>
  text
    // Characters XML 1.0 forbids outright.
    // eslint-disable-next-line no-control-regex -- removing them is the point
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

// Characters XML 1.0 forbids, even inside CDATA.
// eslint-disable-next-line no-control-regex -- removing them is the point
const FORBIDDEN = /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g;

/** Wrap in CDATA, splitting any "]]>" so content cannot end the section early. */
const cdata = (text: string) =>
  `<![CDATA[${text.replace(FORBIDDEN, '').replace(/]]>/g, ']]]]><![CDATA[>')}]]>`;

/** An RSS 2.0 document with full content, safe for any titles and post HTML. */
export function buildRss(channel: RssChannel): string {
  const items = channel.items
    .map(
      (item) => `    <item>
      <title>${escapeXml(item.title)}</title>
      <link>${escapeXml(item.link)}</link>
      <guid isPermaLink="true">${escapeXml(item.link)}</guid>
      <pubDate>${new Date(item.pubDate).toUTCString()}</pubDate>
      <description>${escapeXml(item.description)}</description>
      <content:encoded>${cdata(item.html)}</content:encoded>
    </item>`,
    )
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/">
  <channel>
    <title>${escapeXml(channel.title)}</title>
    <link>${escapeXml(channel.link)}</link>
    <atom:link href="${escapeXml(channel.selfLink)}" rel="self" type="application/rss+xml"/>
    <description>${escapeXml(channel.description)}</description>
    <generator>Quire</generator>
${items}
  </channel>
</rss>
`;
}
