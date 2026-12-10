# Portefeuille PANU Coins

Portefeuille unique à `/coins`, accessible depuis Paiements. Solde dérivé du journal financier, distinct des crédits IA et des futurs revenus créateurs. Le catalogue, les prix par marché et les moyens de paiement sont administrés dans la rubrique Monétisation existante.

Les achats restent indisponibles tant qu’un prestataire réel n’est pas connecté, vérifié et enregistré côté serveur. Une activation administrative seule ne rend jamais un paiement opérationnel. Aucun catalogue d’exemple ni tarif de capture n’est ajouté à la base.

Les futurs services de cadeaux doivent vérifier le prix réel, l’éligibilité et le destinataire avant d’appeler le débit service-only. Aucun endpoint de dépense arbitraire ni galerie de cadeaux n’est exposé.


## Achats Google Play et attributions

Achat dans l’application Android : commande PANU → écran de paiement de Google → le serveur lit l’achat et la commande chez Google, crédite une fois, enregistre le net après frais, puis consomme. Verrouillé tant que l’accès Google du serveur et la validation du moyen « Google Play » manquent.

Le fondateur peut attribuer un pack à un membre après avoir vérifié lui-même un paiement (onglet Attribuer de la Monétisation) : référence de paiement unique et frais obligatoires, confirmation de sécurité, journal d’administration.

## Remboursements

Toutes les heures, le serveur lit chez Google la liste des achats remboursés, révoqués ou contestés (30 derniers jours). Chaque achat PANU confirmé correspondant passe à « Remboursé » et ses Coins sont retirés une seule fois ; si les Coins étaient déjà dépensés, le solde devient négatif jusqu’à la prochaine recharge. Les revenus créateur issus d’un achat remboursé sortent des revenus en attente. Le fondateur peut lancer la même vérification depuis Monétisation → Achats.
