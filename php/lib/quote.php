<?php
/* Elemente — Cotizador de sitios web (versión PHP de src/site/quote.js).
   Mismo cálculo que usan el navegador (estimación en vivo) y el CMS (vista previa): este archivo calcula el
   precio oficial que se guarda y se envía por correo. Debe dar EXACTAMENTE el mismo resultado que quote.js
   (redondeo de Math.round, formato de Intl.NumberFormat, mismas claves y orden en el resultado).
   Toda la configuración vive en content.quote y se edita en el CMS → Cotizador.
   No depende de extensiones opcionales (intl, mbstring): el formato de moneda usa las tablas de abajo,
   generadas desde Intl (ICU) de Node para los idiomas que ofrece el CMS y otros de la región. */

const QUOTE_MODES = [
  ['add', 'Suma un valor fijo (pago único)'],
  ['percent', 'Porcentaje sobre el subtotal (+ recargo / − descuento)'],
  ['monthly', 'Valor mensual (recurrente)'],
  ['none', 'Sin costo (solo informativo)'],
];

/* Formato de moneda por idioma: [separador decimal, separador de miles, mínimo de dígitos para agrupar,
   prefijo genérico, sufijo genérico (%c = código ISO), [código => [prefijo, sufijo]] para monedas con símbolo propio]. */
