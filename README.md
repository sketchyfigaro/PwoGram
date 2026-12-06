# PwoGram

PwoGram est une plateforme web bilingue Kreyòl ayisyen / Français pour découvrir, promouvoir et partager les événements organisés en Haïti.

## Fonctionnalités principales

- Interface bilingue KRE / FR, avec une seule langue affichée à la fois.
- Catalogue public d'événements et fiches détaillées.
- Comptes utilisateurs et comptes promoteurs.
- Soumission d'événements avec affiche officielle (JPG, JPEG, PNG ou PDF, 8 Mo maximum).
- Formules standard, gold, red et blue avec preuve de paiement pour les formules payantes.
- Validation des événements et confirmation manuelle des paiements par un administrateur.
- Tableau administrateur et statistiques sans données personnelles des visiteurs.
- Actions WhatsApp, Instagram, partage mobile et ajout au calendrier.

### Origine des publications

Chaque événement conserve son origine en base dans `publication_source` : `organizer` pour une soumission faite par un promoteur et `pwogram` pour un événement référencé directement par l'administration. La fiche publique affiche cette distinction dans la langue active. Un événement référencé par PwoGram indique que PwoGram assure uniquement le référencement et la visibilité, et peut afficher le véritable organisateur et ses coordonnées lorsqu'ils sont connus. Ces événements sont créés en formule `standard`, non sponsorisée et non payante ; ils ne contournent donc ni les règles de placement ni la validation des événements soumis par les promoteurs.

## Prérequis

- Node.js 22 ou version compatible avec les dépendances du projet.
- Une base MySQL/MariaDB accessible par l'application.
- Un nom de domaine avec HTTPS en production, recommandé pour les cookies de session sécurisés.

## Installation locale

```bash
git clone https://github.com/sketchyfigaro/PwoGram.git
cd PwoGram
npm ci
```

Définir au minimum la variable `DATABASE_URL` avec une URI MySQL, par exemple dans l'environnement du serveur :

```bash
export DATABASE_URL='mysql://utilisateur:mot-de-passe@hote:3306/pwogram'
export NODE_ENV=production
export PUBLIC_ORIGIN='https://votre-domaine.example'
```

Ne commitez jamais un fichier `.env` réel. Le dépôt ignore les fichiers `.env` et `.env.*`; seuls des exemples sans secrets peuvent être versionnés.

## Base de données

Au démarrage, `server/db.js` crée les tables nécessaires et applique les migrations compatibles avec le schéma existant. La base doit donc être créée et le compte MySQL doit disposer des droits de création et de modification des tables.

Vérifier la connexion :

```bash
npm run db:check
```

## Développement

```bash
npm run dev
```

Le serveur Vite de développement écoute par défaut sur le port `3000`.

## Construction et démarrage en production

```bash
npm run build
npm start
```

Le serveur Node sert le contenu construit dans `dist/` et écoute sur `PORT` (3000 par défaut). Un reverse proxy HTTPS comme Nginx, Caddy ou le proxy de votre hébergeur peut transmettre le trafic vers ce port.

Une image Docker est également fournie :

```bash
docker build -t pwogram .
docker run --rm -p 3000:3000 \
  -e DATABASE_URL='mysql://utilisateur:mot-de-passe@hote:3306/pwogram' \
  -e NODE_ENV=production \
  -e PUBLIC_ORIGIN='https://votre-domaine.example' \
  pwogram
```

Pour créer ou promouvoir le compte administrateur configuré par `ADMIN_EMAIL` :

```bash
export ADMIN_EMAIL='administrateur@example.com'
npm run admin:grant
```

Le compte doit d'abord exister via l'inscription, sauf si l'installation prévoit une initialisation équivalente en base de données.

## Essai promoteur

Chaque nouveau compte créé avec le rôle `promoter` reçoit automatiquement un essai unique de 90 jours calendaires (trois mois) à la date de son inscription. Les dates de début, de fin et le statut sont conservés dans la table `promoter_trials`.

Pendant l'essai, toutes les fonctionnalités restent accessibles, y compris les formules payantes `gold`, `red` et `blue`, les placements sponsorisés et les paiements MonCash/NatCash. L'expiration met seulement le statut de l'essai à `expired` : le compte, les événements, l'historique et les statistiques ne sont pas supprimés et aucune fonctionnalité n'est bloquée par cette expiration.

Le tableau promoteur affiche le temps restant et les alertes internes J-7, J-3 et J-1. Le serveur exécute aussi un worker toutes les 15 minutes : il expire les placements arrivés à terme, retire les événements passés selon les interrupteurs du tableau administrateur et envoie une seule fois les rappels J-7, J-3, J-1 de l'essai ou de l'expiration d'un placement. Les événements et comptes restent conservés après l'expiration de l'essai.

Les visiteurs peuvent signaler une fiche publique approuvée sans créer de compte et sans transmettre de donnée personnelle. Le signalement arrive dans le tableau administrateur et son retrait ou sa réouverture reste manuel.

## Variables d'environnement

