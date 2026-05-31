export const WATCHLIST_BY_CURRENCY = {
  AUD: ['AUD/CAD', 'AUD/CHF', 'AUD/JPY', 'AUD/NZD', 'AUD/USD', 'EUR/AUD', 'GBP/AUD'],
  CAD: ['AUD/CAD', 'EUR/CAD', 'GBP/CAD', 'NZD/CAD', 'USD/CAD', 'CAD/CHF', 'CAD/JPY'],
  CHF: ['AUD/CHF', 'CAD/CHF', 'EUR/CHF', 'GBP/CHF', 'NZD/CHF', 'USD/CHF', 'CHF/JPY'],
  EUR: ['EUR/AUD', 'EUR/CAD', 'EUR/CHF', 'EUR/JPY', 'EUR/NZD', 'EUR/USD', 'EUR/GBP'],
  GBP: ['GBP/AUD', 'GBP/CAD', 'GBP/CHF', 'GBP/JPY', 'GBP/NZD', 'GBP/USD', 'EUR/GBP'],
  JPY: ['AUD/JPY', 'CAD/JPY', 'CHF/JPY', 'EUR/JPY', 'GBP/JPY', 'NZD/JPY', 'USD/JPY'],
  NZD: ['NZD/CAD', 'NZD/CHF', 'NZD/JPY', 'NZD/USD', 'AUD/NZD', 'EUR/NZD', 'GBP/NZD'],
  USD: ['AUD/USD', 'EUR/USD', 'GBP/USD', 'NZD/USD', 'USD/CAD', 'USD/CHF', 'USD/JPY'],
};

export const ALL_PAIRS = [...new Set(Object.values(WATCHLIST_BY_CURRENCY).flat())];

export function pairToYahooSymbol(pair) {
  return pair.replace('/', '') + '=X';
}

export function pairCurrencies(pair) {
  const [base, quote] = pair.split('/');
  return { base, quote };
}
