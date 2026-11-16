# TODO — PwoGram phase 1

## Interface bilingue et préférences persistantes
- [x] Le bouton KRE / FR change la langue par défaut kreyòl et applique le choix à tout le site : menu, boutons, titres, placeholders, messages, pagination, pied de page, formulaire d'avis, catégories, lieux, étiquettes d'exemple, titre de l'onglet et métadonnées de partage.
- [x] Le choix de langue est mémorisé dans le navigateur ; le bouton de thème démarre en sombre, propose le thème clair et mémorise le choix.
- [x] Les dates utilisent les noms de jours et mois kreyòl demandés ou le format français habituel.

## Accueil, recherche et filtres
- [x] L'accueil présente le titre localisé, la recherche par nom/lieu/zone, le bouton Filt sur mobile, les filtres catégorie/département/ville/date et le bouton de réinitialisation.
- [x] Le filtre de lieu est hiérarchique : département puis ville/commune, avec Tout kote/Tous les lieux et An liy/En ligne.
- [x] La liste affiche 10 événements par page et une pagination localisée Anvan/Apre.
- [x] Le bloc Gwo evènman nan mwa a présente un événement vedette avec étoile dorée.

## Cartes, affiches et fiche événement
- [x] Chaque carte affiche une affiche entière sans recadrage, jusqu'à 3 catégories, nom, date/heure, ville, zone et bouton Plis enfòmasyon.
- [x] Les affiches sont lazy-loaded, centrées, lisibles, limitées en hauteur sur mobile et ouvrables en plein écran avec fermeture et zoom tactile.
- [x] La fiche affiche l'affiche sans recadrage, catégories, statut vedette, date, heure, lieu, zone/adresse, prix, description bilingue et boutons d'action sans effet réel.

## Référentiels et données d'exemple
- [x] Les 15 catégories demandées et les lieux hiérarchisés des 10 départements sont structurés avec libellés kreyòl/français.
- [x] 12 événements fictifs portent [Egzanp]/[Exemple], couvrent différents départements et catégories, incluent un événement en ligne, deux zones précises et un événement vedette, avec contenus bilingues et affiches localisées.
- [x] Le formulaire d'avis est visible et n'envoie rien.

## Qualité et livraison
- [x] L'application est mobile-first, responsive, accessible avec cibles tactiles d'au moins 44 px et contraste conforme à la palette fournie.
- [x] Le manifeste `/manus-routes.json` décrit les routes publiques.
- [x] Le projet passe le build et est sauvegardé dans un checkpoint Manus.

## Bêta publique de démonstration
- [x] Le serveur et la base persistante sont activés ; les comptes promoteurs utilisent une session serveur et acceptent un e-mail ou un numéro de téléphone.
- [x] Le visiteur peut consulter sans compte ; le promoteur peut ouvrir `/promoteur`, proposer un événement et voir uniquement les événements associés à son compte ; l’administrateur peut ouvrir `/admin` et dispose d’actions séparées.
- [x] Les placements de démonstration affichent Gwo evènman pour la première place, Sponsorisé pour les places payantes, et un statut standard pour les autres ; les règles Premier payé, premier servi, montée sans avantages et liste d’attente sont expliquées dans l’espace promoteur.
- [x] Les événements passés sont exclus de la liste publique ; les placements confirmés expirent automatiquement côté serveur et les événements approuvés passés sont retirés.
- [x] Les clics fiche, WhatsApp, Instagram, Pataje et Pwograme sont enregistrés sans données personnelles ; le promoteur voit ses compteurs et le tableau administrateur voit visites du jour, validation, paiements, signalements et tâches automatiques.
- [x] Le tableau administrateur permet Apwouve, Refize, Wè, Konfime peman et le basculement des tâches automatiques ; la validation d’événement et la confirmation de paiement restent manuelles au début.
- [x] Le conteneur de publication, la route `/health`, le routage serveur et les routes `/promoteur` et `/admin` sont configurés pour une publication bêta publique.
- [ ] Après publication, créer le compte propriétaire avec l’adresse administrateur configurée et vérifier le parcours de confirmation manuelle d’un paiement et d’une soumission réelle.