const QUOTE_LOCALES = [
  'es-EC' => [",", ".", 1, "%c\u{a0}", "", ['ESP' => ["₧", ""], 'USD' => ["\$", ""], 'XCG' => ["Cg.\u{a0}", ""], 'XPF' => ["CFPF\u{a0}", ""], 'XXX' => ["¤", ""]]],
  'es-MX' => [".", ",", 1, "%c\u{a0}", "", ['ESP' => ["₧", ""], 'MRO' => ["MRU\u{a0}", ""], 'MRU' => ["UM\u{a0}", ""], 'MXN' => ["\$", ""], 'XCG' => ["Cg.\u{a0}", ""], 'XPF' => ["CFPF\u{a0}", ""], 'XXX' => ["¤", ""]]],
  'es-CO' => [",", ".", 1, "%c\u{a0}", "", ['COP' => ["\$\u{a0}", ""], 'ESP' => ["₧\u{a0}", ""], 'USD' => ["US\$\u{a0}", ""], 'XCG' => ["Cg.\u{a0}", ""], 'XPF' => ["CFPF\u{a0}", ""], 'XXX' => ["¤\u{a0}", ""]]],
  'es-ES' => [",", ".", 2, "", "\u{a0}%c", ['ESP' => ["", "\u{a0}₧"], 'EUR' => ["", "\u{a0}€"], 'THB' => ["", "\u{a0}฿"], 'USD' => ["", "\u{a0}US\$"], 'VND' => ["", "\u{a0}₫"], 'XCG' => ["", "\u{a0}Cg."], 'XPF' => ["", "\u{a0}CFPF"], 'XXX' => ["", "\u{a0}¤"]]],
  'en-US' => [".", ",", 1, "%c\u{a0}", "", ['AUD' => ["A\$", ""], 'BRL' => ["R\$", ""], 'CAD' => ["CA\$", ""], 'CNY' => ["CN¥", ""], 'EUR' => ["€", ""], 'GBP' => ["£", ""], 'HKD' => ["HK\$", ""], 'ILS' => ["₪", ""], 'INR' => ["₹", ""], 'JPY' => ["¥", ""], 'KRW' => ["₩", ""], 'MXN' => ["MX\$", ""], 'NZD' => ["NZ\$", ""], 'PHP' => ["₱", ""], 'TWD' => ["NT\$", ""], 'USD' => ["\$", ""], 'VND' => ["₫", ""], 'XAF' => ["FCFA\u{a0}", ""], 'XCD' => ["EC\$", ""], 'XCG' => ["Cg.\u{a0}", ""], 'XOF' => ["F\u{202f}CFA\u{a0}", ""], 'XPF' => ["CFPF\u{a0}", ""], 'XXX' => ["¤", ""]]],
  'es' => [",", ".", 2, "", "\u{a0}%c", ['ESP' => ["", "\u{a0}₧"], 'EUR' => ["", "\u{a0}€"], 'THB' => ["", "\u{a0}฿"], 'USD' => ["", "\u{a0}US\$"], 'VND' => ["", "\u{a0}₫"], 'XCG' => ["", "\u{a0}Cg."], 'XPF' => ["", "\u{a0}CFPF"], 'XXX' => ["", "\u{a0}¤"]]],
  'en' => [".", ",", 1, "%c\u{a0}", "", ['AUD' => ["A\$", ""], 'BRL' => ["R\$", ""], 'CAD' => ["CA\$", ""], 'CNY' => ["CN¥", ""], 'EUR' => ["€", ""], 'GBP' => ["£", ""], 'HKD' => ["HK\$", ""], 'ILS' => ["₪", ""], 'INR' => ["₹", ""], 'JPY' => ["¥", ""], 'KRW' => ["₩", ""], 'MXN' => ["MX\$", ""], 'NZD' => ["NZ\$", ""], 'PHP' => ["₱", ""], 'TWD' => ["NT\$", ""], 'USD' => ["\$", ""], 'VND' => ["₫", ""], 'XAF' => ["FCFA\u{a0}", ""], 'XCD' => ["EC\$", ""], 'XCG' => ["Cg.\u{a0}", ""], 'XOF' => ["F\u{202f}CFA\u{a0}", ""], 'XPF' => ["CFPF\u{a0}", ""], 'XXX' => ["¤", ""]]],
  'es-419' => [".", ",", 1, "%c\u{a0}", "", ['ESP' => ["₧", ""], 'XCG' => ["Cg.\u{a0}", ""], 'XPF' => ["CFPF\u{a0}", ""], 'XXX' => ["¤", ""]]],
  'es-AR' => [",", ".", 1, "%c\u{a0}", "", ['ARS' => ["\$\u{a0}", ""], 'ESP' => ["₧\u{a0}", ""], 'USD' => ["US\$\u{a0}", ""], 'XCG' => ["Cg.\u{a0}", ""], 'XPF' => ["CFPF\u{a0}", ""], 'XXX' => ["¤\u{a0}", ""]]],
  'es-CL' => [",", ".", 1, "%c\u{a0}", "", ['CLP' => ["\$", ""], 'ESP' => ["₧", ""], 'USD' => ["US\$", ""], 'XCG' => ["Cg.\u{a0}", ""], 'XPF' => ["CFPF\u{a0}", ""], 'XXX' => ["¤", ""]]],
  'es-PE' => [".", ",", 1, "%c\u{a0}", "", ['ESP' => ["₧\u{a0}", ""], 'PEN' => ["S/\u{a0}", ""], 'XCG' => ["Cg.\u{a0}", ""], 'XPF' => ["CFPF\u{a0}", ""], 'XXX' => ["¤\u{a0}", ""]]],
  'es-US' => [".", ",", 1, "%c\u{a0}", "", ['ESP' => ["₧", ""], 'JPY' => ["¥", ""], 'USD' => ["\$", ""], 'XCG' => ["Cg.\u{a0}", ""], 'XPF' => ["CFPF\u{a0}", ""], 'XXX' => ["¤", ""]]],
  'es-VE' => [",", ".", 1, "%c\u{a0}", "", ['ESP' => ["₧", ""], 'VEF' => ["Bs.\u{a0}", ""], 'VES' => ["Bs.S\u{a0}", ""], 'XCG' => ["Cg.\u{a0}", ""], 'XPF' => ["CFPF\u{a0}", ""], 'XXX' => ["¤", ""]]],
  'es-UY' => [",", ".", 1, "%c\u{a0}", "", ['ESP' => ["₧\u{a0}", ""], 'USD' => ["US\$\u{a0}", ""], 'UYU' => ["\$\u{a0}", ""], 'UYW' => ["UP\u{a0}", ""], 'XCG' => ["Cg.\u{a0}", ""], 'XPF' => ["CFPF\u{a0}", ""], 'XXX' => ["¤\u{a0}", ""]]],
  'es-BO' => [",", ".", 1, "%c\u{a0}", "", ['BOB' => ["Bs\u{a0}", ""], 'ESP' => ["₧", ""], 'XCG' => ["Cg.\u{a0}", ""], 'XPF' => ["CFPF\u{a0}", ""], 'XXX' => ["¤", ""]]],
  'es-PY' => [",", ".", 1, "%c\u{a0}", "", ['ESP' => ["₧\u{a0}", ""], 'PYG' => ["Gs.\u{a0}", ""], 'XCG' => ["Cg.\u{a0}", ""], 'XPF' => ["CFPF\u{a0}", ""], 'XXX' => ["¤\u{a0}", ""]]],
  'es-GT' => [".", ",", 1, "%c\u{a0}", "", ['ESP' => ["₧", ""], 'GTQ' => ["Q\u{a0}", ""], 'XCG' => ["Cg.\u{a0}", ""], 'XPF' => ["CFPF\u{a0}", ""], 'XXX' => ["¤", ""]]],
  'es-CR' => [",", "\u{a0}", 1, "%c\u{a0}", "", ['CRC' => ["₡", ""], 'ESP' => ["₧", ""], 'XCG' => ["Cg.\u{a0}", ""], 'XPF' => ["CFPF\u{a0}", ""], 'XXX' => ["¤", ""]]],
  'es-PA' => [".", ",", 1, "%c\u{a0}", "", ['ESP' => ["₧", ""], 'PAB' => ["B/.\u{a0}", ""], 'XCG' => ["Cg.\u{a0}", ""], 'XPF' => ["CFPF\u{a0}", ""], 'XXX' => ["¤", ""]]],
  'es-DO' => [".", ",", 1, "%c\u{a0}", "", ['DOP' => ["RD\$", ""], 'ESP' => ["₧", ""], 'USD' => ["US\$", ""], 'XCG' => ["Cg.\u{a0}", ""], 'XPF' => ["CFPF\u{a0}", ""], 'XXX' => ["¤", ""]]],
  'es-HN' => [".", ",", 1, "%c\u{a0}", "", ['ESP' => ["₧", ""], 'HNL' => ["L\u{a0}", ""], 'XCG' => ["Cg.\u{a0}", ""], 'XPF' => ["CFPF\u{a0}", ""], 'XXX' => ["¤", ""]]],
  'es-NI' => [".", ",", 1, "%c\u{a0}", "", ['ESP' => ["₧", ""], 'NIO' => ["C\$", ""], 'XCG' => ["Cg.\u{a0}", ""], 'XPF' => ["CFPF\u{a0}", ""], 'XXX' => ["¤", ""]]],
  'es-SV' => [".", ",", 1, "%c\u{a0}", "", ['ESP' => ["₧", ""], 'USD' => ["\$", ""], 'XCG' => ["Cg.\u{a0}", ""], 'XPF' => ["CFPF\u{a0}", ""], 'XXX' => ["¤", ""]]],
  'es-PR' => [".", ",", 1, "%c\u{a0}", "", ['ESP' => ["₧", ""], 'USD' => ["\$", ""], 'XCG' => ["Cg.\u{a0}", ""], 'XPF' => ["CFPF\u{a0}", ""], 'XXX' => ["¤", ""]]],
  'es-CU' => [".", ",", 1, "%c\u{a0}", "", ['CUP' => ["\$", ""], 'ESP' => ["₧", ""], 'USD' => ["US\$", ""], 'XCG' => ["Cg.\u{a0}", ""], 'XPF' => ["CFPF\u{a0}", ""], 'XXX' => ["¤", ""]]],
  'en-GB' => [".", ",", 1, "%c\u{a0}", "", ['AUD' => ["A\$", ""], 'BRL' => ["R\$", ""], 'CAD' => ["CA\$", ""], 'CNY' => ["CN¥", ""], 'EUR' => ["€", ""], 'GBP' => ["£", ""], 'HKD' => ["HK\$", ""], 'ILS' => ["₪", ""], 'INR' => ["₹", ""], 'JPY' => ["JP¥", ""], 'KRW' => ["₩", ""], 'MXN' => ["MX\$", ""], 'NZD' => ["NZ\$", ""], 'PHP' => ["₱", ""], 'TWD' => ["NT\$", ""], 'USD' => ["US\$", ""], 'VND' => ["₫", ""], 'XAF' => ["FCFA\u{a0}", ""], 'XCD' => ["EC\$", ""], 'XCG' => ["Cg.\u{a0}", ""], 'XOF' => ["F\u{202f}CFA\u{a0}", ""], 'XPF' => ["CFPF\u{a0}", ""], 'XXX' => ["¤", ""]]],
  'en-CA' => [".", ",", 1, "%c\u{a0}", "", ['AUD' => ["A\$", ""], 'BRL' => ["R\$", ""], 'CAD' => ["\$", ""], 'CNY' => ["CN¥", ""], 'EUR' => ["€", ""], 'GBP' => ["£", ""], 'HKD' => ["HK\$", ""], 'ILS' => ["₪", ""], 'INR' => ["₹", ""], 'JPY' => ["JP¥", ""], 'KRW' => ["₩", ""], 'MXN' => ["MX\$", ""], 'NZD' => ["NZ\$", ""], 'PHP' => ["₱", ""], 'TWD' => ["NT\$", ""], 'USD' => ["US\$", ""], 'VND' => ["₫", ""], 'XAF' => ["FCFA\u{a0}", ""], 'XCD' => ["EC\$", ""], 'XCG' => ["Cg\u{a0}", ""], 'XOF' => ["F\u{202f}CFA\u{a0}", ""], 'XPF' => ["CFPF\u{a0}", ""], 'XXX' => ["¤", ""]]],
  'pt-BR' => [",", ".", 1, "%c\u{a0}", "", ['AUD' => ["AU\$\u{a0}", ""], 'BRL' => ["R\$\u{a0}", ""], 'CAD' => ["CA\$\u{a0}", ""], 'CNY' => ["CN¥\u{a0}", ""], 'EUR' => ["€\u{a0}", ""], 'GBP' => ["£\u{a0}", ""], 'HKD' => ["HK\$\u{a0}", ""], 'ILS' => ["₪\u{a0}", ""], 'INR' => ["₹\u{a0}", ""], 'JPY' => ["JP¥\u{a0}", ""], 'KRW' => ["₩\u{a0}", ""], 'MXN' => ["MX\$\u{a0}", ""], 'NZD' => ["NZ\$\u{a0}", ""], 'PTE' => ["Esc.\u{a0}", ""], 'THB' => ["฿\u{a0}", ""], 'TWD' => ["NT\$\u{a0}", ""], 'USD' => ["US\$\u{a0}", ""], 'VND' => ["₫\u{a0}", ""], 'XAF' => ["FCFA\u{a0}", ""], 'XCD' => ["EC\$\u{a0}", ""], 'XCG' => ["Cg.\u{a0}", ""], 'XOF' => ["F\u{202f}CFA\u{a0}", ""], 'XPF' => ["CFPF\u{a0}", ""], 'XXX' => ["¤\u{a0}", ""]]],
  'pt' => [",", ".", 1, "%c\u{a0}", "", ['AUD' => ["AU\$\u{a0}", ""], 'BRL' => ["R\$\u{a0}", ""], 'CAD' => ["CA\$\u{a0}", ""], 'CNY' => ["CN¥\u{a0}", ""], 'EUR' => ["€\u{a0}", ""], 'GBP' => ["£\u{a0}", ""], 'HKD' => ["HK\$\u{a0}", ""], 'ILS' => ["₪\u{a0}", ""], 'INR' => ["₹\u{a0}", ""], 'JPY' => ["JP¥\u{a0}", ""], 'KRW' => ["₩\u{a0}", ""], 'MXN' => ["MX\$\u{a0}", ""], 'NZD' => ["NZ\$\u{a0}", ""], 'PTE' => ["Esc.\u{a0}", ""], 'THB' => ["฿\u{a0}", ""], 'TWD' => ["NT\$\u{a0}", ""], 'USD' => ["US\$\u{a0}", ""], 'VND' => ["₫\u{a0}", ""], 'XAF' => ["FCFA\u{a0}", ""], 'XCD' => ["EC\$\u{a0}", ""], 'XCG' => ["Cg.\u{a0}", ""], 'XOF' => ["F\u{202f}CFA\u{a0}", ""], 'XPF' => ["CFPF\u{a0}", ""], 'XXX' => ["¤\u{a0}", ""]]],
  'pt-PT' => [",", "\u{a0}", 2, "", "\u{a0}%c", ['AUD' => ["", "\u{a0}AU\$"], 'BRL' => ["", "\u{a0}R\$"], 'CAD' => ["", "\u{a0}CA\$"], 'CNY' => ["", "\u{a0}CN¥"], 'EUR' => ["", "\u{a0}€"], 'GBP' => ["", "\u{a0}£"], 'HKD' => ["", "\u{a0}HK\$"], 'ILS' => ["", "\u{a0}₪"], 'INR' => ["", "\u{a0}₹"], 'JPY' => ["", "\u{a0}JP¥"], 'KRW' => ["", "\u{a0}₩"], 'MXN' => ["", "\u{a0}MX\$"], 'NZD' => ["", "\u{a0}NZ\$"], 'PTE' => ["", "\u{a0}\u{200b}"], 'THB' => ["", "\u{a0}฿"], 'TWD' => ["", "\u{a0}NT\$"], 'USD' => ["", "\u{a0}US\$"], 'VND' => ["", "\u{a0}₫"], 'XAF' => ["", "\u{a0}FCFA"], 'XCD' => ["", "\u{a0}EC\$"], 'XCG' => ["", "\u{a0}Cg."], 'XOF' => ["", "\u{a0}F\u{202f}CFA"], 'XPF' => ["", "\u{a0}CFPF"], 'XXX' => ["", "\u{a0}¤"]]],
  'fr' => [",", "\u{202f}", 1, "", "\u{a0}%c", ['ARS' => ["", "\u{a0}\$AR"], 'AUD' => ["", "\u{a0}\$AU"], 'BEF' => ["", "\u{a0}FB"], 'BMD' => ["", "\u{a0}\$BM"], 'BND' => ["", "\u{a0}\$BN"], 'BRL' => ["", "\u{a0}R\$"], 'BZD' => ["", "\u{a0}\$BZ"], 'CAD' => ["", "\u{a0}\$CA"], 'CLP' => ["", "\u{a0}\$CL"], 'COP' => ["", "\u{a0}\$CO"], 'CYP' => ["", "\u{a0}£CY"], 'EUR' => ["", "\u{a0}€"], 'FJD' => ["", "\u{a0}\$FJ"], 'FKP' => ["", "\u{a0}£FK"], 'FRF' => ["", "\u{a0}F"], 'GBP' => ["", "\u{a0}£GB"], 'GIP' => ["", "\u{a0}£GI"], 'IEP' => ["", "\u{a0}£IE"], 'ILP' => ["", "\u{a0}£IL"], 'ILS' => ["", "\u{a0}₪"], 'INR' => ["", "\u{a0}₹"], 'ITL' => ["", "\u{a0}₤IT"], 'KRW' => ["", "\u{a0}₩"], 'LBP' => ["", "\u{a0}£LB"], 'MTP' => ["", "\u{a0}£MT"], 'MXN' => ["", "\u{a0}\$MX"], 'NAD' => ["", "\u{a0}\$NA"], 'NZD' => ["", "\u{a0}\$NZ"], 'RHD' => ["", "\u{a0}\$RH"], 'SBD' => ["", "\u{a0}\$SB"], 'SGD' => ["", "\u{a0}\$SG"], 'SRD' => ["", "\u{a0}\$SR"], 'TTD' => ["", "\u{a0}\$TT"], 'USD' => ["", "\u{a0}\$US"], 'UYU' => ["", "\u{a0}\$UY"], 'VND' => ["", "\u{a0}₫"], 'WST' => ["", "\u{a0}\$WS"], 'XAF' => ["", "\u{a0}FCFA"], 'XCG' => ["", "\u{a0}Cg."], 'XOF' => ["", "\u{a0}F\u{202f}CFA"], 'XPF' => ["", "\u{a0}FCFP"], 'XXX' => ["", "\u{a0}¤"]]],
  'fr-FR' => [",", "\u{202f}", 1, "", "\u{a0}%c", ['ARS' => ["", "\u{a0}\$AR"], 'AUD' => ["", "\u{a0}\$AU"], 'BEF' => ["", "\u{a0}FB"], 'BMD' => ["", "\u{a0}\$BM"], 'BND' => ["", "\u{a0}\$BN"], 'BRL' => ["", "\u{a0}R\$"], 'BZD' => ["", "\u{a0}\$BZ"], 'CAD' => ["", "\u{a0}\$CA"], 'CLP' => ["", "\u{a0}\$CL"], 'COP' => ["", "\u{a0}\$CO"], 'CYP' => ["", "\u{a0}£CY"], 'EUR' => ["", "\u{a0}€"], 'FJD' => ["", "\u{a0}\$FJ"], 'FKP' => ["", "\u{a0}£FK"], 'FRF' => ["", "\u{a0}F"], 'GBP' => ["", "\u{a0}£GB"], 'GIP' => ["", "\u{a0}£GI"], 'IEP' => ["", "\u{a0}£IE"], 'ILP' => ["", "\u{a0}£IL"], 'ILS' => ["", "\u{a0}₪"], 'INR' => ["", "\u{a0}₹"], 'ITL' => ["", "\u{a0}₤IT"], 'KRW' => ["", "\u{a0}₩"], 'LBP' => ["", "\u{a0}£LB"], 'MTP' => ["", "\u{a0}£MT"], 'MXN' => ["", "\u{a0}\$MX"], 'NAD' => ["", "\u{a0}\$NA"], 'NZD' => ["", "\u{a0}\$NZ"], 'RHD' => ["", "\u{a0}\$RH"], 'SBD' => ["", "\u{a0}\$SB"], 'SGD' => ["", "\u{a0}\$SG"], 'SRD' => ["", "\u{a0}\$SR"], 'TTD' => ["", "\u{a0}\$TT"], 'USD' => ["", "\u{a0}\$US"], 'UYU' => ["", "\u{a0}\$UY"], 'VND' => ["", "\u{a0}₫"], 'WST' => ["", "\u{a0}\$WS"], 'XAF' => ["", "\u{a0}FCFA"], 'XCG' => ["", "\u{a0}Cg."], 'XOF' => ["", "\u{a0}F\u{202f}CFA"], 'XPF' => ["", "\u{a0}FCFP"], 'XXX' => ["", "\u{a0}¤"]]],
  'de' => [",", ".", 1, "", "\u{a0}%c", ['ATS' => ["", "\u{a0}öS"], 'AUD' => ["", "\u{a0}AU\$"], 'BGM' => ["", "\u{a0}BGK"], 'BGO' => ["", "\u{a0}BGJ"], 'BRL' => ["", "\u{a0}R\$"], 'CAD' => ["", "\u{a0}CA\$"], 'CNY' => ["", "\u{a0}CN¥"], 'DEM' => ["", "\u{a0}DM"], 'EUR' => ["", "\u{a0}€"], 'GBP' => ["", "\u{a0}£"], 'HKD' => ["", "\u{a0}HK\$"], 'ILS' => ["", "\u{a0}₪"], 'INR' => ["", "\u{a0}₹"], 'JPY' => ["", "\u{a0}¥"], 'KRW' => ["", "\u{a0}₩"], 'MXN' => ["", "\u{a0}MX\$"], 'NZD' => ["", "\u{a0}NZ\$"], 'THB' => ["", "\u{a0}฿"], 'TWD' => ["", "\u{a0}NT\$"], 'USD' => ["", "\u{a0}\$"], 'VND' => ["", "\u{a0}₫"], 'XAF' => ["", "\u{a0}FCFA"], 'XCD' => ["", "\u{a0}EC\$"], 'XCG' => ["", "\u{a0}Cg."], 'XOF' => ["", "\u{a0}F\u{202f}CFA"], 'XPF' => ["", "\u{a0}CFPF"]]],
  'de-DE' => [",", ".", 1, "", "\u{a0}%c", ['ATS' => ["", "\u{a0}öS"], 'AUD' => ["", "\u{a0}AU\$"], 'BGM' => ["", "\u{a0}BGK"], 'BGO' => ["", "\u{a0}BGJ"], 'BRL' => ["", "\u{a0}R\$"], 'CAD' => ["", "\u{a0}CA\$"], 'CNY' => ["", "\u{a0}CN¥"], 'DEM' => ["", "\u{a0}DM"], 'EUR' => ["", "\u{a0}€"], 'GBP' => ["", "\u{a0}£"], 'HKD' => ["", "\u{a0}HK\$"], 'ILS' => ["", "\u{a0}₪"], 'INR' => ["", "\u{a0}₹"], 'JPY' => ["", "\u{a0}¥"], 'KRW' => ["", "\u{a0}₩"], 'MXN' => ["", "\u{a0}MX\$"], 'NZD' => ["", "\u{a0}NZ\$"], 'THB' => ["", "\u{a0}฿"], 'TWD' => ["", "\u{a0}NT\$"], 'USD' => ["", "\u{a0}\$"], 'VND' => ["", "\u{a0}₫"], 'XAF' => ["", "\u{a0}FCFA"], 'XCD' => ["", "\u{a0}EC\$"], 'XCG' => ["", "\u{a0}Cg."], 'XOF' => ["", "\u{a0}F\u{202f}CFA"], 'XPF' => ["", "\u{a0}CFPF"]]],
  'it' => [",", ".", 2, "", "\u{a0}%c", ['AUD' => ["", "\u{a0}A\$"], 'CAD' => ["", "\u{a0}CA\$"], 'CNY' => ["", "\u{a0}CN¥"], 'EUR' => ["", "\u{a0}€"], 'GBP' => ["", "\u{a0}£"], 'ILS' => ["", "\u{a0}₪"], 'ITL' => ["ITL\u{a0}", ""], 'NZD' => ["", "\u{a0}NZ\$"], 'PHP' => ["", "\u{a0}₱"], 'THB' => ["", "\u{a0}฿"], 'XAF' => ["", "\u{a0}FCFA"], 'XCD' => ["", "\u{a0}EC\$"], 'XCG' => ["", "\u{a0}Cf"], 'XOF' => ["", "\u{a0}F\u{202f}CFA"], 'XPF' => ["", "\u{a0}CFPF"], 'XXX' => ["", "\u{a0}¤"]]],
  'it-IT' => [",", ".", 2, "", "\u{a0}%c", ['AUD' => ["", "\u{a0}A\$"], 'CAD' => ["", "\u{a0}CA\$"], 'CNY' => ["", "\u{a0}CN¥"], 'EUR' => ["", "\u{a0}€"], 'GBP' => ["", "\u{a0}£"], 'ILS' => ["", "\u{a0}₪"], 'ITL' => ["ITL\u{a0}", ""], 'NZD' => ["", "\u{a0}NZ\$"], 'PHP' => ["", "\u{a0}₱"], 'THB' => ["", "\u{a0}฿"], 'XAF' => ["", "\u{a0}FCFA"], 'XCD' => ["", "\u{a0}EC\$"], 'XCG' => ["", "\u{a0}Cf"], 'XOF' => ["", "\u{a0}F\u{202f}CFA"], 'XPF' => ["", "\u{a0}CFPF"], 'XXX' => ["", "\u{a0}¤"]]],
];

