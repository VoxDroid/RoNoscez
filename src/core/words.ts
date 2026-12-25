/**
 * Two titles that Roblox gives no other mark, in every language that its pages
 * come in. They are its own words, from its own files.
 */
const OTHER_SERVERS =
  'Other Servers|خوادم أخرى|Andere Server|Otros servidores|Autres serveurs|अन्य सर्वर|Layanan Lainnya|Altri server|その他のサーバー|기타 서버|Overige servers|Pozostałe serwery|Outros servidores|เซิร์ฟเวอร์อื่นๆ|Diğer Sunucular|Máy Chủ khác|其他服务器|其他伺服器';
const SPONSORED =
  'Sponsored|برعاية|Gesponsert|Patrocinad|Sponsorisé|स्पॉन्सर|Bersponsor|Sponsorizzat|スポンサー|스폰서|Gesponsord|Sponsorowan|ได้รับการสนับสนุน|Sponsorlu|Được Tài Trợ|赞助|贊助';

const list = (words: string) => words.toLowerCase().split('|');
const [others, paid] = [list(OTHER_SERVERS), list(SPONSORED)];

export const isOtherServers = (title: string): boolean => others.includes(title.trim().toLowerCase());
export const saysSponsored = (title: string): boolean => paid.some((word) => title.toLowerCase().includes(word));
