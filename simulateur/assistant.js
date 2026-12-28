/*
 * Assistant pédagogique : dix questions fréquentes, avec des réponses écrites à l'avance.
 * Ce n'est pas une IA. Certaines réponses utilisent les chiffres de la partie en cours.
 */
const QUESTIONS = [
  { q: 'Comment faire mon premier achat ?', mots: ['premier', 'commencer', 'debut', 'acheter', 'achat'],
    r: () => 'Choisissez un actif, indiquez une petite quantité, puis cliquez sur « Acheter ». Regardez ensuite « Mes positions » : le gain ou la perte change avec le prix.' },
  { q: 'Qu\'est-ce qu\'un stop-loss ?', mots: ['stop-loss', 'stoploss', 'stop loss', 'proteger', 'protection'],
    r: () => 'C\'est un prix plancher. Si le cours descend jusque-là, le simulateur vend tout pour limiter la perte. Pendant un krach, le prix peut sauter et la vente se faire plus bas que prévu.' },
  { q: 'Qu\'est-ce qu\'un take-profit ?', mots: ['take-profit', 'take profit', 'objectif', 'benefice'],
    r: () => 'C\'est un prix objectif. Si le cours monte jusque-là, le simulateur vend tout et le gain est encaissé.' },
  { q: 'Quelle différence entre marché, limite et stop ?', mots: ['limite', 'type d\'ordre', 'ordre', 'difference'],
    r: () => 'Au marché : l\'ordre part tout de suite, au prix du moment. Limite : il attend un meilleur prix. Stop : il attend que le prix dépasse un seuil.' },
  { q: 'Mon portefeuille est-il risqué ?', mots: ['risque', 'dangereux', 'diversifi', 'repartition'],
    r: (s) => {
      const lignes = Object.entries(s.positions).map(([c, p]) => ({ nom: s.marche[c].actif.nom, part: (p.quantite * s.prix(c)) / s.valeurTotale() }));
      if (!lignes.length) return 'Vous n\'avez aucune position : votre argent ne bouge pas pour le moment.';
      const total = lignes.reduce((t, l) => t + l.part, 0);
      const max = lignes.sort((a, b) => b.part - a.part)[0];
      const conseil = max.part > 0.4 ? 'C\'est beaucoup sur un seul actif : s\'il chute, tout le portefeuille suit.' : 'Aucun actif ne pèse plus de 40 % : la répartition est plutôt équilibrée.';
      return `${Math.round(total * 100)} % de votre portefeuille est investi. Votre plus grosse position est ${max.nom}, avec ${Math.round(max.part * 100)} %. ${conseil}`;
    } },
  { q: 'Que veut dire le RSI ?', mots: ['rsi', 'indicateur'],
    r: (s, code) => {
      const v = Math.round(s.rsi(code));
      const sens = v > 70 ? 'il a beaucoup monté récemment' : v < 30 ? 'il a beaucoup baissé récemment' : 'il n\'y a pas d\'excès dans un sens ou dans l\'autre';
      return `Le RSI est une note de 0 à 100 sur les 14 derniers jours. Pour ${s.marche[code].actif.nom}, il est à ${v} : ${sens}. Il décrit le passé, il ne prédit pas la suite.`;
    } },
  { q: 'À quoi sert la moyenne sur 20 jours ?', mots: ['moyenne', 'tendance'],
    r: () => 'Elle lisse les petits mouvements. Quand le prix reste au-dessus, la tendance récente est à la hausse ; en dessous, à la baisse.' },
  { q: 'Que faire pendant un krach ?', mots: ['krach', 'crash', 'crise', 'chute'],
    r: () => 'Avant : répartir son argent et poser des stop-loss. Pendant : éviter de tout décider dans la panique. Ici, l\'or et les obligations résistent mieux que les actions. Lancez un krach pour comparer.' },
  { q: 'Pourquoi comparer avec l\'indice ?', mots: ['indice', 'comparer', 'comparaison', 'hold', 'conserver'],
    r: (s) => {
      const ecart = Math.round(s.valeurTotale() - s.valeurReference());
      const bilan = ecart === 0 ? 'Pour l\'instant, vous êtes à égalité.' : `Pour l'instant, vous êtes ${ecart > 0 ? 'devant' : 'derrière'} de ${Math.abs(ecart).toLocaleString('fr-FR')} DT.`;
      return `Acheter l'indice au jour 1 et ne plus rien faire est la stratégie la plus simple. Si vos ordres font moins bien, ils n'ont rien apporté. ${bilan}`;
    } },
  { q: 'Combien coûtent les frais ?', mots: ['frais', 'cout', 'commission'],
    r: (s) => `Chaque ordre exécuté coûte 0,1 % du montant. Vous avez payé ${s.totalFrais.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} DT jusqu'ici. Beaucoup de petits ordres finissent par coûter cher.` },
];

const sansAccents = (t) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/’/g, '\'');

/* Cherche la question qui partage le plus de mots-clés avec le texte. Renvoie null si aucune. */
function trouverQuestion(texte) {
  const t = sansAccents(texte);
  let meilleure = null;
  let score = 0;
  for (const question of QUESTIONS) {
    // Un mot-clé long est plus précis : « stop-loss » compte plus que « ordre ».
    const points = question.mots.filter((m) => t.includes(m)).reduce((s, m) => s + m.length, 0);
    if (points > score) { score = points; meilleure = question; }
  }
  return meilleure;
}

if (typeof module !== 'undefined') module.exports = { QUESTIONS, trouverQuestion };