/* ───────────── Semántica de JavaScript (para que PHP dé lo mismo que el navegador y el Worker) ───────────── */

const QUOTE_JS_WS = '\x{9}-\x{d}\x{20}\x{a0}\x{1680}\x{2000}-\x{200a}\x{2028}\x{2029}\x{202f}\x{205f}\x{3000}\x{feff}';

/* Boolean(v) */
function quote_js_truthy($v): bool {
  if ($v === null || $v === false || $v === '') return false;
  if (is_int($v)) return $v !== 0;
  if (is_float($v)) return !($v == 0.0 || is_nan($v));
  return true;
}

/* String.prototype.trim */
function quote_js_trim(string $s): string {
  $r = preg_replace('/^[' . QUOTE_JS_WS . ']+|[' . QUOTE_JS_WS . ']+$/u', '', $s);
  return $r === null ? trim($s, " \t\n\r\v\f") : $r;
}

/* Dígitos más cortos que reproducen el número (como Number#toString): [dígitos, exponente n] con valor = 0.d1d2… × 10^n */
function quote_js_digits(float $x): array {
  $x = abs($x);
  if ($x == 0.0) return ['0', 1];
  for ($p = 1; $p <= 17; $p++) {
    $s = sprintf('%.' . ($p - 1) . 'e', $x);
    if ((float) $s === $x) break;
  }
  [$mant, $exp] = explode('e', $s);
  $digits = rtrim(str_replace('.', '', $mant), '0');
  if ($digits === '') $digits = '0';
  return [$digits, (int) $exp + 1];
}

