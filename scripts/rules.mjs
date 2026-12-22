import { readFileSync, writeFileSync } from 'node:fs';

// Keep the offline HTML self-contained and give Workers the same code without runtime eval.
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const rules = html.match(/\/\/ INICIO REGLAS COMPARTIDAS([\s\S]*?)\/\/ FIN REGLAS COMPARTIDAS/);
if (!rules || rules[1].includes('</script>')) throw Error('No se encontró el bloque de reglas del juego.');
writeFileSync(new URL('../worker/rules.generated.mjs', import.meta.url),
  rules[1] + '\nexport { actionSets, advancedDecision, chips, DEFAULT_BANK, drawCards, MAX_BANK, plays, practiceCopy, settle, visible };\n');
