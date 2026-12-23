// Чтение страниц без браузера: быстро и не тратит минуты браузера.
const ENT = {amp:'&', lt:'<', gt:'>', quot:'"', apos:"'", nbsp:' ', laquo:'«', raquo:'»', mdash:'—', ndash:'–', hellip:'…', copy:'©'};
export const decode = s => s.replace(/&(#x?[\da-f]+|\w+);/gi, (m, e) => {
  if (e[0] === '#') { const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m }
  return ENT[e.toLowerCase()] ?? m;
});
const attr = (tag, n) => { const m = tag.match(new RegExp(`\\s${n}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i')); return m ? decode(m[2] ?? m[3] ?? m[4] ?? '').trim() : null };

export function publicUrl(raw) {
  const u = new URL(/^https?:\/\//i.test(raw) ? raw : 'https://' + raw);
  if (!/^https?:$/.test(u.protocol) || u.username || u.password || !u.hostname.includes('.') || /^[\d.]+$|^\[|\.(local|internal|lan|localhost)$/i.test(u.hostname)) throw Error('Этот адрес открыть нельзя');
  u.hash = ''; return u.href;
}

export function parse(html, base) {
  const head = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style|noscript|svg|template)\b[\s\S]*?<\/\1\s*>/gi, ' ');
  const clean = s => decode(s.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
  const title = clean(head.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '');
  const metas = head.match(/<meta\b[^>]*>/gi) || [], meta = n => attr(metas.find(m => (attr(m, 'name') || attr(m, 'property') || '').toLowerCase() === n) || '', 'content') || '';
  const links = [], imgs = head.match(/<img\b[^>]*>/gi) || [], h1 = (head.match(/<h1\b/gi) || []).length;
  const body = head.replace(/^[\s\S]*?<body\b[^>]*>/i, '');
  const text = decode(body
    .replace(/<a\b[^>]*>([\s\S]*?)<\/a>/gi, (tag, inner) => {
      const label = inner.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(); let href = attr(tag.match(/^<a\b[^>]*>/i)[0], 'href');
      try { href = new URL(href, base).href; if (/^https?:/.test(href)) { links.push(href); return ` [${label}](${href}) ` } } catch {}
      return ' ' + label + ' ';
    })
    .replace(/<h([1-6])\b[^>]*>/gi, (m, n) => '\n\n' + '#'.repeat(n) + ' ').replace(/<li\b[^>]*>/gi, '\n- ')
    .replace(/<(br|\/p|\/div|\/h\d|\/li|\/tr|\/section|\/article|\/header|\/footer)\b[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' '))
    .replace(/[ \t\u00a0]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  const issues = [];
  if (!title) issues.push('нет заголовка title');
  if (!meta('description')) issues.push('нет описания description');
  if (!h1) issues.push('нет заголовка h1'); else if (h1 > 1) issues.push(`заголовков h1: ${h1}`);
  if (!meta('viewport')) issues.push('нет meta viewport, на телефоне может отображаться плохо');
  if (!/<html\b[^>]*\slang\s*=/i.test(html)) issues.push('не указан язык страницы');
  const noAlt = imgs.filter(i => attr(i, 'alt') === null && !/\salt(\s|>|\/)/i.test(i)).length; if (noAlt) issues.push(`картинок без alt: ${noAlt}`);
  if (/^https:/.test(base)) { const n = (head.match(/<(img|script|iframe|source)\b[^>]*\ssrc\s*=\s*["']?http:/gi) || []).length; if (n) issues.push(`незащищённых вложений http: ${n}`) }
  return {title, description:meta('description'), text, links, issues};
}

export async function read(url) {
  let r, at = url;
  for (let i = 0; ; i++) {
    r = await fetch(at, {redirect:'manual', signal:AbortSignal.timeout(20000), headers:{'User-Agent':'Mozilla/5.0 (compatible; PersonalAgent/1.0)', Accept:'text/html,application/xhtml+xml,text/plain;q=0.9', 'Accept-Language':'ru,en;q=0.8'}});
    const to = r.status >= 300 && r.status < 400 && r.headers.get('location'); if (!to) break;
    if (i >= 5) throw Error('Слишком много перенаправлений');
    at = publicUrl(new URL(to, at).href);
  }
  const type = r.headers.get('content-type') || '';
  if (!r.ok) { await r.body?.cancel(); return {url:at, status:r.status, title:'', description:'', text:'', links:[], issues:[]} }
  if (!/text|html|json|xml/i.test(type)) { await r.body?.cancel(); throw Error('Это не страница, а файл ' + type) }
  const raw = (await r.text()).slice(0, 3e6);
  return {url:at, status:r.status, ...(/html/i.test(type) ? parse(raw, at) : {title:at, description:'', text:raw, links:[], issues:[]})};
}