/* Number.prototype.toString() / String(number) */
function quote_js_num_str($x): string {
  if (is_int($x)) return (string) $x;
  $x = (float) $x;
  if (is_nan($x)) return 'NaN';
  if (is_infinite($x)) return $x > 0 ? 'Infinity' : '-Infinity';
  if ($x == 0.0) return '0';
  $sign = $x < 0 ? '-' : '';
  [$d, $n] = quote_js_digits($x);
  $k = strlen($d);
  if ($k <= $n && $n <= 21) return $sign . $d . str_repeat('0', $n - $k);
  if (0 < $n && $n <= 21) return $sign . substr($d, 0, $n) . '.' . substr($d, $n);
  if (-6 < $n && $n <= 0) return $sign . '0.' . str_repeat('0', -$n) . $d;
  $e = $n - 1;
  return $sign . $d[0] . ($k > 1 ? '.' . substr($d, 1) : '') . 'e' . ($e < 0 ? '-' : '+') . abs($e);
}

/* String(v) para valores que vienen de JSON (null → "null", listas → join(","), objetos → "[object Object]") */
function quote_js_string($v): string {
  if (is_string($v)) return $v;
  if ($v === null) return 'null';
  if ($v === true) return 'true';
  if ($v === false) return 'false';
  if (is_int($v) || is_float($v)) return quote_js_num_str($v);
  if (is_array($v)) {
    if ($v !== [] && !array_is_list($v)) return '[object Object]';
    return implode(',', array_map(fn($x) => $x === null ? '' : quote_js_string($x), $v));
  }
  if (is_object($v)) return '[object Object]';
  return (string) $v;
}