| Variable | Obligatoire | Rôle |
| --- | --- | --- |
| `DATABASE_URL` | Oui | URI de connexion MySQL/MariaDB. |
| `DRIZZLE_DATABASE_URL` | Alternative | Nom alternatif accepté si `DATABASE_URL` n'est pas défini. |
| `PORT` | Non | Port HTTP, `3000` par défaut. |
| `NODE_ENV` | Recommandé en production | Active le comportement de cookie de session adapté à la production. |
| `PUBLIC_ORIGIN` | Recommandé en production | Indique l'origine HTTPS publique de l'application. |
| `PRIMARY_SITE_EMAIL` | Non | Adresse principale de PwoGram : `pwogramhaiti@gmail.com`. |
| `RECOVERY_EMAIL` | Non | Adresse secondaire/récupération : `realsketchy7@gmail.com`. |
| `ADMIN_EMAIL` | Non | Adresse qui reçoit le rôle administrateur lors de l'inscription ; par défaut l'adresse de récupération. |
| `SMTP_HOST` | Pour les e-mails | Serveur SMTP, par exemple `smtp.gmail.com`. |
| `SMTP_PORT` | Pour les e-mails | Port SMTP, généralement `587` ou `465`. |
| `SMTP_USER` | Pour les e-mails | Identifiant du fournisseur SMTP. |
| `SMTP_PASSWORD` | Pour les e-mails | Mot de passe d'application ou secret SMTP ; jamais le mot de passe Gmail normal. |
| `SMTP_FROM` | Pour les e-mails | Adresse d'expédition autorisée. |

Les coordonnées publiques de PwoGram sont `pwogramhaiti@gmail.com` (adresse principale), `realsketchy7@gmail.com` (adresse secondaire/récupération), MonCash `+509 31 30 4479` et NatCash `+509 41 50 1468`. Les numéros de paiement sont affichés dans le formulaire lorsqu'une formule payante est sélectionnée.

Un modèle sans secret est fourni dans `.env.example`. Dans Manus, les cinq variables SMTP sont stockées dans les secrets du projet et ne sont pas incluses dans GitHub. Les notifications sont non bloquantes : une panne SMTP ne supprime ni ne bloque une soumission, une validation ou un paiement. Gmail doit utiliser un mot de passe d'application et la délivrabilité nécessite idéalement SPF/DKIM/DMARC.

## Dépendances à l'infrastructure Manus

Le code applicatif exporté ne dépend pas d'une API Manus pour fonctionner. Il utilise Node.js, Vite, MySQL/MariaDB et les fonctionnalités standards du navigateur.

Les éléments propres à l'environnement Manus sont limités à la configuration de projet et au manifeste `public/manus-routes.json`, qui peut être conservé sans empêcher un déploiement indépendant. Pour un hébergement autonome, il faut fournir soi-même le serveur Node, la base MySQL/MariaDB, les variables d'environnement, le stockage persistant des données et le HTTPS.

Les affiches et preuves de paiement sont actuellement stockées dans MySQL sous forme de BLOB. Il faut donc prévoir des sauvegardes régulières de la base et une limite de taille adaptée à l'hébergement.

## Sécurité avant mise en production

- Utiliser HTTPS et ne jamais exposer `DATABASE_URL`.
- Ne pas commiter de `.env`, de mots de passe, de clés API ou de dumps SQL contenant des données réelles.
- Restreindre les droits du compte MySQL à la base PwoGram.
- Configurer des sauvegardes et tester une restauration.
- Remplacer les identifiants d'administration de démonstration par ceux du propriétaire.
- Vérifier la politique de stockage et de conservation des affiches et preuves de paiement.

## Licence et déploiement

PwoGram est distribué sous licence MIT. Le texte complet se trouve dans [`LICENSE`](./LICENSE).

### Domaine `www.pwogramayiti.ht`

Le dépôt GitHub est public, mais GitHub Pages ne peut pas héberger PwoGram seul : l'application nécessite le serveur Node.js, les routes d'authentification/API et MySQL/MariaDB. GitHub Pages est donc volontairement désactivé afin de ne pas publier une version statique incomplète.

Pour utiliser `https://www.pwogramayiti.ht`, il faut d'abord déployer le conteneur ou le serveur Node sur un hébergeur compatible, puis :

1. faire pointer `www.pwogramayiti.ht` vers le reverse proxy ou l'hébergeur avec un enregistrement DNS `CNAME` ou `A` fourni par cet hébergeur ;
2. activer un certificat TLS/HTTPS pour le domaine ;
3. définir `PUBLIC_ORIGIN=https://www.pwogramayiti.ht` dans l'environnement du serveur ;
4. configurer `DATABASE_URL` et les sauvegardes MySQL ;
5. vérifier `/health`, l'inscription promoteur, l'essai gratuit et la validation d'un événement avant de partager le domaine.

Le nom de domaine doit être enregistré et contrôlé par le propriétaire. GitHub ne peut pas créer le domaine, modifier les DNS du registre `.ht` ou exécuter le backend Node/MySQL sans un hébergeur externe. Une fois le site réellement déployé et le DNS configuré, l'URL pourra être ajoutée comme page d'accueil du dépôt GitHub.
