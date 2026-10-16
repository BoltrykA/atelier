# Atelier

Première version d’un atelier personnel pour artistes digitaux : inspiration, pratique guidée et carnet privé, en français. Interface responsive, sans dépendance JavaScript à installer.

## Démarrer

Prérequis : Python 3. Node.js 20 ou plus est nécessaire uniquement pour les tests.

```sh
python -m http.server 8000 --directory dist
```

Ouvrir http://localhost:8000. Les modules JavaScript nécessitent un serveur HTTP : ne pas ouvrir `index.html` directement avec `file://`.

## Fonctions disponibles

- Trois parcours de quatre exercices : composition, lumière et valeurs, personnage et geste.
- Séances de 5, 15 ou 30 minutes ; pause et reprise ; durée enregistrée hors pauses.
- Galerie finie, recherche, filtres et favoris ; quatre illustrations originales.
- Chargement facultatif de deux œuvres via l’API publique de l’Art Institute of Chicago, après vérification de `is_public_domain`.
- Carnet avec notes, images locales, édition, suppression confirmée et comparaison.
- Export/import JSON avec confirmation avant remplacement des données.
- Routine souple et export de rendez-vous récurrents au format `.ics`.

## Données et limites

Les données sont conservées dans `localStorage` sous la clé `atelier.v1`, dans le navigateur et sur cet appareil. Aucune synchronisation, aucun compte et aucune analyse publicitaire. La navigation privée ou l’effacement des données du navigateur peut supprimer le carnet : utiliser l’export JSON pour une sauvegarde. Le carnet est limité à 200 études ; le navigateur impose aussi son propre quota de stockage. Les images importées (JPEG, PNG, WebP ; maximum 5 Mo) sont réduites à 1 200 px et stockées en JPEG. Un quota dépassé affiche une erreur sans confirmer un enregistrement.

Les séances actives restent en mémoire. Un rechargement ou une fermeture perd la séance non enregistrée ; le navigateur affiche un avertissement de navigation quand il le permet. Le minuteur est indicatif ; il ne mesure pas le temps réellement passé à dessiner. Les séances sont déclarées par l’utilisateur.

Le chargement facultatif du musée contacte `api.artic.edu` et `www.artic.edu`. Aucun contenu du carnet n’est envoyé au musée. L’application principale fonctionne sans ce chargement ; l’import d’images et certaines fonctions nécessitent un navigateur récent.

Les illustrations de `dist/assets/` sont originales et proposées sous CC0. Les œuvres externes suivent les droits indiqués par leur fournisseur. Aucun contenu ArtStation, manga ou cartoon d’autres auteurs n’est redistribué. Leurs intégrations nécessitent des autorisations. Les exercices sont des propositions pédagogiques non encore validées par un enseignant. Les conseils scientifiques distinguent recherches générales et hypothèses d’application au dessin.

## Tests

```sh
node --test tests/*.test.mjs
```

Tests du minuteur hors pauses, des semaines locales, de la restauration, des dates, des images et des erreurs de quota. La validation visuelle doit être complétée dans un navigateur.