/* Number(v) */
function quote_js_number($v): float {
  if (is_float($v)) return $v;
  if (is_int($v)) return (float) $v;
  if ($v === null || $v === false) return 0.0;
  if ($v === true) return 1.0;
  if (is_array($v)) {
    if ($v !== [] && !array_is_list($v)) return NAN;
    return quote_js_number(quote_js_string($v));
  }
  if (!is_string($v)) return NAN;
  $s = quote_js_trim($v);
  if ($s === '') return 0.0;
  if (preg_match('/^([+-]?)Infinity$/', $s, $m)) return $m[1] === '-' ? -INF : INF;
  if (preg_match('/^0[xX]([0-9a-fA-F]+)$/', $s, $m)) return (float) hexdec($m[1]);
  if (preg_match('/^0[oO]([0-7]+)$/', $s, $m)) return (float) octdec($m[1]);
  if (preg_match('/^0[bB]([01]+)$/', $s, $m)) return (float) bindec($m[1]);
  if (preg_match('/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/', $s)) return (float) $s;
  return NAN;
}

/* Math.round: al entero más cercano, empates hacia +∞ (−2.5 → −2) */
function quote_js_round(float $x): float {
  if (is_nan($x) || is_infinite($x)) return $x;
  $f = floor($x);
  $r = ($x - $f >= 0.5) ? $f + 1.0 : $f;
  if ($r == 0.0 && ($x < 0 || ($x == 0.0 && fdiv(1.0, $x) < 0))) return -0.0;
  return $r;
}

