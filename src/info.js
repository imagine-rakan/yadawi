// What a font says about itself: its designer, their site, a description, version, copyright and licence.
export const SITE = 'https://yadawi-font.vercel.app';
const MAX = { by: 80, site: 200, about: 1000, ver: 8, copy: 200, lic: 8, lictext: 2000, licurl: 200 };
const OFL = 'https://openfontlicense.org';
const LICENCES = {
  all: ['All rights reserved. جميع الحقوق محفوظة.'], personal: ['Free for personal use only. Commercial use needs the designer’s permission. للاستخدام الشخصي فقط، والاستخدام التجاري بإذن المصمم.'],
  ofl: ['This Font Software is licensed under the SIL Open Font License, Version 1.1. This license is available with a FAQ at: ' + OFL, OFL],
};
/** as kept or read back: every field is a string, empty when nothing was said */
export const infoOf = d => { const o = Object.fromEntries(Object.entries(MAX).map(([k, n]) => [k, typeof d?.[k] === 'string' ? d[k].slice(0, n) : ''])); if (o.lic !== 'own' && !LICENCES[o.lic]) o.lic = ''; return o; };
export const linkOf = v => { v = v.trim(); return !v || /^https?:\/\//i.test(v) ? v : 'https://' + v; };
export const versionOf = v => { v = v.trim().replace(/[٠-٩]/g, c => c.charCodeAt(0) - 0x660).replace(/[٫,]/, '.'); return /^\d{1,4}(\.\d{1,3})?$/.test(v) ? v : ''; };
/** -> { name id: text } for the name table. edited: the font was someone's before, so only what was typed goes in, nothing by default. */
export function infoNames(d, edited) {
  const o = infoOf(d), ver = versionOf(o.ver), by = o.by.trim(), [text, url] = o.lic === 'own' ? [o.lictext.trim(), linkOf(o.licurl)] : LICENCES[o.lic] || [];
  const all = { 0: o.copy.trim() || (!edited && by && `© ${new Date().getFullYear()} ${by}`), 5: ver ? 'Version ' + (+ver).toFixed(3) : !edited && 'Version 1.000', 9: by, 10: o.about.trim(), 12: linkOf(o.site) || (!edited && SITE), 13: text, 14: url };
  return Object.fromEntries(Object.entries(all).filter(([, v]) => v));
}
/** the version as the head table keeps it, 16.16 */
export const revision = names => Math.round(parseFloat(names[5].slice(8)) * 65536);