/* a === b (números por valor, el resto con tipo) */
function quote_js_same($a, $b): bool {
  if ((is_int($a) || is_float($a)) && (is_int($b) || is_float($b))) return (float) $a == (float) $b;
  return $a === $b;
}

/* Número para el resultado: entero si no tiene decimales (así json_encode da 1250 y no 1250.0, como JSON.stringify) */
function quote_js_out(float $x) {
  if (is_finite($x) && floor($x) == $x && abs($x) < 9.0e18) return (int) $x;
  return $x;
}

/* Number.prototype.toFixed(f) para f = 0 o 2, x ≥ 0 (redondeo sobre el valor binario exacto, empates hacia arriba) */
function quote_js_to_fixed(float $x, int $f): string {
  if (!is_finite($x) || abs($x) >= 1e21) return quote_js_num_str($x);
  $s = sprintf('%.' . $f . 'F', $x);
  /* empate exacto (x = j/8 con j impar cuando f = 2, x = j/2 con j impar cuando f = 0): sprintf redondea al par, JS hacia arriba */
  $m = $f === 2 ? 8.0 : 2.0;
  $y = $x * $m;
  if ($y < 9007199254740992.0 && floor($y) == $y && fmod($y, 2.0) == 1.0) {
    $up = $f === 2 ? (floor($x * 100) + 1) / 100 : floor($x) + 1;
    $s = sprintf('%.' . $f . 'F', $up);
  }
  return $s;
}

/* Reemplazo literal con las reglas de String.prototype.replace ($$, $&, $`, $'). */
function quote_js_replace_all(string $subject, string $search, string $replacement): string {
  if ($search === '' || strpos($subject, $search) === false) return $subject;
  $out = '';
  $pos = 0;
  $len = strlen($search);
  while (($i = strpos($subject, $search, $pos)) !== false) {
    $out .= substr($subject, $pos, $i - $pos);
    if (strpos($replacement, '$') === false) $out .= $replacement;
    else $out .= preg_replace_callback('/\$([$&`\'])/', function ($m) use ($subject, $search, $i, $len) {
      if ($m[1] === '$') return '$';
      if ($m[1] === '&') return $search;
      if ($m[1] === '`') return substr($subject, 0, $i);
      return substr($subject, $i + $len);
    }, $replacement);
    $pos = $i + $len;
  }
  return $out . substr($subject, $pos);
}

/* Orden de las claves de un objeto JS: primero los índices enteros (0…2³²−2) en orden ascendente, luego el resto en orden de inserción */
function quote_js_key_order(array $a): array {
  $idx = [];
  $rest = [];
  foreach ($a as $k => $v) {
    if (is_int($k) && $k >= 0 && $k <= 4294967294) $idx[$k] = $v; else $rest[$k] = $v;
  }
  if (!$idx) return $a;
  ksort($idx);
  return $idx + $rest;
}

/* ───────────── Cotizador ───────────── */

function quote_num($v): float { $n = quote_js_number($v); return is_finite($n) ? $n : 0.0; }
function quote_keys_of($s): array {
  $parts = preg_split('/[' . QUOTE_JS_WS . ',]+/u', quote_js_truthy($s) ? quote_js_string($s) : '');
  if ($parts === false) $parts = preg_split('/[\s,]+/', quote_js_truthy($s) ? quote_js_string($s) : '');
  return array_values(array_filter(array_map('quote_js_trim', $parts), fn($k) => $k !== ''));
}
function quote_list($v): array {
  if (is_array($v) && ($v === [] || array_is_list($v))) return array_map('quote_js_string', $v);
  if ($v === null || $v === '') return [];
  return [quote_js_string($v)];
}
function quote_arr($v): array { return is_array($v) ? $v : []; }
function quote_get($a, $k) { return is_array($a) && array_key_exists($k, $a) ? $a[$k] : null; }

function quote_steps($cfg): array {
  return array_values(array_filter(quote_arr(quote_get($cfg, 'steps')), fn($s) => quote_js_truthy($s) && quote_get($s, 'enabled') !== false));
}
function quote_questions_of($step): array {
  return array_values(array_filter(quote_arr(quote_get($step, 'questions')), fn($q) => is_array($q) && quote_js_truthy(quote_get($q, 'key')) && quote_get($q, 'enabled') !== false));
}
function quote_options_of($q): array {
  return array_values(array_filter(quote_arr(quote_get($q, 'options')), fn($o) => is_array($o) && quote_js_truthy(quote_get($o, 'key')) && quote_get($o, 'enabled') !== false));
}

/* Preguntas condicionales: «mostrar solo si la pregunta X tiene la respuesta A o B» (o «!A» = si NO es A) */
function quote_is_visible($q, $answers): bool {
  $sq = quote_get($q, 'showIfQuestion');
  $qk = quote_js_trim(quote_js_truthy($sq) ? quote_js_string($sq) : '');
  $vals = quote_keys_of(quote_get($q, 'showIfValues'));
  if ($qk === '' || !$vals) return true;
  $ans = quote_list(quote_get($answers, $qk));
  $pos = array_values(array_filter($vals, fn($v) => strpos($v, '!') !== 0));
  $neg = array_values(array_map(fn($v) => substr($v, 1), array_filter($vals, fn($v) => strpos($v, '!') === 0)));
  $any = function (array $list) use ($ans) { foreach ($ans as $a) if (in_array($a, $list, true)) return true; return false; };
  if ($pos && !$any($pos)) return false;
  if ($neg && $any($neg)) return false;
  return true;
}

/* Limpia las respuestas: solo preguntas visibles y opciones que existen (en orden, para que las condiciones encadenadas funcionen).
   Devuelve un array asociativo clave de pregunta → clave de opción (string) o lista de claves (multi). */
function quote_normalize_answers($cfg, $raw = []): array {
  $out = [];
  foreach (quote_steps($cfg) as $st) {
    foreach (quote_questions_of($st) as $q) {
      if (!quote_is_visible($q, $out)) continue;
      $valid = [];
      foreach (quote_options_of($q) as $o) if (is_string($o['key'])) $valid[$o['key']] = true;
      $key = quote_js_string($q['key']);
      $picked = array_values(array_filter(quote_list(quote_get($raw, $key)), fn($k) => isset($valid[$k])));
      if (!$picked) continue;
      $out[$key] = quote_get($q, 'type') === 'multi' ? array_values(array_unique($picked)) : $picked[0];
      $out = quote_js_key_order($out);
    }
  }
  return $out;
}

function quote_visible_questions($cfg, $step, $answers): array {
  return array_values(array_filter(quote_questions_of($step), fn($q) => quote_is_visible($q, $answers)));
}

/* Claves de las preguntas obligatorias sin responder (de todo el cotizador o de un paso) */
function quote_missing_required($cfg, $answers, $stepIndex = null): array {
  $a = quote_normalize_answers($cfg, $answers);
  $miss = [];
  foreach (quote_steps($cfg) as $i => $st) {
    if ($stepIndex !== null && !quote_js_same($i, $stepIndex)) continue;
    foreach (quote_visible_questions($cfg, $st, $a) as $q) {
      if (quote_get($q, 'required') !== false && !quote_list(quote_get($a, quote_js_string($q['key'])))) $miss[] = $q['key'];
    }
  }
  return $miss;
}

function quote_round_to(float $n, $step): float { $r = quote_num($step) > 0 ? quote_num($step) : 1.0; return quote_js_round($n / $r) * $r; }
function quote_cents(float $n): float { return quote_js_round($n * 100) / 100; }

/* Calcula la cotización. Fórmula: (suma de valores fijos) × (1 + suma de porcentajes) → mínimo → redondeo; IVA aparte; mensualidades aparte.
   'answers' es un objeto (stdClass) para que json_encode dé {} igual que JSON.stringify aunque esté vacío. */
function quote_compute($cfg = [], $rawAnswers = []): array {
  $cfg = is_array($cfg) ? $cfg : [];
  $answers = quote_normalize_answers($cfg, $rawAnswers);
  $lines = [];
  $base = 0.0;
  $pct = 0.0;
  $monthly = 0.0;
  foreach (quote_steps($cfg) as $st) {
    foreach (quote_visible_questions($cfg, $st, $answers) as $q) {
      $picked = quote_list(quote_get($answers, quote_js_string($q['key'])));
      foreach (quote_options_of($q) as $o) {
        if (!in_array($o['key'], $picked, true)) continue;
        $mode = quote_js_truthy(quote_get($o, 'mode')) ? $o['mode'] : 'add';
        $price = $mode === 'none' ? 0.0 : quote_num(quote_get($o, 'price'));
        $lines[] = [
          'step' => quote_js_truthy(quote_get($st, 'title')) ? $st['title'] : '',
          'question' => quote_js_truthy(quote_get($q, 'label')) ? $q['label'] : $q['key'],
          'questionKey' => $q['key'],
          'option' => quote_js_truthy(quote_get($o, 'label')) ? $o['label'] : $o['key'],
          'optionKey' => $o['key'],
          'mode' => $mode,
          'price' => quote_js_out($price),
        ];
        if ($mode === 'add') $base += $price;
        elseif ($mode === 'percent') $pct += $price;
        elseif ($mode === 'monthly') $monthly += $price;
      }
    }
  }
  $pctAmount = $base * ($pct / 100);
  $oneTime = max(0.0, $base + $pctAmount);
  $minTotal = quote_num(quote_get($cfg, 'minTotal'));
  $minApplied = $minTotal > 0 && $oneTime < $minTotal;
  if ($minApplied) $oneTime = $minTotal;
  $oneTime = quote_round_to($oneTime, quote_get($cfg, 'roundTo'));
  $r = max(0.0, min(60.0, quote_num(quote_get($cfg, 'rangePct'))));
  $low = quote_round_to($oneTime * (1 - $r / 100), quote_get($cfg, 'roundTo'));
  $high = quote_round_to($oneTime * (1 + $r / 100), quote_get($cfg, 'roundTo'));
  $taxRate = max(0.0, quote_num(quote_get($cfg, 'taxRate')));
  $incl = quote_js_truthy(quote_get($cfg, 'pricesIncludeTax'));
  $tax = $incl ? quote_cents($oneTime - $oneTime / (1 + $taxRate / 100)) : quote_cents($oneTime * $taxRate / 100);
  $total = $incl ? $oneTime : quote_cents($oneTime + $tax);
  $monthlyTax = $incl ? 0.0 : quote_cents($monthly * $taxRate / 100);
  $deposit = quote_cents($total * max(0.0, min(100.0, quote_num(quote_get($cfg, 'depositPct')))) / 100);
  return [
    'answers' => (object) $answers, 'lines' => $lines, 'base' => quote_js_out(quote_cents($base)), 'pct' => quote_js_out($pct),
    'pctAmount' => quote_js_out(quote_cents($pctAmount)), 'minApplied' => $minApplied, 'oneTime' => quote_js_out($oneTime),
    'low' => quote_js_out($low), 'high' => quote_js_out($high), 'taxRate' => quote_js_out($taxRate), 'tax' => quote_js_out($tax),
    'total' => quote_js_out($total), 'pricesIncludeTax' => $incl, 'monthly' => quote_js_out(quote_cents($monthly)),
    'monthlyTax' => quote_js_out($monthlyTax), 'monthlyTotal' => quote_js_out(quote_cents($monthly + $monthlyTax)),
    'deposit' => quote_js_out($deposit), 'display' => quote_get($cfg, 'display') === 'exact' ? 'exact' : 'range',
    'currency' => quote_js_truthy(quote_get($cfg, 'currency')) ? $cfg['currency'] : 'USD',
  ];
}

/* ───────────── Formato de moneda (equivale a Intl.NumberFormat(locale, {style:'currency', …})) ───────────── */

/* Idioma de la tabla para un código BCP 47; null si el código no es válido (Intl lanzaría RangeError) */
function quote_locale_data(string $locale): ?array {
  if (!preg_match('/^([a-z]{2,3}|[a-z]{5,8})(-[a-z]{4})?(-(?:[a-z]{2}|\d{3}))?((?:-(?:[a-z0-9]{5,8}|\d[a-z0-9]{3}))*)((?:-[a-wyz0-9](?:-[a-z0-9]{2,8})+)*)(-x(?:-[a-z0-9]{1,8})+)?$/i', $locale, $m)) return null;
  $lang = strtolower($m[1]);
  $region = isset($m[3]) && $m[3] !== '' ? strtoupper(substr($m[3], 1)) : '';
  if ($region !== '' && isset(QUOTE_LOCALES["$lang-$region"])) return QUOTE_LOCALES["$lang-$region"];
  if (isset(QUOTE_LOCALES[$lang])) return QUOTE_LOCALES[$lang];
  return QUOTE_LOCALES['en-US'];
}

/* Cifra con separadores, redondeo «half-expand» a 2 decimales sobre la representación decimal más corta (como ICU) */
function quote_format_number(float $a, int $minFrac, array $L): string {
  [$d, $n] = quote_js_digits($a);
  if ($n > 0) { $int = substr(str_pad($d, $n, '0'), 0, $n); $frac = substr($d, $n); }
  else { $int = '0'; $frac = str_repeat('0', -$n) . $d; }
  if (strlen($frac) > 2) {
    $up = $frac[2] >= '5';
    $frac = substr($frac, 0, 2);
    if ($up) {
      $num = $int . $frac;
      $i = strlen($num) - 1;
      while ($i >= 0 && $num[$i] === '9') { $num[$i] = '0'; $i--; }
      if ($i < 0) $num = '1' . $num; else $num[$i] = chr(ord($num[$i]) + 1);
      $int = substr($num, 0, -2);
      $frac = substr($num, -2);
    }
  }
  $int = ltrim($int, '0');
  if ($int === '') $int = '0';
  $frac = rtrim($frac, '0');
  if (strlen($frac) < $minFrac) $frac = str_pad($frac, $minFrac, '0');
  if (strlen($int) - 3 >= $L[2]) {
    $head = strlen($int) % 3;
    $groups = $head ? [substr($int, 0, $head)] : [];
    foreach (str_split(substr($int, $head), 3) as $g) $groups[] = $g;
    $int = implode($L[1], $groups);
  }
  return $frac === '' ? $int : $int . $L[0] . $frac;
}

/* Valores en dinero según la moneda y el idioma configurados */
function quote_money($cfg, $n): string {
  $cfg = is_array($cfg) ? $cfg : [];
  $v = quote_num($n);
  $a = abs($v);
  $frac = fmod($a, 1.0) != 0.0;
  $locale = quote_js_truthy(quote_get($cfg, 'locale')) ? quote_js_string($cfg['locale']) : 'es-EC';
  $currency = quote_js_truthy(quote_get($cfg, 'currency')) ? quote_js_string($cfg['currency']) : 'USD';
  $L = quote_locale_data($locale);
  if ($L !== null && preg_match('/^[A-Za-z]{3}$/', $currency)) {
    $code = strtoupper($currency);
    [$pre, $suf] = $L[5][$code] ?? [str_replace('%c', $code, $L[3]), str_replace('%c', $code, $L[4])];
    $out = $pre . quote_format_number($a, $frac ? 2 : 0, $L) . $suf;
  } else {
    $out = $currency . ' ' . quote_js_to_fixed($a, $frac ? 2 : 0);
  }
  return $v < 0 ? "\u{2212}" . $out : $out;
}

/* Texto del precio principal: rango o valor exacto (antes de impuestos salvo que los precios los incluyan) */
function quote_price_text($cfg, $res, $final = null): string {
  if ($final !== null && $final !== '') return quote_money($cfg, $final);
  if (quote_get($res, 'display') === 'exact' || quote_js_same(quote_get($res, 'low'), quote_get($res, 'high'))) return quote_money($cfg, quote_get($res, 'oneTime'));
  return quote_money($cfg, quote_get($res, 'low')) . ' – ' . quote_money($cfg, quote_get($res, 'high'));
}

/* Etiqueta corta del precio de una opción (para mostrar junto a cada respuesta, si se activa) */
function quote_option_hint($cfg, $o) {
  $mode = quote_js_truthy(quote_get($o, 'mode')) ? $o['mode'] : 'add';
  $p = quote_num(quote_get($o, 'price'));
  if ($mode === 'none' || !quote_js_truthy($p)) return quote_js_truthy(quote_get($cfg, 'includedLabel')) ? $cfg['includedLabel'] : 'Incluido';
  if ($mode === 'percent') return ($p > 0 ? '+' : "\u{2212}") . quote_js_num_str(abs($p)) . ' %';
  if ($mode === 'monthly') return quote_money($cfg, $p) . '/mes';
  return ($p > 0 ? '+' : "\u{2212}") . quote_money($cfg, abs($p));
}
